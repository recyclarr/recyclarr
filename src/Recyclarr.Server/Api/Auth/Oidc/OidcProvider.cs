using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Protocols;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;
using Microsoft.IdentityModel.Tokens;

namespace Recyclarr.Server.Api.Auth.Oidc;

/// <summary>
/// The user an identity provider vouched for at sign-in, from its ID token and user info.
/// </summary>
internal sealed record OidcUser(string Subject, string? Email, bool EmailVerified, string Name);

/// <summary>
/// The values one sign-in attempt sends to the provider and must see again on the way back:
/// <c>state</c> ties the callback to the attempt, the nonce ties the ID token to it, and the PKCE
/// verifier proves the code exchange comes from the client that started it.
/// </summary>
internal sealed record OidcAttemptSecrets(string State, string Nonce, string CodeVerifier)
{
    public static OidcAttemptSecrets New() => new(Random(), Random(), Random());

    // 256 bits, base64url: 43 characters, within the 43 to 128 that PKCE allows for the verifier.
    private static string Random() => Base64UrlEncoder.Encode(RandomNumberGenerator.GetBytes(32));
}

/// <summary>
/// The provider could not be reached, or its answer failed a check. The message is safe to log:
/// it never carries a token, code, or secret.
/// </summary>
internal sealed class OidcProviderException : Exception
{
    public OidcProviderException() { }

    public OidcProviderException(string message)
        : base(message) { }

    public OidcProviderException(string message, Exception innerException)
        : base(message, innerException) { }
}

/// <summary>
/// The server's side of the OIDC authorization code flow with the configured identity provider
/// (ADR-040).
/// </summary>
internal interface IOidcProvider
{
    /// <summary>
    /// The provider address that starts sign-in for this attempt. Throws
    /// <see cref="OidcProviderException"/> when the provider's discovery document cannot be read.
    /// </summary>
    Task<Uri> GetAuthorizationUrlAsync(OidcAttemptSecrets attempt, CancellationToken ct);

    /// <summary>
    /// Exchanges the code the provider sent back for the user it signed in. Throws
    /// <see cref="OidcProviderException"/> when the exchange fails or the answer fails a check.
    /// </summary>
    Task<OidcUser> CompleteSignInAsync(
        string code,
        OidcAttemptSecrets attempt,
        CancellationToken ct
    );
}

/// <summary>
/// Talks to the provider through Microsoft's IdentityModel libraries: they read and cache the
/// discovery document and signing keys, refresh the keys when the provider rotates them, and check
/// the ID token. This class adds only the flow around them.
/// </summary>
/// <remarks>
/// Safe for parallel callers: it holds no per-attempt state, and the configuration manager
/// synchronizes its own cache. PKCE is always sent; providers without it ignore the parameters.
/// The client authenticates with HTTP Basic, the OAuth default, unless the provider lists only
/// <c>client_secret_post</c>.
/// </remarks>
internal sealed class OidcProvider : IOidcProvider
{
    public const string HttpClientName = "oidc";

    private readonly OidcSettings _settings;
    private readonly HttpClient _http;
    private readonly ConfigurationManager<OpenIdConnectConfiguration> _configuration;
    private readonly JsonWebTokenHandler _tokens = new();

    public OidcProvider(OidcSettings settings, IHttpClientFactory httpFactory)
    {
        _settings = settings;
        _http = httpFactory.CreateClient(HttpClientName);
        _configuration = new ConfigurationManager<OpenIdConnectConfiguration>(
            $"{IssuerText(settings.Issuer)}/.well-known/openid-configuration",
            new OpenIdConnectConfigurationRetriever(),
            new HttpDocumentRetriever(_http)
            {
                // Plain http is the operator's choice (ADR-032); an https issuer keeps its keys on
                // https too.
                RequireHttps = settings.Issuer.Scheme == Uri.UriSchemeHttps,
            }
        );
    }

    public async Task<Uri> GetAuthorizationUrlAsync(
        OidcAttemptSecrets attempt,
        CancellationToken ct
    )
    {
        var configuration = await GetConfigurationAsync(ct);
        var query = new Dictionary<string, string>
        {
            ["response_type"] = "code",
            ["client_id"] = _settings.ClientId,
            ["redirect_uri"] = _settings.RedirectUrl.AbsoluteUri,
            ["scope"] = "openid profile email",
            ["state"] = attempt.State,
            ["nonce"] = attempt.Nonce,
            ["code_challenge"] = CodeChallenge(attempt.CodeVerifier),
            ["code_challenge_method"] = "S256",
        };

        var endpoint = configuration.AuthorizationEndpoint;
        var separator = endpoint.Contains('?', StringComparison.Ordinal) ? '&' : '?';
        var queryText = string.Join(
            '&',
            query.Select(x => $"{x.Key}={Uri.EscapeDataString(x.Value)}")
        );
        return new Uri($"{endpoint}{separator}{queryText}");
    }

    public async Task<OidcUser> CompleteSignInAsync(
        string code,
        OidcAttemptSecrets attempt,
        CancellationToken ct
    )
    {
        var configuration = await GetConfigurationAsync(ct);
        var tokens = await ExchangeCodeAsync(configuration, code, attempt, ct);
        var idToken = await ValidateIdTokenAsync(tokens.IdToken, attempt);

        var claims = new UserClaims(
            Subject: idToken.Subject,
            Email: StringClaim(idToken, "email"),
            EmailVerified: BoolClaim(idToken, "email_verified"),
            PreferredUsername: StringClaim(idToken, "preferred_username"),
            Name: StringClaim(idToken, "name")
        );

        if (!string.IsNullOrEmpty(configuration.UserInfoEndpoint) && tokens.AccessToken is not null)
        {
            claims = await ReadUserInfoAsync(
                configuration.UserInfoEndpoint,
                tokens.AccessToken,
                claims,
                ct
            );
        }

        return new OidcUser(
            claims.Subject,
            claims.Email,
            claims.EmailVerified,
            claims.PreferredUsername ?? claims.Name ?? claims.Email ?? claims.Subject
        );
    }

    private async Task<OpenIdConnectConfiguration> GetConfigurationAsync(CancellationToken ct)
    {
        OpenIdConnectConfiguration configuration;
        try
        {
            configuration = await _configuration.GetConfigurationAsync(ct);
        }
        catch (Exception e) when (e is InvalidOperationException or HttpRequestException)
        {
            throw new OidcProviderException(
                $"Cannot read the identity provider's discovery document from "
                    + $"{_configuration.MetadataAddress}: {e.Message}",
                e
            );
        }

        // A document that names another issuer belongs to another provider, or to a proxy that
        // rewrote it; trusting it would accept that provider's tokens.
        if (
            !string.Equals(
                configuration.Issuer?.TrimEnd('/'),
                IssuerText(_settings.Issuer),
                StringComparison.Ordinal
            )
        )
        {
            throw new OidcProviderException(
                $"The identity provider's discovery document names issuer "
                    + $"'{configuration.Issuer}', not the configured '{IssuerText(_settings.Issuer)}'"
            );
        }

        return configuration;
    }

    private async Task<TokenResponse> ExchangeCodeAsync(
        OpenIdConnectConfiguration configuration,
        string code,
        OidcAttemptSecrets attempt,
        CancellationToken ct
    )
    {
        var form = new Dictionary<string, string>
        {
            ["grant_type"] = "authorization_code",
            ["code"] = code,
            ["redirect_uri"] = _settings.RedirectUrl.AbsoluteUri,
            ["code_verifier"] = attempt.CodeVerifier,
        };

        using var request = new HttpRequestMessage(HttpMethod.Post, configuration.TokenEndpoint);
        if (UsesPostedSecret(configuration))
        {
            form["client_id"] = _settings.ClientId;
            form["client_secret"] = _settings.ClientSecret;
        }
        else
        {
            // RFC 6749 section 2.3.1: each part is form-encoded before the Basic encoding.
            var credentials =
                $"{Uri.EscapeDataString(_settings.ClientId)}:{Uri.EscapeDataString(_settings.ClientSecret)}";
            request.Headers.Authorization = new AuthenticationHeaderValue(
                "Basic",
                Convert.ToBase64String(Encoding.UTF8.GetBytes(credentials))
            );
        }

        request.Content = new FormUrlEncodedContent(form);

        using var response = await SendAsync(request, "token", ct);
        using var body = await ReadJsonAsync(response, "token", ct);
        var root = body.RootElement;
        if (!response.IsSuccessStatusCode)
        {
            throw new OidcProviderException(
                $"The identity provider refused the code exchange ({(int)response.StatusCode}"
                    + $"{ErrorText(root)})"
            );
        }

        if (OptionalString(root, "id_token") is not { } idToken)
        {
            throw new OidcProviderException("The identity provider's token answer has no ID token");
        }

        return new TokenResponse(idToken, OptionalString(root, "access_token"));
    }

    private async Task<JsonWebToken> ValidateIdTokenAsync(
        string idToken,
        OidcAttemptSecrets attempt
    )
    {
        var result = await _tokens.ValidateTokenAsync(
            idToken,
            new TokenValidationParameters
            {
                // Supplies the issuer and the signing keys, and refreshes the keys on a miss.
                ConfigurationManager = _configuration,
                ValidAudience = _settings.ClientId,
            }
        );

        if (!result.IsValid)
        {
            throw new OidcProviderException(
                $"The ID token failed validation: {result.Exception?.Message ?? "no reason given"}"
            );
        }

        var token = (JsonWebToken)result.SecurityToken;
        if (StringClaim(token, "nonce") != attempt.Nonce)
        {
            throw new OidcProviderException(
                "The ID token's nonce does not match the sign-in attempt"
            );
        }

        if (string.IsNullOrEmpty(token.Subject))
        {
            throw new OidcProviderException("The ID token has no subject");
        }

        return token;
    }

    // The ID token stays authoritative for the subject; user info only adds claims the token left
    // out, and must describe the same user.
    private async Task<UserClaims> ReadUserInfoAsync(
        string endpoint,
        string accessToken,
        UserClaims claims,
        CancellationToken ct
    )
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, endpoint);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);

        using var response = await SendAsync(request, "user info", ct);
        if (!response.IsSuccessStatusCode)
        {
            throw new OidcProviderException(
                $"The identity provider refused the user info request ({(int)response.StatusCode})"
            );
        }

        using var body = await ReadJsonAsync(response, "user info", ct);
        var root = body.RootElement;
        if (OptionalString(root, "sub") != claims.Subject)
        {
            throw new OidcProviderException(
                "The identity provider's user info describes another user than the ID token"
            );
        }

        var userInfoEmail = OptionalString(root, "email");
        return claims with
        {
            Email = claims.Email ?? userInfoEmail,
            // Verification belongs to the address it came with.
            EmailVerified = claims.Email is not null
                ? claims.EmailVerified
                : OptionalBool(root, "email_verified"),
            PreferredUsername = claims.PreferredUsername
                ?? OptionalString(root, "preferred_username"),
            Name = claims.Name ?? OptionalString(root, "name"),
        };
    }

    private async Task<HttpResponseMessage> SendAsync(
        HttpRequestMessage request,
        string what,
        CancellationToken ct
    )
    {
        try
        {
            return await _http.SendAsync(request, ct);
        }
        catch (HttpRequestException e)
        {
            throw new OidcProviderException(
                $"Cannot reach the identity provider's {what} endpoint: {e.Message}",
                e
            );
        }
        catch (TaskCanceledException e) when (!ct.IsCancellationRequested)
        {
            throw new OidcProviderException(
                $"The identity provider's {what} endpoint did not answer in time",
                e
            );
        }
    }

    private static async Task<JsonDocument> ReadJsonAsync(
        HttpResponseMessage response,
        string what,
        CancellationToken ct
    )
    {
        try
        {
            await using var stream = await response.Content.ReadAsStreamAsync(ct);
            var body = await JsonDocument.ParseAsync(stream, cancellationToken: ct);
            if (body.RootElement.ValueKind == JsonValueKind.Object)
            {
                return body;
            }

            body.Dispose();
        }
        catch (JsonException)
        {
            // Reported below without the body, which may hold a token.
        }

        throw new OidcProviderException(
            $"The identity provider's {what} answer is not a JSON object ({(int)response.StatusCode})"
        );
    }

    private static bool UsesPostedSecret(OpenIdConnectConfiguration configuration)
    {
        var methods = configuration.TokenEndpointAuthMethodsSupported;
        return methods.Count > 0
            && !methods.Contains("client_secret_basic")
            && methods.Contains("client_secret_post");
    }

    private static string CodeChallenge(string verifier) =>
        Base64UrlEncoder.Encode(SHA256.HashData(Encoding.ASCII.GetBytes(verifier)));

    // Uri adds a trailing slash to a bare host; the issuer identifier has none.
    private static string IssuerText(Uri issuer) => issuer.AbsoluteUri.TrimEnd('/');

    // The provider's own error code is safe to log; its description is free text and is left out.
    private static string ErrorText(JsonElement root) =>
        OptionalString(root, "error") is { } error ? $", {ClientInput.ForLog(error)}" : "";

    private static string? StringClaim(JsonWebToken token, string name) =>
        token.TryGetPayloadValue<string>(name, out var value) && !string.IsNullOrEmpty(value)
            ? value
            : null;

    // Some providers send booleans as the strings "true" and "false".
    private static bool BoolClaim(JsonWebToken token, string name) =>
        (token.TryGetPayloadValue<bool>(name, out var value) && value)
        || (
            token.TryGetPayloadValue<string>(name, out var text)
            && string.Equals(text, "true", StringComparison.OrdinalIgnoreCase)
        );

    private static string? OptionalString(JsonElement root, string name) =>
        root.TryGetProperty(name, out var value)
        && value.ValueKind == JsonValueKind.String
        && value.GetString() is { Length: > 0 } text
            ? text
            : null;

    private static bool OptionalBool(JsonElement root, string name) =>
        root.TryGetProperty(name, out var value)
        && (
            value.ValueKind == JsonValueKind.True
            || (
                value.ValueKind == JsonValueKind.String
                && string.Equals(value.GetString(), "true", StringComparison.OrdinalIgnoreCase)
            )
        );

    private sealed record TokenResponse(string IdToken, string? AccessToken);

    private sealed record UserClaims(
        string Subject,
        string? Email,
        bool EmailVerified,
        string? PreferredUsername,
        string? Name
    );
}

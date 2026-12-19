using System.Globalization;
using System.Text;
using Recyclarr.Platform;

namespace Recyclarr.Server.Api.Auth.Oidc;

/// <summary>
/// OIDC sign-in through an identity provider (ADR-040), from the <c>RECYCLARR_AUTH_OIDC_</c>
/// environment variables.
/// </summary>
/// <remarks>
/// <see cref="RedirectUrl"/> is the callback's public address, which the operator registers with
/// the provider; the server cannot work it out itself behind a reverse proxy.
/// </remarks>
internal sealed record OidcSettings(
    Uri Issuer,
    string ClientId,
    string ClientSecret,
    Uri RedirectUrl,
    OidcAllowedUser? AllowedUser,
    bool AutoRedirect
)
{
    public const string VariablePrefix = "RECYCLARR_AUTH_OIDC_";
    public const string IssuerVariable = "RECYCLARR_AUTH_OIDC_ISSUER";
    public const string ClientIdVariable = "RECYCLARR_AUTH_OIDC_CLIENT_ID";
    public const string ClientSecretVariable = "RECYCLARR_AUTH_OIDC_CLIENT_SECRET";
    public const string RedirectUrlVariable = "RECYCLARR_AUTH_OIDC_REDIRECT_URL";
    public const string AllowedSubjectVariable = "RECYCLARR_AUTH_OIDC_ALLOWED_SUBJECT";
    public const string AllowedEmailVariable = "RECYCLARR_AUTH_OIDC_ALLOWED_EMAIL";
    public const string AutoRedirectVariable = "RECYCLARR_AUTH_OIDC_AUTO_REDIRECT";

    /// <summary>
    /// The callback's path on the API port, outside the versioned API so that no API version change
    /// moves an address operators register with their provider (ADR-011). <see cref="RedirectUrl"/>
    /// must end with it.
    /// </summary>
    public const string CallbackPath = "/auth/oidc/callback";

    /// <summary>
    /// The callback's earlier path inside API version 1, still answered until the next major
    /// version. It ends with <see cref="CallbackPath"/>, so a redirect address using it passes the
    /// same check.
    /// </summary>
    public const string DeprecatedCallbackPath = "/api/v1" + CallbackPath;

    /// <summary>
    /// Whether <see cref="RedirectUrl"/> still names <see cref="DeprecatedCallbackPath"/>.
    /// </summary>
    public bool UsesDeprecatedCallback =>
        RedirectUrl.AbsolutePath.EndsWith(DeprecatedCallbackPath, StringComparison.Ordinal);

    /// <summary>
    /// What OIDC sessions are issued for: the provider, the client, and who may sign in. The client
    /// secret and redirect address are left out, so rotating the secret keeps sessions.
    /// </summary>
    public string IdentityInput => $"{Issuer}\0{ClientId}\0{AllowedUser?.IdentityInput}";

    // Replaces the generated member list, which would print the client secret wherever the
    // settings reach a log or exception message.
    private bool PrintMembers(StringBuilder builder)
    {
        builder.Append(
            CultureInfo.InvariantCulture,
            $"Issuer = {Issuer}, ClientId = {ClientId}, RedirectUrl = {RedirectUrl}, "
                + $"AllowedUser = {AllowedUser}, AutoRedirect = {AutoRedirect}"
        );
        return true;
    }

    /// <summary>
    /// Returns null when no OIDC variable is set. Setting any of them turns OIDC on, so this throws
    /// <see cref="EnvironmentException"/> when a required one is missing or a value is invalid.
    /// </summary>
    public static OidcSettings? Resolve(EnvironmentSecrets secrets, IConfiguration configuration)
    {
        string? Value(string variable) =>
            configuration[variable] is { Length: > 0 } value ? value : null;

        var issuer = Value(IssuerVariable);
        var clientId = secrets.Locate(ClientIdVariable, "OIDC client ID");
        var clientSecret = secrets.Locate(ClientSecretVariable, "OIDC client secret");
        var redirectUrl = Value(RedirectUrlVariable);
        var allowedSubject = Value(AllowedSubjectVariable);
        var allowedEmail = Value(AllowedEmailVariable);
        var autoRedirect = Value(AutoRedirectVariable);

        string?[] values =
        [
            issuer,
            clientId,
            clientSecret,
            redirectUrl,
            allowedSubject,
            allowedEmail,
            autoRedirect,
        ];
        if (values.All(x => x is null))
        {
            return null;
        }

        if (issuer is null || clientId is null || clientSecret is null || redirectUrl is null)
        {
            var missing = new Dictionary<string, string?>
            {
                [IssuerVariable] = issuer,
                [ClientIdVariable] = clientId,
                [ClientSecretVariable] = clientSecret,
                [RedirectUrlVariable] = redirectUrl,
            }
                .Where(x => x.Value is null)
                .Select(x => x.Key);
            throw new EnvironmentException(
                "OIDC sign-in is partly configured; also set " + string.Join(", ", missing)
            );
        }

        var redirect = ResolveUrl(RedirectUrlVariable, redirectUrl);
        if (!redirect.AbsolutePath.EndsWith(CallbackPath, StringComparison.Ordinal))
        {
            throw new EnvironmentException(
                $"{RedirectUrlVariable} must be the public address of Recyclarr's OIDC callback, "
                    + $"ending in {CallbackPath} (got '{redirectUrl}')"
            );
        }

        return new OidcSettings(
            ResolveUrl(IssuerVariable, issuer),
            clientId,
            clientSecret,
            redirect,
            ResolveAllowedUser(allowedSubject, allowedEmail),
            ResolveAutoRedirect(autoRedirect)
        );
    }

    private static Uri ResolveUrl(string variable, string value)
    {
        if (
            !Uri.TryCreate(value, UriKind.Absolute, out var url)
            || (url.Scheme != Uri.UriSchemeHttp && url.Scheme != Uri.UriSchemeHttps)
        )
        {
            throw new EnvironmentException(
                $"{variable} must be an absolute http or https address (got '{value}')"
            );
        }

        return url;
    }

    private static OidcAllowedUser? ResolveAllowedUser(string? subject, string? email)
    {
        if (subject is not null && email is not null)
        {
            throw new EnvironmentException(
                $"{AllowedSubjectVariable} and {AllowedEmailVariable} are both set; set only one "
                    + "of them"
            );
        }

        return subject is not null ? new AllowedSubject(subject)
            : email is not null ? new AllowedEmail(email)
            : null;
    }

    private static bool ResolveAutoRedirect(string? value)
    {
        if (value is null)
        {
            return false;
        }

        if (!bool.TryParse(value, out var autoRedirect))
        {
            throw new EnvironmentException(
                $"{AutoRedirectVariable} must be true or false (got '{value}')"
            );
        }

        return autoRedirect;
    }
}

/// <summary>
/// The one user allowed to sign in through OIDC, since Recyclarr has a single user (ADR-040).
/// </summary>
internal closed record OidcAllowedUser
{
    /// <summary>
    /// This restriction's part of <see cref="OidcSettings.IdentityInput"/>; the variant prefix keeps
    /// a subject and an email with the same text apart.
    /// </summary>
    public abstract string IdentityInput { get; }

    public abstract bool Allows(OidcUser user);
}

/// <summary>
/// The provider's subject identifier, compared exactly.
/// </summary>
internal sealed record AllowedSubject(string Subject) : OidcAllowedUser
{
    public override string IdentityInput => $"subject:{Subject}";

    public override bool Allows(OidcUser user) =>
        string.Equals(user.Subject, Subject, StringComparison.Ordinal);
}

/// <summary>
/// An email address, compared ignoring letter case, so changing only its case keeps sessions. It
/// matches only an address the provider marks as verified, so an account that claims an address
/// it does not own cannot sign in; a provider that omits <c>email_verified</c> never matches.
/// </summary>
internal sealed record AllowedEmail(string Email) : OidcAllowedUser
{
    public override string IdentityInput => $"email:{Email.ToUpperInvariant()}";

    public override bool Allows(OidcUser user) =>
        user.EmailVerified && string.Equals(user.Email, Email, StringComparison.OrdinalIgnoreCase);
}

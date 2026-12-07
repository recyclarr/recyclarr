namespace Recyclarr.Server.Api.Auth.Oidc;

/// <summary>
/// The short-lived cookie that ties an OIDC sign-in attempt to the browser that started it
/// (ADR-040). Its token is random; the server keeps only its hash with the attempt.
/// </summary>
/// <remarks>
/// <c>SameSite=Lax</c> still sends it on the provider's top-level redirect back to the callback.
/// The path limits it to the OIDC endpoints, and it lives no longer than the attempt. No
/// <c>Secure</c> attribute, for the reason given on <see cref="BrowserSessionCookie"/>.
/// </remarks>
internal static class OidcAttemptCookie
{
    public const string Name = "recyclarr_oidc";

    private static readonly CookieOptions Options = new()
    {
        HttpOnly = true,
        SameSite = SameSiteMode.Lax,
        Path = "/api/v1/auth/oidc",
        IsEssential = true,
        MaxAge = PendingOidcSignIns.Lifetime,
    };

    public static string? Read(HttpRequest request) =>
        request.Cookies.TryGetValue(Name, out var token) && !string.IsNullOrEmpty(token)
            ? token
            : null;

    public static void Write(HttpResponse response, string token) =>
        response.Cookies.Append(Name, token, Options);

    public static void Clear(HttpResponse response) =>
        response.Cookies.Append(
            Name,
            string.Empty,
            new CookieOptions(Options) { MaxAge = TimeSpan.Zero }
        );
}

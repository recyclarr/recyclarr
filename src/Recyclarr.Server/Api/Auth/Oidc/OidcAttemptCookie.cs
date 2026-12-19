namespace Recyclarr.Server.Api.Auth.Oidc;

/// <summary>
/// The short-lived cookie that ties an OIDC sign-in attempt to the browser that started it
/// (ADR-040). Its token is random; the server keeps only its hash with the attempt.
/// </summary>
/// <remarks>
/// <c>SameSite=Lax</c> still sends it on the provider's top-level redirect back to the callback.
/// Its path is the configured redirect address's path, the one address the provider sends the
/// browser back to, so the cookie reaches whichever callback path the operator registered, behind
/// any reverse proxy prefix. It lives no longer than the attempt. No <c>Secure</c> attribute, for
/// the reason given on <see cref="BrowserSessionCookie"/>.
/// </remarks>
internal static class OidcAttemptCookie
{
    public const string Name = "recyclarr_oidc";

    public static string? Read(HttpRequest request) =>
        request.Cookies.TryGetValue(Name, out var token) && !string.IsNullOrEmpty(token)
            ? token
            : null;

    public static void Write(HttpResponse response, OidcSettings oidc, string token) =>
        response.Cookies.Append(Name, token, Options(oidc, PendingOidcSignIns.Lifetime));

    public static void Clear(HttpResponse response, OidcSettings oidc) =>
        response.Cookies.Append(Name, string.Empty, Options(oidc, TimeSpan.Zero));

    private static CookieOptions Options(OidcSettings oidc, TimeSpan maxAge) =>
        new()
        {
            HttpOnly = true,
            SameSite = SameSiteMode.Lax,
            Path = oidc.RedirectUrl.AbsolutePath,
            IsEssential = true,
            MaxAge = maxAge,
        };
}

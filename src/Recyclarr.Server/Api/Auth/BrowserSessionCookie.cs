using System.Buffers.Text;
using System.Security.Cryptography;
using System.Text;

namespace Recyclarr.Server.Api.Auth;

/// <summary>
/// The cookie that carries a browser's session token (ADR-040). The token is 256 random bits with
/// no meaning of its own; the server finds the session by the token's SHA-256 hash.
/// </summary>
/// <remarks>
/// The cookie has no expiry, because the server decides when a session ends, and no
/// <c>Secure</c> attribute, because the server serves plain HTTP and the operator owns TLS
/// (ADR-032). Page scripts cannot read it (<c>HttpOnly</c>), and other sites cannot send it on
/// their own requests that change state (<c>SameSite=Lax</c>).
/// </remarks>
internal static class BrowserSessionCookie
{
    public const string Name = "recyclarr_session";

    private static readonly CookieOptions Options = new()
    {
        HttpOnly = true,
        SameSite = SameSiteMode.Lax,
        Path = "/",
        IsEssential = true,
    };

    public static string NewToken() => Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(32));

    public static byte[] Hash(string token) => SHA256.HashData(Encoding.UTF8.GetBytes(token));

    public static string? Read(HttpRequest request) =>
        request.Cookies.TryGetValue(Name, out var token) && !string.IsNullOrEmpty(token)
            ? token
            : null;

    public static void Write(HttpResponse response, string token) =>
        response.Cookies.Append(Name, token, Options);

    // Cookies.Delete drops MaxAge and sends only an Expires date in 1970
    public static void Clear(HttpResponse response) =>
        response.Cookies.Append(
            Name,
            string.Empty,
            new CookieOptions(Options) { MaxAge = TimeSpan.Zero }
        );
}

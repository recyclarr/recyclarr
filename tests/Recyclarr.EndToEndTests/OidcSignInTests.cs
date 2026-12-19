using System.Net;
using AwesomeAssertions;
using TimeoutAttribute = TUnit.Core.TimeoutAttribute;

namespace Recyclarr.EndToEndTests;

/// <summary>
/// Single sign-on against a real OIDC server: discovery, PKCE, code exchange, ID token checks and
/// user info all run as they do for users (ADR-040).
/// </summary>
[Explicit]
[NotInParallel]
[ClassDataSource<OidcSession>(Shared = SharedType.PerClass)]
internal sealed class OidcSignInTests(OidcSession session)
{
    private const string AttemptCookie = "recyclarr_oidc";
    private const string SessionCookie = "recyclarr_session";

    private static readonly Dictionary<string, string?> AllowedSubject = new()
    {
        ["RECYCLARR_AUTH_OIDC_ALLOWED_SUBJECT"] = "user-1",
    };

    [Test]
    [Timeout(180_000)]
    public async Task Browser_signs_in_through_the_provider_and_signs_out(CancellationToken ct)
    {
        var server = await session.StartServerAsync(OidcSession.AllowedIssuer, AllowedSubject, ct);
        using var http = NewClient(server);

        var callback = await SignInAsync(http, ct);
        var cookie = Cookie(callback, SessionCookie);
        var signedIn = await SendWithSession(http, HttpMethod.Get, "auth/session", cookie, ct);
        var read = await SendWithSession(http, HttpMethod.Get, "instances", cookie, ct);
        var signOut = await SendWithSession(http, HttpMethod.Delete, "auth/session", cookie, ct);
        var afterSignOut = await SendWithSession(http, HttpMethod.Get, "instances", cookie, ct);

        callback.Headers.Location?.OriginalString.Should().Be("/sign-in?returnTo=%2Finstances");
        cookie.Should().NotBeNullOrEmpty();
        signedIn.StatusCode.Should().Be(HttpStatusCode.OK);
        (await signedIn.Content.ReadFromJsonAsync<SessionBody>(ct))?.Username.Should().Be("alice");
        read.StatusCode.Should().Be(HttpStatusCode.OK);
        signOut.StatusCode.Should().Be(HttpStatusCode.NoContent);
        afterSignOut.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    // Operators registered this address with their provider before the callback moved.
    [Test]
    [Timeout(180_000)]
    public async Task Deprecated_callback_address_still_signs_the_browser_in(CancellationToken ct)
    {
        var deprecated = new Uri("http://recyclarr.test/api/v1/auth/oidc/callback");
        var variables = new Dictionary<string, string?>(AllowedSubject)
        {
            ["RECYCLARR_AUTH_OIDC_REDIRECT_URL"] = deprecated.AbsoluteUri,
        };
        var server = await session.StartServerAsync(OidcSession.AllowedIssuer, variables, ct);
        using var http = NewClient(server);

        var callback = await SignInAsync(http, ct, deprecated);

        callback.Headers.Location?.OriginalString.Should().Be("/sign-in?returnTo=%2Finstances");
        Cookie(callback, SessionCookie).Should().NotBeNullOrEmpty();
    }

    [Test]
    [Timeout(180_000)]
    public async Task User_other_than_the_allowed_one_gets_no_session(CancellationToken ct)
    {
        var server = await session.StartServerAsync(OidcSession.OtherIssuer, AllowedSubject, ct);
        using var http = NewClient(server);

        var callback = await SignInAsync(http, ct);

        callback
            .Headers.Location?.OriginalString.Should()
            .Be("/sign-in?returnTo=%2Finstances&error=notAllowed");
        Cookie(callback, SessionCookie).Should().BeNull();
    }

    // Each sign-in mode owns its sessions: a local user change leaves OIDC sessions alone, and a
    // change to who may sign in through OIDC ends them.
    [Test]
    [Timeout(240_000)]
    public async Task Restarts_end_oidc_sessions_only_when_the_oidc_identity_changes(
        CancellationToken ct
    )
    {
        var withLocalUser = new Dictionary<string, string?>(AllowedSubject)
        {
            ["RECYCLARR_AUTH_USERNAME"] = "alice",
            ["RECYCLARR_AUTH_PASSWORD"] = "first local password",
        };
        var server = await session.StartServerAsync(OidcSession.AllowedIssuer, withLocalUser, ct);
        string? cookie;
        using (var http = NewClient(server))
        {
            cookie = Cookie(await SignInAsync(http, ct), SessionCookie);
        }

        var otherLocalUser = new Dictionary<string, string?>(withLocalUser)
        {
            ["RECYCLARR_AUTH_PASSWORD"] = "second local password",
        };
        server = await session.StartServerAsync(OidcSession.AllowedIssuer, otherLocalUser, ct);
        HttpResponseMessage afterLocalChange;
        using (var http = NewClient(server))
        {
            afterLocalChange = await SendWithSession(
                http,
                HttpMethod.Get,
                "auth/session",
                cookie,
                ct
            );
        }

        var allowedByEmail = new Dictionary<string, string?>(otherLocalUser)
        {
            ["RECYCLARR_AUTH_OIDC_ALLOWED_SUBJECT"] = null,
            ["RECYCLARR_AUTH_OIDC_ALLOWED_EMAIL"] = "alice@example.com",
        };
        server = await session.StartServerAsync(OidcSession.AllowedIssuer, allowedByEmail, ct);
        HttpResponseMessage afterOidcChange;
        using (var http = NewClient(server))
        {
            afterOidcChange = await SendWithSession(
                http,
                HttpMethod.Get,
                "auth/session",
                cookie,
                ct
            );
        }

        afterLocalChange.StatusCode.Should().Be(HttpStatusCode.OK);
        afterOidcChange.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    // Follows the browser's path: start, open the provider address, carry the code back.
    private static async Task<HttpResponseMessage> SignInAsync(
        HttpClient http,
        CancellationToken ct,
        Uri? redirectUrl = null
    )
    {
        redirectUrl ??= OidcSession.RedirectUrl;
        var start = await http.PostAsJsonAsync(
            "auth/oidc/sign-in",
            new { ReturnTo = "/instances" },
            ct
        );
        start.StatusCode.Should().Be(HttpStatusCode.OK);
        var body = await start.Content.ReadFromJsonAsync<StartBody>(ct);
        body.Should().NotBeNull();

        var authorize = await http.GetAsync(body.AuthorizationUrl, ct);
        authorize.StatusCode.Should().Be(HttpStatusCode.Found);
        var redirect = authorize.Headers.Location;
        redirect.Should().NotBeNull();
        redirect.GetLeftPart(UriPartial.Path).Should().Be(redirectUrl.AbsoluteUri);

        using var callback = new HttpRequestMessage(
            HttpMethod.Get,
            new Uri($"{redirect.AbsolutePath}{redirect.Query}", UriKind.Relative)
        );
        callback.Headers.Add("Cookie", $"{AttemptCookie}={Cookie(start, AttemptCookie)}");
        var response = await http.SendAsync(callback, ct);
        response.StatusCode.Should().Be(HttpStatusCode.Found);
        return response;
    }

    // The provider is on another host, so redirects and cookies are handled by hand, as checked
    // steps, never by the handler. Shared by every client, which leaves it undisposed.
    private static readonly HttpClientHandler Handler = new()
    {
        AllowAutoRedirect = false,
        UseCookies = false,
        CheckCertificateRevocationList = true,
    };

    private static HttpClient NewClient(Uri server) =>
        new(Handler, disposeHandler: false) { BaseAddress = new Uri(server, "/api/v1/") };

    private static async Task<HttpResponseMessage> SendWithSession(
        HttpClient http,
        HttpMethod method,
        string path,
        string? cookie,
        CancellationToken ct
    )
    {
        using var request = new HttpRequestMessage(method, new Uri(path, UriKind.Relative));
        request.Headers.Add("Cookie", $"{SessionCookie}={cookie}");

        // The web UI marks its own requests; the server refuses session changes without the mark.
        request.Headers.Add("X-Recyclarr-Web-UI", "true");
        return await http.SendAsync(request, ct);
    }

    private static string? Cookie(HttpResponseMessage response, string name) =>
        response.Headers.TryGetValues("Set-Cookie", out var cookies)
            ? cookies
                .Select(c => c.Split(';')[0])
                .Where(c => c.StartsWith(name + "=", StringComparison.Ordinal))
                .Select(c => c[(name.Length + 1)..])
                .SingleOrDefault()
            : null;

    private sealed record StartBody(Uri AuthorizationUrl);

    private sealed record SessionBody(string Username);
}

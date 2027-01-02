using System.Globalization;
using System.Net;
using System.Web;
using Autofac;
using Microsoft.Extensions.Time.Testing;
using NSubstitute.ExceptionExtensions;
using Recyclarr.Server.Api;
using Recyclarr.Server.Api.Auth.Oidc;
using Recyclarr.Server.TestLibrary;
using Serilog.Events;

namespace Recyclarr.Server.Tests.Http;

/// <summary>
/// The anonymous OIDC endpoints: starting single sign-on, and the callback the identity provider
/// sends the browser back to (ADR-040). The provider itself is replaced; the end-to-end tests run
/// the real exchange against an OIDC server.
/// </summary>
internal sealed class OidcSignInHttpTest : ServerHttpFixture
{
    private const string ClientSecret = "oidc-client-secret-value";
    private const string AttemptCookie = "recyclarr_oidc";
    private const string SessionCookie = "recyclarr_session";
    private const string CallbackPath = "/auth/oidc/callback";
    private const string DeprecatedCallbackPath = "/api/v1/auth/oidc/callback";

    private static readonly Uri StartRoute = new("/api/v1/auth/oidc/sign-in", UriKind.Relative);
    private static readonly Uri SessionRoute = new("/api/v1/auth/session", UriKind.Relative);
    private static readonly Uri ReadRoute = new("/api/v1/guide/radarr/qualities", UriKind.Relative);

    private static readonly OidcUser AllowedUser = new(
        "user-1",
        "alice@example.com",
        EmailVerified: true,
        "alice"
    );

    private readonly IOidcProvider _provider = Substitute.For<IOidcProvider>();
    private readonly FakeTimeProvider _time = new(new DateTimeOffset(2026, 1, 1, 0, 0, 0, default));
    private readonly RecordingLogger _log = new();

    protected override void RegisterStubsAndMocks(ContainerBuilder builder)
    {
        builder.RegisterInstance(_provider).As<IOidcProvider>();
        builder.RegisterInstance(_time).As<TimeProvider>();
        builder.RegisterInstance(_log).As<ILogger>();
    }

    [Before(Test)]
    public void UseOidc()
    {
        Env.Set("RECYCLARR_AUTH_OIDC_ISSUER", "https://id.example.com");
        Env.Set("RECYCLARR_AUTH_OIDC_CLIENT_ID", "recyclarr");
        Env.Set("RECYCLARR_AUTH_OIDC_CLIENT_SECRET", ClientSecret);
        Env.Set("RECYCLARR_AUTH_OIDC_REDIRECT_URL", "https://recyclarr.example.com" + CallbackPath);
        Env.Set("RECYCLARR_AUTH_OIDC_ALLOWED_SUBJECT", AllowedUser.Subject);

        _provider
            .GetAuthorizationUrlAsync(default!, default)
            // Null-tolerant: a test that reconfigures the call invokes this once with default args.
            .ReturnsForAnyArgs(x => new Uri(
                $"https://id.example.com/authorize?state={x.Arg<OidcAttemptSecrets?>()?.State}"
            ));
        _provider.CompleteSignInAsync(default!, default!, default).ReturnsForAnyArgs(AllowedUser);
    }

    [Test]
    public async Task Start_returns_the_provider_address_and_an_attempt_cookie()
    {
        using var client = Anonymous(CreateClient());

        var response = await client.PostAsJsonAsync(StartRoute, new { ReturnTo = "/instances" });

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        var body = await response.Content.ReadFromJsonAsync<StartBody>();
        body?.AuthorizationUrl.Host.Should().Be("id.example.com");
        response
            .Headers.GetValues("Set-Cookie")
            .Should()
            .ContainSingle(c => c.StartsWith(AttemptCookie + "=", StringComparison.Ordinal))
            .Which.Should()
            .Contain("max-age=600")
            .And.Contain($"path={CallbackPath}")
            .And.Contain("samesite=lax")
            .And.Contain("httponly");
    }

    [Test]
    public async Task Start_without_oidc_configured_is_refused()
    {
        Env.Set("RECYCLARR_AUTH_OIDC_ISSUER", null);
        Env.Set("RECYCLARR_AUTH_OIDC_CLIENT_ID", null);
        Env.Set("RECYCLARR_AUTH_OIDC_CLIENT_SECRET", null);
        Env.Set("RECYCLARR_AUTH_OIDC_REDIRECT_URL", null);
        Env.Set("RECYCLARR_AUTH_OIDC_ALLOWED_SUBJECT", null);
        using var client = Anonymous(CreateClient());

        var response = await client.PostAsJsonAsync(StartRoute, new { });

        response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await ProblemCode(response)).Should().Be("signInNotConfigured");
    }

    [Test]
    public async Task Start_from_another_site_is_refused()
    {
        using var client = Anonymous(CreateClient());
        using var request = new HttpRequestMessage(HttpMethod.Post, StartRoute)
        {
            Content = JsonContent.Create(new { }),
        };
        request.Headers.Add("Sec-Fetch-Site", "same-site");

        var response = await client.SendAsync(request);

        response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await ProblemCode(response)).Should().Be("crossSiteRequest");
    }

    [Test]
    public async Task Start_with_an_oversized_return_address_is_refused()
    {
        using var client = Anonymous(CreateClient());

        var response = await client.PostAsJsonAsync(
            StartRoute,
            new { ReturnTo = "/" + new string('a', 2048) }
        );

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await ProblemCode(response)).Should().Be("valueTooLong");
    }

    [Test]
    public async Task Start_reports_an_unreachable_provider()
    {
        _provider
            .GetAuthorizationUrlAsync(default!, default)
            .ThrowsAsyncForAnyArgs(new OidcProviderException("connection refused"));
        using var client = Anonymous(CreateClient());

        var response = await client.PostAsJsonAsync(StartRoute, new { });

        response.StatusCode.Should().Be(HttpStatusCode.BadGateway);
        (await ProblemCode(response)).Should().Be("identityProviderUnavailable");
        response.Headers.Contains("Set-Cookie").Should().BeFalse();
    }

    [Test]
    public async Task Too_many_sign_ins_in_progress_are_refused_until_one_expires()
    {
        using var client = Anonymous(CreateClient());
        for (var i = 0; i < PendingOidcSignIns.Capacity; i++)
        {
            (await client.PostAsJsonAsync(StartRoute, new { }))
                .StatusCode.Should()
                .Be(HttpStatusCode.OK);
        }

        var full = await client.PostAsJsonAsync(StartRoute, new { });
        _time.Advance(PendingOidcSignIns.Lifetime);
        var afterExpiry = await client.PostAsJsonAsync(StartRoute, new { });

        full.StatusCode.Should().Be(HttpStatusCode.TooManyRequests);
        (await ProblemCode(full)).Should().Be("tooManySignIns");
        full.Headers.RetryAfter?.Delta.Should().Be(PendingOidcSignIns.Lifetime);
        afterExpiry.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Test]
    public async Task Callback_signs_the_browser_in_and_returns_to_the_start_address()
    {
        using var client = Anonymous(CreateClient());
        var attempt = await Start(client, "/instances?tab=yaml");

        var callback = await Callback(client, attempt);
        var sessionCookie = Cookie(callback, SessionCookie);
        WithCookie(client, sessionCookie!);
        var session = await client.GetFromJsonAsync<SessionBody>(SessionRoute);
        var read = await client.GetAsync(ReadRoute);

        Location(callback).Should().Be("/sign-in?returnTo=%2Finstances%3Ftab%3Dyaml");
        sessionCookie.Should().NotBeNullOrEmpty();
        Cookie(callback, AttemptCookie).Should().BeEmpty();
        session?.Username.Should().Be("alice");
        read.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    // OAuth sets no maximum code length; Microsoft Entra ID sends codes longer than 2048 characters.
    [Test]
    public async Task Callback_with_a_long_code_signs_the_browser_in()
    {
        using var client = Anonymous(CreateClient());
        var attempt = await Start(client, returnTo: null);
        var code = new string('c', 6000);

        var callback = await Callback(client, attempt, $"code={code}");

        Location(callback).Should().Be("/sign-in");
        Cookie(callback, SessionCookie).Should().NotBeNullOrEmpty();
        await _provider
            .Received()
            .CompleteSignInAsync(code, Arg.Any<OidcAttemptSecrets>(), Arg.Any<CancellationToken>());
    }

    [Test]
    public async Task Deprecated_callback_address_still_signs_the_browser_in()
    {
        Env.Set(
            "RECYCLARR_AUTH_OIDC_REDIRECT_URL",
            "https://recyclarr.example.com" + DeprecatedCallbackPath
        );
        using var client = Anonymous(CreateClient());
        var start = await client.PostAsJsonAsync(StartRoute, new { ReturnTo = "/instances" });
        var attempt = await Start(client, "/instances");

        var callback = await Callback(client, attempt, path: DeprecatedCallbackPath);

        start
            .Headers.GetValues("Set-Cookie")
            .Should()
            .ContainSingle(c => c.StartsWith(AttemptCookie + "=", StringComparison.Ordinal))
            .Which.Should()
            .Contain($"path={DeprecatedCallbackPath}");
        Location(callback).Should().Be("/sign-in?returnTo=%2Finstances");
        Cookie(callback, SessionCookie).Should().NotBeNullOrEmpty();
    }

    [Test]
    public async Task Callback_without_the_attempt_cookie_reports_an_expired_sign_in()
    {
        using var client = Anonymous(CreateClient());
        var attempt = await Start(client, "/instances");

        var callback = await Callback(client, attempt with { BrowserToken = null });

        Location(callback).Should().Be("/sign-in?error=expired");
        Cookie(callback, SessionCookie).Should().BeNull();
    }

    [Test]
    public async Task Callback_for_an_unknown_attempt_reports_an_expired_sign_in()
    {
        using var client = Anonymous(CreateClient());
        var attempt = await Start(client, returnTo: null);

        var callback = await Callback(client, attempt with { State = "unknown-state" });

        Location(callback).Should().Be("/sign-in?error=expired");
        Cookie(callback, SessionCookie).Should().BeNull();
    }

    [Test]
    public async Task Callback_after_the_attempt_lifetime_reports_an_expired_sign_in()
    {
        using var client = Anonymous(CreateClient());
        var attempt = await Start(client, returnTo: null);
        _time.Advance(PendingOidcSignIns.Lifetime);

        var callback = await Callback(client, attempt);

        Location(callback).Should().Be("/sign-in?error=expired");
    }

    // Another browser that learns the state cannot finish the sign-in, or cancel it.
    [Test]
    public async Task Callback_from_another_browser_is_refused_and_leaves_the_attempt()
    {
        using var client = Anonymous(CreateClient());
        var attempt = await Start(client, returnTo: null);
        var other = await Start(client, returnTo: null);

        var foreign = await Callback(client, attempt with { BrowserToken = other.BrowserToken });
        var owner = await Callback(client, attempt);

        Location(foreign).Should().Be("/sign-in?error=expired");
        Cookie(owner, SessionCookie).Should().NotBeNullOrEmpty();
    }

    [Test]
    public async Task Callback_works_once_per_attempt()
    {
        using var client = Anonymous(CreateClient());
        var attempt = await Start(client, returnTo: null);

        await Callback(client, attempt);
        var replay = await Callback(client, attempt);

        Location(replay).Should().Be("/sign-in?error=expired");
        Cookie(replay, SessionCookie).Should().BeNull();
    }

    [Test]
    public async Task Parallel_callbacks_for_one_attempt_sign_in_once()
    {
        using var client = Anonymous(CreateClient());
        var attempt = await Start(client, returnTo: null);

        var callbacks = await Task.WhenAll(Callbacks(client, attempt, 10));

        callbacks.Should().ContainSingle(r => Cookie(r, SessionCookie) != null);
        callbacks
            .Where(r => Cookie(r, SessionCookie) == null)
            .Should()
            .AllSatisfy(r => Location(r).Should().Be("/sign-in?error=expired"));
    }

    [Test]
    public async Task Provider_refusal_reports_denied_and_keeps_the_return_address()
    {
        using var client = Anonymous(CreateClient());
        var attempt = await Start(client, "/instances");

        var callback = await Callback(client, attempt, "error=access_denied");

        Location(callback).Should().Be("/sign-in?returnTo=%2Finstances&error=denied");
        Cookie(callback, SessionCookie).Should().BeNull();
    }

    [Test]
    public async Task User_other_than_the_allowed_one_is_refused()
    {
        _provider
            .CompleteSignInAsync(default!, default!, default)
            .ReturnsForAnyArgs(AllowedUser with { Subject = "user-2" });
        using var client = Anonymous(CreateClient());
        var attempt = await Start(client, returnTo: null);

        var callback = await Callback(client, attempt);

        Location(callback).Should().Be("/sign-in?error=notAllowed");
        Cookie(callback, SessionCookie).Should().BeNull();
    }

    [Test]
    [Arguments(true, DisplayName = "Verified email in another letter case")]
    [Arguments(false, DisplayName = "Unverified email")]
    public async Task Allowed_email_must_be_verified(bool verified)
    {
        Env.Set("RECYCLARR_AUTH_OIDC_ALLOWED_SUBJECT", null);
        Env.Set("RECYCLARR_AUTH_OIDC_ALLOWED_EMAIL", "Alice@Example.com");
        _provider
            .CompleteSignInAsync(default!, default!, default)
            .ReturnsForAnyArgs(AllowedUser with { EmailVerified = verified });
        using var client = Anonymous(CreateClient());
        var attempt = await Start(client, returnTo: null);

        var callback = await Callback(client, attempt);

        Location(callback).Should().Be(verified ? "/sign-in" : "/sign-in?error=notAllowed");
    }

    [Test]
    public async Task Failed_code_exchange_reports_failed()
    {
        _provider
            .CompleteSignInAsync(default!, default!, default)
            .ThrowsAsyncForAnyArgs(new OidcProviderException("the ID token failed validation"));
        using var client = Anonymous(CreateClient());
        var attempt = await Start(client, returnTo: null);

        var callback = await Callback(client, attempt);

        Location(callback).Should().Be("/sign-in?error=failed");
        Cookie(callback, SessionCookie).Should().BeNull();
    }

    [Test]
    public async Task Callback_without_oidc_configured_reports_failed()
    {
        Env.Set("RECYCLARR_AUTH_OIDC_ISSUER", null);
        Env.Set("RECYCLARR_AUTH_OIDC_CLIENT_ID", null);
        Env.Set("RECYCLARR_AUTH_OIDC_CLIENT_SECRET", null);
        Env.Set("RECYCLARR_AUTH_OIDC_REDIRECT_URL", null);
        Env.Set("RECYCLARR_AUTH_OIDC_ALLOWED_SUBJECT", null);
        using var client = Anonymous(CreateClient());

        var callback = await client.GetAsync(
            new Uri($"{CallbackPath}?state=s&code=c", UriKind.Relative)
        );

        Location(callback).Should().Be("/sign-in?error=failed");
    }

    [Test]
    public async Task Hostile_provider_error_is_escaped_and_capped_in_the_log()
    {
        using var client = Anonymous(CreateClient());
        var attempt = await Start(client, returnTo: null);
        var error = "fake\nERROR line" + new string('x', 500);

        var callback = await Callback(client, attempt, $"error={Uri.EscapeDataString(error)}");

        Location(callback).Should().Be("/sign-in?error=denied");
        var logged = _log
            .Events.Should()
            .ContainSingle(e =>
                e.MessageTemplate.Text.Contains("{Error}", StringComparison.Ordinal)
            )
            .Which.RenderMessage(CultureInfo.InvariantCulture);
        logged.Should().Contain("fake\\u000aERROR line").And.NotContain("\n");
        logged.Length.Should().BeLessThan(250);
    }

    [Test]
    public async Task Oversized_state_reports_an_expired_sign_in()
    {
        using var client = Anonymous(CreateClient());
        var attempt = await Start(client, returnTo: null);

        var callback = await Callback(client, attempt with { State = new string('s', 5000) });

        Location(callback).Should().Be("/sign-in?error=expired");
    }

    [Test]
    public async Task Client_secret_stays_out_of_the_log()
    {
        using var client = Anonymous(CreateClient());
        var attempt = await Start(client, returnTo: null);

        await Callback(client, attempt);

        _log.Events.Should()
            .NotContain(e =>
                e.RenderMessage(CultureInfo.InvariantCulture)
                    .Contains(ClientSecret, StringComparison.Ordinal)
            );
    }

    private static async Task<Attempt> Start(HttpClient client, string? returnTo)
    {
        var response = await client.PostAsJsonAsync(StartRoute, new { ReturnTo = returnTo ?? "" });
        response.StatusCode.Should().Be(HttpStatusCode.OK);
        var body = await response.Content.ReadFromJsonAsync<StartBody>();
        body.Should().NotBeNull();
        var state = HttpUtility.ParseQueryString(body.AuthorizationUrl.Query)["state"];
        state.Should().NotBeNull();
        return new Attempt(state, Cookie(response, AttemptCookie));
    }

    private static async Task<HttpResponseMessage> Callback(
        HttpClient client,
        Attempt attempt,
        string? query = null,
        string path = CallbackPath
    )
    {
        var parameters = query ?? "code=provider-code";
        using var request = new HttpRequestMessage(
            HttpMethod.Get,
            new Uri(
                $"{path}?state={Uri.EscapeDataString(attempt.State)}&{parameters}",
                UriKind.Relative
            )
        );
        if (attempt.BrowserToken is not null)
        {
            request.Headers.Add("Cookie", $"{AttemptCookie}={attempt.BrowserToken}");
        }

        var response = await client.SendAsync(request);
        response.StatusCode.Should().Be(HttpStatusCode.Found);
        return response;
    }

    private static List<Task<HttpResponseMessage>> Callbacks(
        HttpClient client,
        Attempt attempt,
        int count
    )
    {
        var callbacks = new List<Task<HttpResponseMessage>>();
        for (var i = 0; i < count; i++)
        {
            callbacks.Add(Callback(client, attempt));
        }

        return callbacks;
    }

    // The cookie's value from the response, empty when the response clears it, null when absent.
    private static string? Cookie(HttpResponseMessage response, string name) =>
        response.Headers.TryGetValues("Set-Cookie", out var cookies)
            ? cookies
                .Select(c => c.Split(';')[0])
                .Where(c => c.StartsWith(name + "=", StringComparison.Ordinal))
                .Select(c => c[(name.Length + 1)..])
                .SingleOrDefault()
            : null;

    private static string? Location(HttpResponseMessage response) =>
        response.Headers.Location?.OriginalString;

    private static async Task<string?> ProblemCode(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<ApiProblemDetails>())?.Problems.Single().Code;

    private static HttpClient Anonymous(HttpClient client)
    {
        client.DefaultRequestHeaders.Authorization = null;
        return client;
    }

    private static void WithCookie(HttpClient client, string token)
    {
        client.DefaultRequestHeaders.Remove("Cookie");
        client.DefaultRequestHeaders.Add("Cookie", $"{SessionCookie}={token}");
    }

    private sealed record Attempt(string State, string? BrowserToken);

    private sealed record StartBody(Uri AuthorizationUrl);

    private sealed record SessionBody(string Username);

    private sealed class RecordingLogger : ILogger
    {
        private readonly List<LogEvent> _events = [];

        public IReadOnlyList<LogEvent> Events
        {
            get
            {
                lock (_events)
                {
                    return [.. _events];
                }
            }
        }

        public void Write(LogEvent logEvent)
        {
            lock (_events)
            {
                _events.Add(logEvent);
            }
        }
    }
}

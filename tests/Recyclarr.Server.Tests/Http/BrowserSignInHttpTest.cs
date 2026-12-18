using System.Diagnostics.CodeAnalysis;
using System.Globalization;
using System.IO.Abstractions;
using System.Net;
using Autofac;
using Microsoft.Extensions.Time.Testing;
using Recyclarr.Server.Api;
using Recyclarr.Server.Api.Auth;
using Recyclarr.Server.Hosting;
using Recyclarr.Server.Persistence;
using Recyclarr.Server.TestLibrary;
using Recyclarr.TestLibrary;
using Serilog.Events;

namespace Recyclarr.Server.Tests.Http;

/// <summary>
/// Browsers sign in with the local user and then authenticate with a session cookie that the
/// server stores and expires (ADR-040).
/// </summary>
[SuppressMessage(
    "Design",
    "CA1001:Types that own disposable fields should be disposable",
    Justification = "The [After(Test)] hook disposes the shared database and extra servers"
)]
internal sealed class BrowserSignInHttpTest : ServerHttpFixture
{
    private const string Username = "alice";
    private const string Password = "correct horse battery";
    private const string SessionCookie = "recyclarr_session";

    private static readonly Uri SignInRoute = new("/api/v1/auth/session", UriKind.Relative);
    private static readonly Uri OptionsRoute = new(
        "/api/v1/auth/sign-in-options",
        UriKind.Relative
    );
    private static readonly Uri ReadRoute = new("/api/v1/guide/radarr/qualities", UriKind.Relative);
    private static readonly Uri CreateJobRoute = new("/api/v1/sync/jobs", UriKind.Relative);

    private readonly FakeTimeProvider _time = new(new DateTimeOffset(2026, 1, 1, 0, 0, 0, default));
    private readonly ServerDatabase _database = ServerDatabase.InMemory();
    private readonly List<InProcessServer> _restarts = [];
    private readonly RecordingLogger _log = new();

    protected override void RegisterStubsAndMocks(ContainerBuilder builder)
    {
        builder.RegisterInstance(_log).As<ILogger>();
        builder.RegisterInstance(_time).As<TimeProvider>();
        builder.RegisterInstance(_database).ExternallyOwned();
    }

    [Before(Test)]
    public void UseLocalUser()
    {
        Env.Set("RECYCLARR_AUTH_USERNAME", Username);
        Env.Set("RECYCLARR_AUTH_PASSWORD", Password);
    }

    [After(Test)]
    public async Task DisposeOwned()
    {
        foreach (var server in _restarts)
        {
            await server.DisposeAsync();
        }

        _database.Dispose();
    }

    [Test]
    public async Task Signing_in_gives_a_cookie_that_authenticates_api_requests()
    {
        using var client = Anonymous(CreateClient());

        var cookie = await SignIn(client);
        var read = await WithCookie(client, cookie).GetAsync(ReadRoute);
        var session = await client.GetFromJsonAsync<SessionBody>(SignInRoute);

        read.StatusCode.Should().Be(HttpStatusCode.OK);
        session?.Username.Should().Be(Username);
    }

    [Test]
    public async Task Session_cookie_is_http_only_and_same_site_lax()
    {
        using var client = Anonymous(CreateClient());

        var response = await client.PostAsJsonAsync(SignInRoute, new { Username, Password });

        response
            .Headers.GetValues("Set-Cookie")
            .Should()
            .ContainSingle()
            .Which.Should()
            .StartWith(SessionCookie + "=")
            .And.Contain("httponly")
            .And.Contain("samesite=lax")
            .And.NotContain("expires");
    }

    [Test]
    [Arguments("alice", "wrong password!", DisplayName = "Wrong password is rejected")]
    [Arguments("someone", Password, DisplayName = "Wrong username is rejected")]
    public async Task Wrong_credentials_are_rejected_with_one_message(string user, string password)
    {
        using var client = Anonymous(CreateClient());

        var response = await client.PostAsJsonAsync(
            SignInRoute,
            new { Username = user, Password = password }
        );

        response.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        (await ProblemCode(response)).Should().Be("wrongCredentials");
        response.Headers.Contains("Set-Cookie").Should().BeFalse();
    }

    [Test]
    public async Task Without_a_local_user_no_browser_can_sign_in()
    {
        Env.Set("RECYCLARR_AUTH_USERNAME", null);
        Env.Set("RECYCLARR_AUTH_PASSWORD", null);
        using var client = Anonymous(CreateClient());

        var options = await client.GetFromJsonAsync<OptionsBody>(OptionsRoute);
        var signIn = await client.PostAsJsonAsync(SignInRoute, new { Username, Password });

        options?.Methods.Should().BeEmpty();
        signIn.StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await ProblemCode(signIn)).Should().Be("signInNotConfigured");
    }

    [Test]
    public async Task Sign_in_options_list_the_local_user_without_authentication()
    {
        using var client = Anonymous(CreateClient());

        var options = await client.GetFromJsonAsync<OptionsBody>(OptionsRoute);

        options?.Methods.Should().Equal("local");
    }

    [Test]
    public async Task Ephemeral_server_offers_no_sign_in()
    {
        ConfigureServer(b => b.Register(_ => ServerMode.Ephemeral));
        using var client = Anonymous(CreateClient());

        var options = await client.GetFromJsonAsync<OptionsBody>(OptionsRoute);

        options?.Methods.Should().BeEmpty();
    }

    [Test]
    public async Task Signing_out_ends_the_session()
    {
        using var client = Anonymous(CreateClient());
        var cookie = await SignIn(client);
        WithCookie(client, cookie);

        using var request = new HttpRequestMessage(HttpMethod.Delete, SignInRoute);
        request.Headers.Add(WebUiHeader, "true");
        var signOut = await client.SendAsync(request);
        var afterwards = await client.GetAsync(ReadRoute);

        signOut.StatusCode.Should().Be(HttpStatusCode.NoContent);
        signOut
            .Headers.GetValues("Set-Cookie")
            .Should()
            .ContainSingle()
            .Which.Should()
            .StartWith($"{SessionCookie}=;")
            .And.Contain("max-age=0");
        afterwards.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task Session_used_within_its_lifetime_stays_valid()
    {
        using var client = Anonymous(CreateClient());
        WithCookie(client, await SignIn(client));

        _time.Advance(TimeSpan.FromDays(29));
        var dayTwentyNine = await client.GetAsync(ReadRoute);
        _time.Advance(TimeSpan.FromDays(29));
        var dayFiftyEight = await client.GetAsync(ReadRoute);

        dayTwentyNine.StatusCode.Should().Be(HttpStatusCode.OK);
        dayFiftyEight.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Test]
    public async Task Session_unused_for_its_lifetime_ends()
    {
        using var client = Anonymous(CreateClient());
        WithCookie(client, await SignIn(client));

        _time.Advance(TimeSpan.FromDays(30));
        var response = await client.GetAsync(ReadRoute);

        response.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task Shorter_lifetime_after_a_restart_applies_to_existing_sessions()
    {
        using var first = Anonymous(CreateClient());
        var cookie = await SignIn(first);
        _time.Advance(TimeSpan.FromDays(2));

        using var restarted = WithCookie(
            Anonymous(Restart(env => env.Set("RECYCLARR_AUTH_SESSION_DAYS", "1"))),
            cookie
        );
        var response = await restarted.GetAsync(ReadRoute);

        response.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task Restart_with_the_same_local_user_keeps_sessions()
    {
        using var first = Anonymous(CreateClient());
        var cookie = await SignIn(first);

        using var restarted = WithCookie(Anonymous(Restart(_ => { })), cookie);
        var response = await restarted.GetAsync(ReadRoute);

        response.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    // Each sign-in mode owns its sessions, so turning another mode on leaves local ones alone.
    [Test]
    public async Task Restart_that_turns_on_oidc_keeps_local_sessions()
    {
        using var first = Anonymous(CreateClient());
        var cookie = await SignIn(first);

        using var restarted = WithCookie(
            Anonymous(
                Restart(env =>
                {
                    env.Set("RECYCLARR_AUTH_OIDC_ISSUER", "https://id.example.com");
                    env.Set("RECYCLARR_AUTH_OIDC_CLIENT_ID", "recyclarr");
                    env.Set("RECYCLARR_AUTH_OIDC_CLIENT_SECRET", "oidc-client-secret");
                    env.Set(
                        "RECYCLARR_AUTH_OIDC_REDIRECT_URL",
                        "https://recyclarr.example.com/api/v1/auth/oidc/callback"
                    );
                })
            ),
            cookie
        );
        var response = await restarted.GetAsync(ReadRoute);

        response.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Test]
    [Arguments("RECYCLARR_AUTH_PASSWORD", "another long password", DisplayName = "New password")]
    [Arguments("RECYCLARR_AUTH_USERNAME", "someone", DisplayName = "New username")]
    public async Task Restart_with_a_different_local_user_ends_sessions(
        string variable,
        string value
    )
    {
        using var first = Anonymous(CreateClient());
        var cookie = await SignIn(first);

        using var restarted = WithCookie(
            Anonymous(Restart(env => env.Set(variable, value))),
            cookie
        );
        var response = await restarted.GetAsync(ReadRoute);

        response.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task Too_many_failures_block_sign_in_until_the_window_passes()
    {
        using var client = Anonymous(CreateClient());
        for (var i = 0; i < 10; i++)
        {
            await client.PostAsJsonAsync(
                SignInRoute,
                new { Username, Password = "wrong password" }
            );
        }

        var blocked = await client.PostAsJsonAsync(SignInRoute, new { Username, Password });
        _time.Advance(TimeSpan.FromMinutes(1));
        var afterWindow = await client.PostAsJsonAsync(SignInRoute, new { Username, Password });

        blocked.StatusCode.Should().Be(HttpStatusCode.TooManyRequests);
        (await ProblemCode(blocked)).Should().Be("tooManySignIns");
        blocked.Headers.RetryAfter?.Delta.Should().Be(TimeSpan.FromSeconds(60));
        afterWindow.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Test]
    [Arguments(65, 1, DisplayName = "Username over the limit")]
    [Arguments(1, 129, DisplayName = "Password over the limit")]
    public async Task Sign_in_fields_longer_than_the_limits_are_rejected(
        int usernameLength,
        int passwordLength
    )
    {
        using var client = Anonymous(CreateClient());

        var response = await client.PostAsJsonAsync(
            SignInRoute,
            new
            {
                Username = new string('u', usernameLength),
                Password = new string('p', passwordLength),
            }
        );

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [Test]
    public async Task Concurrent_failures_check_no_more_passwords_than_the_limit()
    {
        using var client = Anonymous(CreateClient());

        var responses = await Task.WhenAll(WrongSignIns(client, 40));

        responses
            .Count(x => x.StatusCode == HttpStatusCode.Unauthorized)
            .Should()
            .BeLessThanOrEqualTo(FailedSignInLimit.MaxFailures);
        responses
            .Should()
            .OnlyContain(x =>
                x.StatusCode == HttpStatusCode.Unauthorized
                || x.StatusCode == HttpStatusCode.TooManyRequests
            );
    }

    [Test]
    public async Task Failed_sign_in_log_keeps_the_attempted_username_on_one_line()
    {
        using var client = Anonymous(CreateClient());

        await client.PostAsJsonAsync(
            SignInRoute,
            new { Username = "x\r\n[2026-01-01 00:00:00 ERR] forged entry", Password }
        );

        _log.Events.Should()
            .ContainSingle(x => x.Level == LogEventLevel.Warning)
            .Which.RenderMessage(CultureInfo.InvariantCulture)
            .Should()
            .NotContainAny("\n", "\r");
    }

    [Test]
    public async Task Concurrent_requests_with_an_expired_session_are_all_rejected()
    {
        using var client = Anonymous(CreateClient());
        WithCookie(client, await SignIn(client));
        _time.Advance(TimeSpan.FromDays(30));

        var responses = await Task.WhenAll(Reads(client, 20));

        responses.Should().OnlyContain(x => x.StatusCode == HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task Requests_racing_a_sign_out_get_a_clean_answer()
    {
        using var client = Anonymous(CreateClient());
        WithCookie(client, await SignIn(client));
        _time.Advance(TimeSpan.FromMinutes(5));

        using var signOut = new HttpRequestMessage(HttpMethod.Delete, SignInRoute);
        signOut.Headers.Add(WebUiHeader, "true");
        var responses = await Task.WhenAll([.. Reads(client, 20), client.SendAsync(signOut)]);

        responses
            .Should()
            .OnlyContain(x =>
                x.StatusCode == HttpStatusCode.OK
                || x.StatusCode == HttpStatusCode.NoContent
                || x.StatusCode == HttpStatusCode.Unauthorized
            );
    }

    [Test]
    [Arguments(
        true,
        null,
        HttpStatusCode.Accepted,
        DisplayName = "The web UI over plain HTTP is accepted"
    )]
    [Arguments(
        true,
        "same-origin",
        HttpStatusCode.Accepted,
        DisplayName = "The web UI over HTTPS is accepted"
    )]
    [Arguments(
        false,
        "same-origin",
        HttpStatusCode.Forbidden,
        DisplayName = "A same-origin request without the web UI header is refused"
    )]
    [Arguments(
        false,
        "cross-site",
        HttpStatusCode.Forbidden,
        DisplayName = "Another site is refused"
    )]
    [Arguments(
        false,
        null,
        HttpStatusCode.Forbidden,
        DisplayName = "An unmarked request is refused"
    )]
    public async Task Session_requests_that_change_state_must_come_from_the_web_ui(
        bool fromWebUi,
        string? fetchSite,
        HttpStatusCode expected
    )
    {
        AddInstance();
        using var client = Anonymous(CreateClient());
        WithCookie(client, await SignIn(client));

        using var request = new HttpRequestMessage(HttpMethod.Post, CreateJobRoute)
        {
            Content = JsonContent.Create(new { Preview = true }),
        };
        if (fromWebUi)
        {
            request.Headers.Add(WebUiHeader, "true");
        }
        if (fetchSite is not null)
        {
            request.Headers.Add("Sec-Fetch-Site", fetchSite);
        }

        var response = await client.SendAsync(request);

        response.StatusCode.Should().Be(expected);
    }

    [Test]
    public async Task Api_key_requests_ignore_the_cross_site_header()
    {
        AddInstance();
        using var client = CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Post, CreateJobRoute)
        {
            Content = JsonContent.Create(new { Preview = true }),
        };
        request.Headers.Add("Sec-Fetch-Site", "cross-site");

        var response = await client.SendAsync(request);

        response.StatusCode.Should().Be(HttpStatusCode.Accepted);
    }

    [Test]
    [Arguments("Sec-Fetch-Site", "cross-site", DisplayName = "Another site over HTTPS")]
    [Arguments("Origin", "http://other.example", DisplayName = "Another site over plain HTTP")]
    public async Task Sign_in_from_another_site_is_refused(string header, string value)
    {
        using var client = Anonymous(CreateClient());
        using var request = new HttpRequestMessage(HttpMethod.Post, SignInRoute)
        {
            Content = JsonContent.Create(new { Username, Password }),
        };
        request.Headers.Add(header, value);

        var response = await client.SendAsync(request);

        response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await ProblemCode(response)).Should().Be("crossSiteRequest");
    }

    [Test]
    public async Task Sign_in_from_the_web_ui_over_plain_http_is_accepted()
    {
        using var client = Anonymous(CreateClient());
        using var request = new HttpRequestMessage(HttpMethod.Post, SignInRoute)
        {
            Content = JsonContent.Create(new { Username, Password }),
        };
        request.Headers.Add("Origin", "http://recyclarr.lan");
        request.Headers.Add(WebUiHeader, "true");

        var response = await client.SendAsync(request);

        response.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Test]
    public async Task Api_key_caller_has_no_session()
    {
        using var client = CreateClient();

        var response = await client.GetAsync(SignInRoute);

        response.StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await ProblemCode(response)).Should().Be("noBrowserSession");
    }

    private static async Task<string?> ProblemCode(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<ApiProblemDetails>())?.Problems.Single().Code;

    private void AddInstance()
    {
        Fs.AddFile(
            Paths.ConfigDirectory.File("recyclarr.yml"),
            new MockFileData(
                """
                radarr:
                  movies:
                    base_url: http://localhost:7878
                    api_key: asdf
                """
            )
        );
    }

    // A second server process against the same database, with the first one's environment plus
    // the given changes.
    private HttpClient Restart(Action<TestEnvironment> change)
    {
        var server = new InProcessServer();
        _restarts.Add(server);
        server.Env.Set("RECYCLARR_AUTH_USERNAME", Username);
        server.Env.Set("RECYCLARR_AUTH_PASSWORD", Password);
        change(server.Env);
        server.Configure(b =>
        {
            b.RegisterInstance(_time).As<TimeProvider>();
            b.RegisterInstance(_database).ExternallyOwned();
        });
        return server.CreateClient();
    }

    private static List<Task<HttpResponseMessage>> WrongSignIns(HttpClient client, int count)
    {
        var attempts = new List<Task<HttpResponseMessage>>();
        for (var i = 0; i < count; i++)
        {
            attempts.Add(
                client.PostAsJsonAsync(SignInRoute, new { Username, Password = "wrong password" })
            );
        }

        return attempts;
    }

    private static List<Task<HttpResponseMessage>> Reads(HttpClient client, int count)
    {
        var reads = new List<Task<HttpResponseMessage>>();
        for (var i = 0; i < count; i++)
        {
            reads.Add(client.GetAsync(ReadRoute));
        }

        return reads;
    }

    private static HttpClient Anonymous(HttpClient client)
    {
        client.DefaultRequestHeaders.Authorization = null;
        return client;
    }

    private static HttpClient WithCookie(HttpClient client, string cookie)
    {
        client.DefaultRequestHeaders.Remove("Cookie");
        client.DefaultRequestHeaders.Add("Cookie", cookie);
        return client;
    }

    private static async Task<string> SignIn(HttpClient client)
    {
        var response = await client.PostAsJsonAsync(SignInRoute, new { Username, Password });
        response.StatusCode.Should().Be(HttpStatusCode.OK);
        var setCookie = response.Headers.GetValues("Set-Cookie").Single();
        var cookie = setCookie.Split(';')[0];
        WithCookie(client, cookie);
        return cookie;
    }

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

    private sealed record SessionBody(string Username);

    private sealed record OptionsBody(IReadOnlyList<string> Methods);
}

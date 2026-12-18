using System.Diagnostics.CodeAnalysis;
using System.Globalization;
using System.IO.Abstractions;
using System.Net;
using System.Net.Http.Headers;
using Autofac;
using Recyclarr.Server.Api;
using Recyclarr.Server.Hosting;
using Recyclarr.Server.Persistence;
using Recyclarr.Server.TestLibrary;
using Recyclarr.TestLibrary;
using Serilog.Events;

namespace Recyclarr.Server.Tests.Http;

/// <summary>
/// With <c>RECYCLARR_AUTH_DISABLED=true</c>, a persistent server needs no sign-in and no API key;
/// browsers on other sites still cannot change data (ADR-040).
/// </summary>
[SuppressMessage(
    "Design",
    "CA1001:Types that own disposable fields should be disposable",
    Justification = "The [After(Test)] hook disposes the shared database and extra servers"
)]
internal sealed class NoAuthModeHttpTest : ServerHttpFixture
{
    private const string Username = "alice";
    private const string Password = "correct horse battery";

    private static readonly Uri SessionRoute = new("/api/v1/auth/session", UriKind.Relative);
    private static readonly Uri OptionsRoute = new(
        "/api/v1/auth/sign-in-options",
        UriKind.Relative
    );
    private static readonly Uri ReadRoute = new("/api/v1/guide/radarr/qualities", UriKind.Relative);
    private static readonly Uri CreateJobRoute = new("/api/v1/sync/jobs", UriKind.Relative);

    private readonly ServerDatabase _database = ServerDatabase.InMemory();
    private readonly List<InProcessServer> _restarts = [];
    private readonly RecordingLogger _log = new();

    protected override void RegisterStubsAndMocks(ContainerBuilder builder)
    {
        builder.RegisterInstance(_log).As<ILogger>();
        builder.RegisterInstance(_database).ExternallyOwned();
    }

    [Before(Test)]
    public void UseNoAuthWithoutKey()
    {
        Env.Set("RECYCLARR_AUTH_DISABLED", "true");
        Env.Set("RECYCLARR_API_KEY", null);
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
    public async Task Requests_without_credentials_are_accepted()
    {
        AddInstance();
        using var client = Anonymous(CreateClient());

        var read = await client.GetAsync(ReadRoute);
        var create = await client.PostAsJsonAsync(CreateJobRoute, new { Preview = true });

        read.StatusCode.Should().Be(HttpStatusCode.OK);
        create.StatusCode.Should().Be(HttpStatusCode.Accepted);
    }

    [Test]
    public async Task Wrong_api_key_is_ignored()
    {
        using var client = CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue(
            "Bearer",
            "a-wrong-key-that-is-long-enough-to-be-valid"
        );

        var response = await client.GetAsync(ReadRoute);

        response.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Test]
    [Arguments("TRUE", DisplayName = "Upper case value turns it on")]
    [Arguments("True", DisplayName = "Mixed case value turns it on")]
    public async Task Value_is_case_insensitive(string value)
    {
        Env.Set("RECYCLARR_AUTH_DISABLED", value);
        using var client = Anonymous(CreateClient());

        var response = await client.GetAsync(ReadRoute);

        response.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Test]
    public async Task Sign_in_options_name_no_auth()
    {
        using var client = Anonymous(CreateClient());

        var options = await client.GetFromJsonAsync<OptionsBody>(OptionsRoute);

        options?.Methods.Should().Equal("none");
    }

    [Test]
    public async Task Caller_has_no_browser_session()
    {
        using var client = Anonymous(CreateClient());

        var response = await client.GetAsync(SessionRoute);

        response.StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await ProblemCode(response)).Should().Be("noBrowserSession");
    }

    [Test]
    [Arguments(
        false,
        "Sec-Fetch-Site",
        "cross-site",
        HttpStatusCode.Forbidden,
        DisplayName = "Another site over HTTPS is refused"
    )]
    [Arguments(
        false,
        "Sec-Fetch-Site",
        "same-site",
        HttpStatusCode.Forbidden,
        DisplayName = "A sibling subdomain over HTTPS is refused"
    )]
    [Arguments(
        false,
        "Origin",
        "http://other.example",
        HttpStatusCode.Forbidden,
        DisplayName = "Another site over plain HTTP is refused"
    )]
    [Arguments(
        true,
        "Sec-Fetch-Site",
        "same-origin",
        HttpStatusCode.Accepted,
        DisplayName = "The web UI over HTTPS is accepted"
    )]
    [Arguments(
        true,
        "Origin",
        "http://recyclarr.lan",
        HttpStatusCode.Accepted,
        DisplayName = "The web UI over plain HTTP is accepted"
    )]
    [Arguments(
        false,
        null,
        null,
        HttpStatusCode.Accepted,
        DisplayName = "A client that is not a browser is accepted"
    )]
    public async Task Browser_requests_that_change_state_must_come_from_the_web_ui(
        bool fromWebUi,
        string? browserHeader,
        string? browserHeaderValue,
        HttpStatusCode expected
    )
    {
        AddInstance();
        using var client = Anonymous(CreateClient());
        using var request = new HttpRequestMessage(HttpMethod.Post, CreateJobRoute)
        {
            Content = JsonContent.Create(new { Preview = true }),
        };
        if (fromWebUi)
        {
            request.Headers.Add(WebUiHeader, "true");
        }
        if (browserHeader is not null)
        {
            request.Headers.Add(browserHeader, browserHeaderValue);
        }

        var response = await client.SendAsync(request);

        response.StatusCode.Should().Be(expected);
        if (expected == HttpStatusCode.Forbidden)
        {
            (await ProblemCode(response)).Should().Be("crossSiteRequest");
        }
    }

    [Test]
    public async Task Cross_site_reads_are_accepted()
    {
        using var client = Anonymous(CreateClient());
        using var request = new HttpRequestMessage(HttpMethod.Get, ReadRoute);
        request.Headers.Add("Sec-Fetch-Site", "cross-site");

        var response = await client.SendAsync(request);

        response.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Test]
    public async Task Startup_warns_that_the_server_is_open()
    {
        using var client = Anonymous(CreateClient());
        await client.GetAsync(ReadRoute);

        _log.Events.Should()
            .ContainSingle(evt =>
                evt.Level == LogEventLevel.Warning
                && evt.RenderMessage(CultureInfo.InvariantCulture)
                    .Contains("RECYCLARR_AUTH_DISABLED", StringComparison.Ordinal)
            );
    }

    [Test]
    public async Task Ephemeral_server_ignores_no_auth()
    {
        Env.Set("RECYCLARR_API_KEY", ApiKey);
        ConfigureServer(b => b.Register(_ => ServerMode.Ephemeral));
        using var client = Anonymous(CreateClient());

        var response = await client.GetAsync(ReadRoute);

        response.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task Sessions_from_before_no_auth_end()
    {
        using var local = Anonymous(
            Restart(env =>
            {
                env.Set("RECYCLARR_AUTH_DISABLED", null);
                env.Set("RECYCLARR_API_KEY", ApiKey);
                env.Set("RECYCLARR_AUTH_USERNAME", Username);
                env.Set("RECYCLARR_AUTH_PASSWORD", Password);
            })
        );
        var signIn = await local.PostAsJsonAsync(SessionRoute, new { Username, Password });
        var cookie = signIn.Headers.GetValues("Set-Cookie").Single().Split(';')[0];

        // This test's own server starts in no-auth mode against the same database.
        using var noAuth = Anonymous(CreateClient());
        await noAuth.GetAsync(ReadRoute);

        using var localAgain = Anonymous(
            Restart(env =>
            {
                env.Set("RECYCLARR_AUTH_DISABLED", null);
                env.Set("RECYCLARR_API_KEY", ApiKey);
                env.Set("RECYCLARR_AUTH_USERNAME", Username);
                env.Set("RECYCLARR_AUTH_PASSWORD", Password);
            })
        );
        localAgain.DefaultRequestHeaders.Add("Cookie", cookie);
        var response = await localAgain.GetAsync(ReadRoute);

        signIn.StatusCode.Should().Be(HttpStatusCode.OK);
        response.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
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

    // Another server process against the same database, with its own environment.
    private HttpClient Restart(Action<TestEnvironment> configure)
    {
        var server = new InProcessServer();
        _restarts.Add(server);
        configure(server.Env);
        server.Configure(b => b.RegisterInstance(_database).ExternallyOwned());
        return server.CreateClient();
    }

    private static HttpClient Anonymous(HttpClient client)
    {
        client.DefaultRequestHeaders.Authorization = null;
        return client;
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

    private sealed record OptionsBody(IReadOnlyList<string> Methods);
}

using System.Globalization;
using System.IO.Abstractions;
using Autofac;
using Recyclarr.Server.TestLibrary;
using Serilog.Events;

namespace Recyclarr.Server.Tests.Http;

/// <summary>
/// OIDC sign-in settings come from the <c>RECYCLARR_AUTH_OIDC_</c> variables. Setting any of them
/// turns OIDC on; a half-configured or contradictory set stops startup (ADR-040).
/// </summary>
internal sealed class OidcSignInSettingsTest : ServerHttpFixture
{
    private const string ClientSecret = "oidc-client-secret-value";

    private static readonly Uri OptionsRoute = new(
        "/api/v1/auth/sign-in-options",
        UriKind.Relative
    );

    private static readonly Uri DiagnosticsRoute = new("/api/v1/diagnostics", UriKind.Relative);

    private readonly RecordingLogger _log = new();

    protected override void RegisterStubsAndMocks(ContainerBuilder builder)
    {
        builder.RegisterInstance(_log).As<ILogger>();
    }

    [Before(Test)]
    public void UseOidc()
    {
        Env.Set("RECYCLARR_AUTH_OIDC_ISSUER", "https://id.example.com");
        Env.Set("RECYCLARR_AUTH_OIDC_CLIENT_ID", "recyclarr");
        Env.Set("RECYCLARR_AUTH_OIDC_CLIENT_SECRET", ClientSecret);
        Env.Set(
            "RECYCLARR_AUTH_OIDC_REDIRECT_URL",
            "https://recyclarr.example.com/auth/oidc/callback"
        );
        Env.Set("RECYCLARR_AUTH_OIDC_ALLOWED_SUBJECT", "user-1");
    }

    [Test]
    public async Task Redirect_address_on_the_callback_path_lists_no_diagnostic()
    {
        using var client = CreateClient();

        var diagnostics = await client.GetFromJsonAsync<DiagnosticsBody>(DiagnosticsRoute);

        diagnostics?.Diagnostics.Should().BeEmpty();
        _log.Events.Should().NotContain(e => e.Level == LogEventLevel.Warning);
    }

    [Test]
    public async Task Redirect_address_on_the_deprecated_callback_path_starts_with_a_warning()
    {
        Env.Set(
            "RECYCLARR_AUTH_OIDC_REDIRECT_URL",
            "https://recyclarr.example.com/api/v1/auth/oidc/callback"
        );
        using var client = CreateClient();

        var diagnostics = await client.GetFromJsonAsync<DiagnosticsBody>(DiagnosticsRoute);

        var diagnostic = diagnostics?.Diagnostics.Should().ContainSingle().Which;
        diagnostic?.Code.Should().Be("environmentVariableDeprecated");
        diagnostic?.Message.Should().Contain("RECYCLARR_AUTH_OIDC_REDIRECT_URL");
        diagnostic?.Message.Should().Contain("/auth/oidc/callback");
        _log.Events.Should()
            .ContainSingle(e => e.Level == LogEventLevel.Warning)
            .Which.RenderMessage(CultureInfo.InvariantCulture)
            .Should()
            .Contain("[DEPRECATED]")
            .And.Contain("RECYCLARR_AUTH_OIDC_REDIRECT_URL");
    }

    [Test]
    [Arguments(
        "RECYCLARR_AUTH_OIDC_CLIENT_SECRET",
        null,
        "also set RECYCLARR_AUTH_OIDC_CLIENT_SECRET",
        DisplayName = "Missing client secret"
    )]
    [Arguments(
        "RECYCLARR_AUTH_OIDC_ISSUER",
        "id.example.com",
        "RECYCLARR_AUTH_OIDC_ISSUER must be an absolute http or https address",
        DisplayName = "Issuer that is not an address"
    )]
    [Arguments(
        "RECYCLARR_AUTH_OIDC_ISSUER",
        "ftp://id.example.com",
        "RECYCLARR_AUTH_OIDC_ISSUER must be an absolute http or https address",
        DisplayName = "Issuer that is not http or https"
    )]
    [Arguments(
        "RECYCLARR_AUTH_OIDC_REDIRECT_URL",
        "/auth/oidc/callback",
        "RECYCLARR_AUTH_OIDC_REDIRECT_URL must be an absolute http or https address",
        DisplayName = "Relative redirect address"
    )]
    [Arguments(
        "RECYCLARR_AUTH_OIDC_REDIRECT_URL",
        "https://recyclarr.example.com/callback",
        "ending in /auth/oidc/callback",
        DisplayName = "Redirect address with the wrong path"
    )]
    [Arguments(
        "RECYCLARR_AUTH_OIDC_ALLOWED_EMAIL",
        "alice@example.com",
        "RECYCLARR_AUTH_OIDC_ALLOWED_SUBJECT and RECYCLARR_AUTH_OIDC_ALLOWED_EMAIL are both set",
        DisplayName = "Allowed subject and email together"
    )]
    [Arguments(
        "RECYCLARR_AUTH_OIDC_AUTO_REDIRECT",
        "yes",
        "RECYCLARR_AUTH_OIDC_AUTO_REDIRECT must be true or false",
        DisplayName = "Automatic redirect that is not a boolean"
    )]
    [Arguments(
        "RECYCLARR_AUTH_DISABLED",
        "true",
        "cannot be combined with the RECYCLARR_AUTH_OIDC_ variables",
        DisplayName = "No-auth mode as well"
    )]
    public void Invalid_oidc_setting_stops_startup(
        string variable,
        string? value,
        string expectedMessage
    )
    {
        Env.Set(variable, value);

        StartupFailure().Should().Contain(expectedMessage);
    }

    [Test]
    public void Unreadable_client_secret_file_stops_startup()
    {
        Env.Set("RECYCLARR_AUTH_OIDC_CLIENT_SECRET", null);
        Env.Set(
            "RECYCLARR_AUTH_OIDC_CLIENT_SECRET_FILE",
            Fs.CurrentDirectory().File("missing-secret").FullName
        );

        StartupFailure().Should().Contain("Cannot read the OIDC client secret file");
    }

    [Test]
    public void Allowed_user_alone_needs_the_rest_of_the_oidc_settings()
    {
        Env.Set("RECYCLARR_AUTH_OIDC_ISSUER", null);
        Env.Set("RECYCLARR_AUTH_OIDC_CLIENT_ID", null);
        Env.Set("RECYCLARR_AUTH_OIDC_CLIENT_SECRET", null);
        Env.Set("RECYCLARR_AUTH_OIDC_REDIRECT_URL", null);

        StartupFailure()
            .Should()
            .Contain(
                "also set RECYCLARR_AUTH_OIDC_ISSUER, RECYCLARR_AUTH_OIDC_CLIENT_ID, "
                    + "RECYCLARR_AUTH_OIDC_CLIENT_SECRET, RECYCLARR_AUTH_OIDC_REDIRECT_URL"
            );
    }

    [Test]
    public void Automatic_redirect_with_a_local_user_stops_startup()
    {
        Env.Set("RECYCLARR_AUTH_OIDC_AUTO_REDIRECT", "true");
        Env.Set("RECYCLARR_AUTH_USERNAME", "alice");
        Env.Set("RECYCLARR_AUTH_PASSWORD", "long enough password");

        StartupFailure()
            .Should()
            .Contain("RECYCLARR_AUTH_OIDC_AUTO_REDIRECT skips the sign-in page")
            .And.Contain("RECYCLARR_AUTH_USERNAME");
    }

    [Test]
    public async Task Oidc_alone_is_the_only_sign_in_option()
    {
        using var client = Anonymous(CreateClient());

        var options = await client.GetFromJsonAsync<OptionsBody>(OptionsRoute);

        options.Should().NotBeNull();
        options.Methods.Should().Equal("oidc");
        options.AutoRedirect.Should().BeFalse();
    }

    [Test]
    public async Task Oidc_with_a_local_user_offers_both()
    {
        Env.Set("RECYCLARR_AUTH_USERNAME", "alice");
        Env.Set("RECYCLARR_AUTH_PASSWORD", "long enough password");
        using var client = Anonymous(CreateClient());

        var options = await client.GetFromJsonAsync<OptionsBody>(OptionsRoute);

        options.Should().NotBeNull();
        options.Methods.Should().Equal("local", "oidc");
        options.AutoRedirect.Should().BeFalse();
    }

    [Test]
    public async Task Automatic_redirect_is_offered_when_oidc_is_the_only_option()
    {
        Env.Set("RECYCLARR_AUTH_OIDC_AUTO_REDIRECT", "true");
        using var client = Anonymous(CreateClient());

        var options = await client.GetFromJsonAsync<OptionsBody>(OptionsRoute);

        options.Should().NotBeNull();
        options.Methods.Should().Equal("oidc");
        options.AutoRedirect.Should().BeTrue();
    }

    [Test]
    public async Task Client_id_and_secret_can_come_from_files()
    {
        var idFile = Fs.CurrentDirectory().File("client-id");
        var secretFile = Fs.CurrentDirectory().File("client-secret");
        Fs.AddFile(idFile, new MockFileData("recyclarr\n"));
        Fs.AddFile(secretFile, new MockFileData(ClientSecret));
        Env.Set("RECYCLARR_AUTH_OIDC_CLIENT_ID", null);
        Env.Set("RECYCLARR_AUTH_OIDC_CLIENT_SECRET", null);
        Env.Set("RECYCLARR_AUTH_OIDC_CLIENT_ID_FILE", idFile.FullName);
        Env.Set("RECYCLARR_AUTH_OIDC_CLIENT_SECRET_FILE", secretFile.FullName);
        using var client = Anonymous(CreateClient());

        var options = await client.GetFromJsonAsync<OptionsBody>(OptionsRoute);

        options?.Methods.Should().Equal("oidc");
    }

    [Test]
    public void Client_secret_stays_out_of_startup_failure_messages()
    {
        Env.Set("RECYCLARR_AUTH_OIDC_ISSUER", "not an address");

        StartupFailure().Should().NotBeEmpty();
        _log.Events.Should()
            .NotContain(evt =>
                evt.RenderMessage(CultureInfo.InvariantCulture)
                    .Contains(ClientSecret, StringComparison.Ordinal)
            );
    }

    private string StartupFailure()
    {
        var start = () => CreateClient();

        start.Should().Throw<Exception>();
        return _log
            .Events.Should()
            .ContainSingle(evt => evt.Level == LogEventLevel.Fatal)
            .Which.RenderMessage(CultureInfo.InvariantCulture);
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

    private sealed record OptionsBody(IReadOnlyList<string> Methods, bool AutoRedirect);

    private sealed record DiagnosticsBody(IReadOnlyList<DiagnosticBody> Diagnostics);

    private sealed record DiagnosticBody(string Code, string Message);
}

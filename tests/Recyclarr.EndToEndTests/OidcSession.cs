using System.IO.Abstractions;
using DotNet.Testcontainers.Builders;
using DotNet.Testcontainers.Containers;
using TUnit.Core.Interfaces;

namespace Recyclarr.EndToEndTests;

/// <summary>
/// An OIDC server and a published Recyclarr server for the single sign-on tests. The OIDC server
/// signs in without a login page; each issuer path signs in a fixed user, so a test picks the user
/// by the issuer it configures. The data directory lives as long as the session, so sessions
/// survive the restarts a test asks for.
/// </summary>
internal sealed class OidcSession : IAsyncInitializer, IAsyncDisposable
{
    public const string ServerApiKey = "e2e-server-api-key-0123456789abcdef";

    /// <summary>Signs in <c>user-1</c>, named robert, with a verified email.</summary>
    public const string AllowedIssuer = "allowed";

    /// <summary>Signs in <c>user-2</c>.</summary>
    public const string OtherIssuer = "other";

    /// <summary>
    /// Registered with the OIDC server, never opened: the tests carry the code to the Recyclarr
    /// server's real address themselves, because it listens on a port chosen at startup.
    /// </summary>
    public static readonly Uri RedirectUrl = new("http://recyclarr.test/api/v1/auth/oidc/callback");

    private const string ProviderConfig = """
        {
          "interactiveLogin": false,
          "tokenCallbacks": [
            {
              "issuerId": "allowed",
              "requestMappings": [
                {
                  "requestParam": "code",
                  "match": "*",
                  "claims": {
                    "sub": "user-1",
                    "preferred_username": "robert",
                    "email": "robert@example.com",
                    "email_verified": true
                  }
                }
              ]
            },
            {
              "issuerId": "other",
              "requestMappings": [
                {
                  "requestParam": "code",
                  "match": "*",
                  "claims": { "sub": "user-2", "preferred_username": "someone" }
                }
              ]
            }
          ]
        }
        """;

    private static readonly FileSystem FileSystem = new();

    private readonly IContainer _provider = new ContainerBuilder(
        "ghcr.io/navikt/mock-oauth2-server:7.0.2"
    )
        .WithPortBinding(8080, true)
        .WithEnvironment("JSON_CONFIG", ProviderConfig)
        .WithWaitStrategy(
            Wait.ForUnixContainer()
                .UntilHttpRequestIsSucceeded(r =>
                    r.ForPort(8080).ForPath("/allowed/.well-known/openid-configuration")
                )
        )
        .WithCleanUp(true)
        .Build();

    private readonly IDirectoryInfo _dataDir = FileSystem.DirectoryInfo.New(
        FileSystem.Path.Combine(
            FileSystem.Path.GetTempPath(),
            $"recyclarr-e2e-oidc-{Guid.NewGuid()}"
        )
    );

    private string? _serverBinary;
    private RecyclarrServerProcess? _server;

    public Uri Issuer(string issuerId) =>
        new($"http://localhost:{_provider.GetMappedPublicPort(8080)}/{issuerId}");

    public async Task InitializeAsync()
    {
        var limit = TimeSpan.FromMinutes(3);
        using var timeout = new CancellationTokenSource(limit);
        try
        {
            _dataDir.Create();
            var publish = ServerBuild.PublishAsync(timeout.Token);
            await Task.WhenAll(_provider.StartAsync(timeout.Token), publish);
            _serverBinary = await publish;
        }
        catch (OperationCanceledException e) when (timeout.IsCancellationRequested)
        {
            throw new TimeoutException($"E2E OIDC session startup exceeded {limit}", e);
        }
    }

    /// <summary>
    /// (Re)starts the Recyclarr server with OIDC sign-in through <paramref name="issuerId"/> plus
    /// the given variables, and returns its address.
    /// </summary>
    public async Task<Uri> StartServerAsync(
        string issuerId,
        IReadOnlyDictionary<string, string?> variables,
        CancellationToken ct
    )
    {
        await StopServerAsync();

        var environment = new Dictionary<string, string?>
        {
            ["RECYCLARR_CONFIG_DIR"] = _dataDir.FullName,
            ["RECYCLARR_DATA_DIR"] = _dataDir.FullName,
            ["RECYCLARR_APP_DATA"] = "",
            ["RECYCLARR_API_KEY"] = ServerApiKey,
            ["RECYCLARR_AUTH_OIDC_ISSUER"] = Issuer(issuerId).AbsoluteUri,
            ["RECYCLARR_AUTH_OIDC_CLIENT_ID"] = "recyclarr",
            ["RECYCLARR_AUTH_OIDC_CLIENT_SECRET"] = "e2e-client-secret",
            ["RECYCLARR_AUTH_OIDC_REDIRECT_URL"] = RedirectUrl.AbsoluteUri,
        };
        foreach (var (name, value) in variables)
        {
            environment[name] = value;
        }

        _server = await RecyclarrServerProcess.StartAsync(
            _serverBinary ?? throw new InvalidOperationException("The session has not started."),
            environment,
            ct
        );
        return _server.BaseAddress;
    }

    private async Task StopServerAsync()
    {
        if (_server is not null)
        {
            await _server.DisposeAsync();
            _server = null;
        }
    }

    public async ValueTask DisposeAsync()
    {
        await StopServerAsync();
        await _provider.DisposeAsync();
        if (_dataDir.Exists)
        {
            _dataDir.Delete(true);
        }
    }
}

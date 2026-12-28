using System.Diagnostics.CodeAnalysis;
using System.Net;
using System.Text;
using Autofac;
using Recyclarr.Cli.Console;
using Recyclarr.Cli.ErrorHandling;
using Recyclarr.Cli.Tests.Reusable;
using Spectre.Console;
using Spectre.Console.Testing;

namespace Recyclarr.Cli.Tests.Server;

// The answers are scripted, because a real server decides on its own when its data is ready.
[SuppressMessage(
    "Design",
    "CA1001:Types that own disposable fields should be disposable",
    Justification = "TUnit owns the test's lifetime; an [After(Test)] hook disposes the fields"
)]
internal sealed class ProviderDataWaitTest : CliIntegrationFixture
{
    private const string StatusPath = "/api/v1/provider-data";
    private const string QualitiesPath = "/api/v1/guide/radarr/qualities";

    private readonly TestConsole _console = new TestConsole().Width(200);
    private readonly ScriptedServer _server = new();

    protected override void RegisterStubsAndMocks(ContainerBuilder builder)
    {
        builder.RegisterInstance<Func<HttpClient>>(() =>
            new HttpClient(_server, disposeHandler: false)
        );
        builder.RegisterInstance(_console).As<IAnsiConsole>();
    }

    private async Task<int> RunCommand()
    {
        Env.Set("RECYCLARR_SERVER_URL", "http://localhost");
        var scope = Resolve<ILifetimeScope>();
        try
        {
            return await CliSetup.Run(scope, ["list", "qualities", "radarr"]);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            (await scope.Resolve<ExceptionHandler>().TryHandleAsync(e)).Should().BeTrue();
            return 1;
        }
    }

    [Test]
    public async Task Command_waits_until_the_server_has_loaded_its_data()
    {
        _server.Answer(StatusPath, HttpStatusCode.OK, """{ "status": "loading" }""");
        _server.Answer(StatusPath, HttpStatusCode.OK, """{ "status": "loading" }""");
        _server.Answer(StatusPath, HttpStatusCode.OK, """{ "status": "ready" }""");
        _server.Answer(QualitiesPath, HttpStatusCode.OK, """{ "items": [] }""");

        (await RunCommand()).Should().Be(0);

        _server.Requests.Should().Equal(StatusPath, StatusPath, StatusPath, QualitiesPath);
    }

    [Test]
    public async Task Command_continues_with_a_server_that_does_not_report_the_status()
    {
        _server.Answer(StatusPath, HttpStatusCode.NotFound, "");
        _server.Answer(QualitiesPath, HttpStatusCode.OK, """{ "items": [] }""");

        (await RunCommand()).Should().Be(0);
    }

    [Test]
    public async Task Command_fails_with_the_reason_when_the_data_is_unavailable()
    {
        const string reason = "Resource provider official has no saved data";
        _server.Answer(StatusPath, HttpStatusCode.OK, """{ "status": "unavailable" }""");
        _server.Answer(
            QualitiesPath,
            HttpStatusCode.ServiceUnavailable,
            $$"""
            {
              "status": 503,
              "title": "Provider data is unavailable",
              "problems": [
                { "code": "providerDataUnavailable", "detail": "{{reason}}", "links": [] }
              ]
            }
            """
        );

        (await RunCommand()).Should().Be(1);

        _console.Output.Should().Contain(reason);
    }

    [After(Test)]
    public void DisposeFields()
    {
        _server.Dispose();
        _console.Dispose();
    }

    private sealed class ScriptedServer : HttpMessageHandler
    {
        private readonly Queue<(string Path, HttpStatusCode Status, string Body)> _answers = new();

        public List<string> Requests { get; } = [];

        public void Answer(string path, HttpStatusCode status, string body) =>
            _answers.Enqueue((path, status, body));

        protected override Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request,
            CancellationToken cancellationToken
        )
        {
            var path = request.RequestUri!.AbsolutePath;
            Requests.Add(path);
            var answer = _answers.Dequeue();
            path.Should().Be(answer.Path);
            var type = answer.Status == HttpStatusCode.OK ? "json" : "problem+json";
            return Task.FromResult(
                new HttpResponseMessage(answer.Status)
                {
                    RequestMessage = request,
                    Content = new StringContent(answer.Body, Encoding.UTF8, $"application/{type}"),
                }
            );
        }
    }
}

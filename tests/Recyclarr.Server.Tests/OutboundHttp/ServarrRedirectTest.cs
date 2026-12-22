using System.Globalization;
using System.Net;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Recyclarr.Server.OutboundHttp;
using Recyclarr.Settings.Models;
using Serilog.Events;
using ILogger = Serilog.ILogger;

namespace Recyclarr.Server.Tests.OutboundHttp;

/// <summary>
/// Sends requests with the client Recyclarr uses for Sonarr and Radarr to a real local server,
/// because the redirect rules depend on how the .NET HTTP stack resends a request.
/// </summary>
internal sealed class ServarrRedirectTest
{
    private readonly RecordingLogger _log = new();

    [Test]
    [Arguments(HttpStatusCode.TemporaryRedirect)]
    [Arguments(HttpStatusCode.PermanentRedirect)]
    public async Task Missing_url_base_is_followed_with_the_request_intact(HttpStatusCode status)
    {
        await using var service = await StartService(status, x =>
            $"/sonarr{x.Path}{x.QueryString}"
        );

        using var response = await Post(service);

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        var received = await response.Content.ReadAsStringAsync();
        received.Should().Be("POST /sonarr/api/v3/customformat?a=1 key=secret-key body={\"id\":1}");
        Warnings()
            .Should()
            .ContainSingle()
            .Which.Should()
            .Contain("\"/sonarr\"")
            .And.Contain("base_url")
            .And.NotContain("127.0.0.1");
    }

    [Test]
    [Arguments(HttpStatusCode.Moved)]
    [Arguments(HttpStatusCode.Found)]
    [Arguments(HttpStatusCode.SeeOther)]
    public async Task Redirect_that_can_change_the_request_type_is_refused(HttpStatusCode status)
    {
        await using var service = await StartService(status, x => $"/sonarr{x.Path}");

        using var response = await Post(service);

        response.StatusCode.Should().Be(status);
        Warnings().Should().ContainSingle().Which.Should().Contain("not followed");
    }

    [Test]
    public async Task Redirect_to_another_host_is_refused()
    {
        // Same server, different host name: following it would succeed and send the API key there
        await using var service = await StartService(HttpStatusCode.TemporaryRedirect, x =>
            $"http://localhost:{x.Host.Port}/sonarr{x.Path}"
        );

        using var response = await Post(service);

        response.StatusCode.Should().Be(HttpStatusCode.TemporaryRedirect);
        Warnings().Should().ContainSingle().Which.Should().Contain("not followed");
    }

    [Test]
    public async Task Redirect_that_keeps_a_wrong_base_url_path_is_refused()
    {
        await using var service = await StartService(HttpStatusCode.TemporaryRedirect, x =>
            $"/sonarr{x.Path}"
        );

        using var response = await Post(service, "/wrong");

        response.StatusCode.Should().Be(HttpStatusCode.TemporaryRedirect);
        Warnings().Should().ContainSingle().Which.Should().Contain("not followed");
    }

    [Test]
    public async Task Redirect_loop_ends_with_the_redirect_response()
    {
        await using var service = await StartService(HttpStatusCode.TemporaryRedirect, x =>
            x.Path.ToString()
        );

        using var response = await Post(service);

        response.StatusCode.Should().Be(HttpStatusCode.TemporaryRedirect);
    }

    private static async Task<WebApplication> StartService(
        HttpStatusCode status,
        Func<HttpRequest, string> location
    )
    {
        var builder = WebApplication.CreateSlimBuilder();
        builder.Logging.ClearProviders();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        var app = builder.Build();
        app.Run(async context =>
        {
            var request = context.Request;
            if (!request.Path.StartsWithSegments("/sonarr", StringComparison.Ordinal))
            {
                context.Response.StatusCode = (int)status;
                context.Response.Headers.Location = location(request);
                return;
            }

            using var reader = new StreamReader(request.Body);
            var body = await reader.ReadToEndAsync(context.RequestAborted);
            await context.Response.WriteAsync(
                $"{request.Method} {request.Path}{request.QueryString} "
                    + $"key={request.Headers["X-Api-Key"]} body={body}",
                context.RequestAborted
            );
        });
        await app.StartAsync();
        return app;
    }

    private async Task<HttpResponseMessage> Post(WebApplication service, string basePath = "")
    {
        var services = new ServiceCollection();
        services.AddSingleton<ILogger>(_log);
        services.AddOptions<RecyclarrSettings>();
        services.AddOutboundHttpClients();
        await using var provider = services.BuildServiceProvider();

        using var client = provider
            .GetRequiredService<IHttpClientFactory>()
            .CreateClient("servarr");
        client.BaseAddress = new Uri(service.Urls.Single());
        client.DefaultRequestHeaders.Add("X-Api-Key", "secret-key");
        using var content = new StringContent("""{"id":1}""");
        return await client.PostAsync(
            new Uri($"{basePath}/api/v3/customformat?a=1", UriKind.Relative),
            content
        );
    }

    private IEnumerable<string> Warnings() =>
        _log
            .Events.Where(x => x.Level == LogEventLevel.Warning)
            .Select(x => x.RenderMessage(CultureInfo.InvariantCulture));

    private sealed class RecordingLogger : ILogger
    {
        public List<LogEvent> Events { get; } = [];

        public void Write(LogEvent logEvent)
        {
            Events.Add(logEvent);
        }
    }
}

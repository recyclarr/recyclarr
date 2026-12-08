using System.Net;
using Autofac;
using Microsoft.Extensions.FileProviders;
using Recyclarr.Server.TestLibrary;
using Recyclarr.Server.WebUi;

namespace Recyclarr.Server.Tests.WebUi;

/// <summary>
/// The server serves the web UI on the API port at the same origin as <c>/api</c>, and its page
/// URLs load directly without falling back over the API (ADR-039).
/// </summary>
internal sealed class WebUiHostingHttpTest : ServerHttpFixture
{
    private const string IndexMarker = "<div id=\"root\"></div>";
    private const string AssetPath = "/assets/index-abc123.js";

    protected override void RegisterStubsAndMocks(ContainerBuilder builder)
    {
        // The container owns and disposes the provider
        builder
            .Register(_ => new PhysicalFileProvider(
                Path.Combine(AppContext.BaseDirectory, "WebUi", "Files")
            ))
            .SingleInstance();
        builder.Register(c => new WebUiFiles(c.Resolve<PhysicalFileProvider>())).SingleInstance();
    }

    [Test]
    [Arguments("/")]
    [Arguments("/instances")]
    [Arguments("/sign-in?returnTo=%2Finstances")]
    public async Task Page_urls_return_the_ui_without_credentials(string path)
    {
        using var client = AnonymousClient();

        using var response = await client.GetAsync(new Uri(path, UriKind.Relative));

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        response.Content.Headers.ContentType?.MediaType.Should().Be("text/html");
        response.Headers.CacheControl?.NoCache.Should().BeTrue();
        (await response.Content.ReadAsStringAsync()).Should().Contain(IndexMarker);
    }

    [Test]
    public async Task Hashed_ui_files_are_served_with_a_long_cache_lifetime()
    {
        using var client = AnonymousClient();

        using var response = await client.GetAsync(new Uri(AssetPath, UriKind.Relative));

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        response.Headers.CacheControl?.ToString().Should().Contain("immutable");
        (await response.Content.ReadAsStringAsync()).Should().Contain("recyclarr");
    }

    [Test]
    [Arguments("/instances")]
    [Arguments(AssetPath)]
    [Arguments("/assets/logo-abc123.svg")]
    public async Task Ui_files_are_compressed_for_browsers_that_accept_it(string path)
    {
        using var client = AnonymousClient();
        using var request = new HttpRequestMessage(HttpMethod.Get, path);
        request.Headers.AcceptEncoding.ParseAdd("br, gzip");

        using var response = await client.SendAsync(request);

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        response
            .Content.Headers.ContentEncoding.Should()
            .ContainSingle()
            .Which.Should()
            .BeOneOf("br", "gzip");
    }

    /// <summary>
    /// API responses mix client input with other data, the pattern BREACH exploits when a
    /// response is compressed.
    /// </summary>
    [Test]
    public async Task Api_responses_are_not_compressed()
    {
        using var client = CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/v1/diagnostics");
        request.Headers.AcceptEncoding.ParseAdd("br, gzip");

        using var response = await client.SendAsync(request);

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        response.Content.Headers.ContentEncoding.Should().BeEmpty();
    }

    [Test]
    [Arguments("/assets/missing.js")]
    [Arguments("/api/v1/does-not-exist")]
    [Arguments("/api")]
    public async Task Missing_files_and_unknown_api_paths_return_404(string path)
    {
        using var client = CreateClient();

        using var response = await client.GetAsync(new Uri(path, UriKind.Relative));

        response.StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await response.Content.ReadAsStringAsync()).Should().NotContain(IndexMarker);
    }

    /// <summary>
    /// A probe pointed at the API port by mistake must fail rather than read the UI page as
    /// healthy; these paths are served only on the management port (ADR-029).
    /// </summary>
    [Test]
    [Arguments("/livez")]
    [Arguments("/readyz")]
    [Arguments("/metrics")]
    public async Task Management_paths_do_not_fall_back_to_the_ui(string path)
    {
        using var client = AnonymousClient();

        using var response = await client.GetAsync(new Uri(path, UriKind.Relative));

        response.StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await response.Content.ReadAsStringAsync()).Should().NotContain(IndexMarker);
    }

    [Test]
    public async Task A_wrong_method_on_an_api_route_still_returns_405()
    {
        using var client = CreateClient();

        using var response = await client.PutAsync(
            new Uri("/api/v1/diagnostics", UriKind.Relative),
            null
        );

        response.StatusCode.Should().Be(HttpStatusCode.MethodNotAllowed);
    }

    [Test]
    public async Task Only_reads_fall_back_to_the_ui()
    {
        using var client = AnonymousClient();

        using var response = await client.PostAsync(new Uri("/instances", UriKind.Relative), null);

        (await response.Content.ReadAsStringAsync()).Should().NotContain(IndexMarker);
    }

    [Test]
    public async Task Api_routes_still_require_authentication()
    {
        using var client = AnonymousClient();

        using var response = await client.GetAsync(
            new Uri("/api/v1/diagnostics", UriKind.Relative)
        );

        response.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    /// <summary>
    /// Another page must not frame the signed-in UI to trick clicks on it (clickjacking). Errors
    /// and API responses are covered too, so no response escapes through a path that clears or
    /// skips headers.
    /// </summary>
    [Test]
    [Arguments("/instances")]
    [Arguments(AssetPath)]
    [Arguments("/assets/missing.js")]
    [Arguments("/api/v1/diagnostics")]
    public async Task No_response_may_be_shown_in_a_frame(string path)
    {
        using var client = AnonymousClient();

        using var response = await client.GetAsync(new Uri(path, UriKind.Relative));

        response
            .Headers.GetValues("Content-Security-Policy")
            .Should()
            .ContainSingle()
            .Which.Should()
            .Be("frame-ancestors 'none'");
        response
            .Headers.GetValues("X-Frame-Options")
            .Should()
            .ContainSingle()
            .Which.Should()
            .Be("DENY");
    }

    [Test]
    public async Task A_server_built_without_the_ui_serves_only_the_api()
    {
        ConfigureServer(b => b.RegisterInstance(new WebUiFiles(new NullFileProvider())));
        using var client = CreateClient();

        using var page = await client.GetAsync(new Uri("/instances", UriKind.Relative));
        using var api = await client.GetAsync(new Uri("/api/v1/diagnostics", UriKind.Relative));

        page.StatusCode.Should().Be(HttpStatusCode.NotFound);
        api.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    private HttpClient AnonymousClient()
    {
        var client = CreateClient();
        client.DefaultRequestHeaders.Authorization = null;
        return client;
    }
}

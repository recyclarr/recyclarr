using System.IO.Abstractions;
using System.Net;
using System.Text.Json;
using Autofac;
using Microsoft.Extensions.DependencyInjection;
using Recyclarr.Repo;
using Recyclarr.Server.Resources;
using Recyclarr.Server.TestLibrary;
using Recyclarr.Server.Tests.Resources;
using Recyclarr.VersionControl;

namespace Recyclarr.Server.Tests.Http;

/// <summary>
/// What clients see while a server has no provider data yet, or cannot get any.
/// </summary>
internal sealed class ProviderDataHttpTest : ServerHttpFixture
{
    private const string Guides = "trash-guides";

    // One request per kind of endpoint that needs the data.
    private static readonly string[] NeedData =
    [
        "/api/v1/guide/radarr/qualities",
        "/api/v1/config-templates",
        "/api/v1/instances",
        "/api/v1/instances/shows/configuration",
        "/api/v1/instances/shows/configuration/quality-sizes",
    ];

    private readonly FakeGitRemote _remote;

    public ProviderDataHttpTest()
    {
        _remote = new FakeGitRemote(Fs);
        _remote.Commit(
            Guides,
            new Dictionary<string, string>
            {
                ["metadata.json"] = """{ "json_paths": { "radarr": {}, "sonarr": {} } }""",
            }
        );
    }

    protected override void RegisterStubsAndMocks(ContainerBuilder builder)
    {
        builder.RegisterInstance(_remote).As<IRepoUpdater>().AsSelf();
        builder.RegisterType<FakeGitRemote.Repository>().As<IGitRepository>();
    }

    [Before(Test)]
    public void AddInstance() =>
        Fs.AddFile(
            Paths.ConfigDirectory.File("recyclarr.yml"),
            new MockFileData(
                """
                sonarr:
                  shows:
                    base_url: http://shows:8989
                    api_key: asdf
                """
            )
        );

    [Test]
    public async Task Requests_are_refused_while_loading_and_served_afterwards()
    {
        DoNotWaitForProviderData();
        var stall = _remote.Stall(Guides);
        using var client = CreateClient();

        using var loading = await Get(client, "/api/v1/provider-data");
        (await StatusOf(loading)).Should().Be("loading");
        loading.Headers.RetryAfter?.Delta.Should().Be(TimeSpan.FromSeconds(1));
        foreach (var path in NeedData)
        {
            using var refused = await Get(client, path);
            refused.StatusCode.Should().Be(HttpStatusCode.ServiceUnavailable);
            refused.Headers.RetryAfter?.Delta.Should().Be(TimeSpan.FromSeconds(1));
            var problem = await ProblemOf(refused);
            problem.GetProperty("code").GetString().Should().Be("providerDataLoading");
        }

        using var history = await Get(client, "/api/v1/sync/jobs");
        history.StatusCode.Should().Be(HttpStatusCode.OK);

        stall.SetResult();
        await Services
            .GetRequiredService<ResourceCoordinator>()
            .WaitUntilLoadedAsync(CancellationToken.None)
            .WaitAsync(TimeSpan.FromSeconds(10));
        using var ready = await Get(client, "/api/v1/provider-data");
        (await StatusOf(ready)).Should().Be("ready");
        foreach (var path in NeedData)
        {
            using var served = await Get(client, path);
            served.StatusCode.Should().Be(HttpStatusCode.OK);
        }
    }

    [Test]
    public async Task Requests_name_the_provider_without_data_when_it_cannot_be_downloaded()
    {
        _remote.Offline = true;
        using var client = CreateClient();

        using var unavailable = await Get(client, "/api/v1/provider-data");
        (await StatusOf(unavailable)).Should().Be("unavailable");
        unavailable.Headers.RetryAfter.Should().BeNull();
        foreach (var path in NeedData)
        {
            using var refused = await Get(client, path);
            refused.StatusCode.Should().Be(HttpStatusCode.ServiceUnavailable);
            refused.Headers.RetryAfter.Should().BeNull();
            var problem = await ProblemOf(refused);
            problem.GetProperty("code").GetString().Should().Be("providerDataUnavailable");
            problem.GetProperty("detail").GetString().Should().Contain("official");
            problem
                .GetProperty("data")
                .GetProperty("providers")
                .EnumerateArray()
                .Select(x => x.GetString())
                .Should()
                .Equal("official");
        }
    }

    private static Task<HttpResponseMessage> Get(HttpClient client, string path) =>
        client.GetAsync(new Uri(path, UriKind.Relative));

    private static async Task<string?> StatusOf(HttpResponseMessage response)
    {
        response.StatusCode.Should().Be(HttpStatusCode.OK);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        return body.GetProperty("status").GetString();
    }

    private static async Task<JsonElement> ProblemOf(HttpResponseMessage response)
    {
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        return body.GetProperty("problems").EnumerateArray().Should().ContainSingle().Which;
    }
}

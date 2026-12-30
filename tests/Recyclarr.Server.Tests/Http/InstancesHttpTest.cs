using System.Diagnostics.CodeAnalysis;
using System.Globalization;
using System.IO.Abstractions;
using System.Net;
using System.Text.Json;
using System.Text.Json.Serialization;
using Autofac;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using NSubstitute.ExceptionExtensions;
using Recyclarr.Compatibility;
using Recyclarr.Compatibility.Radarr;
using Recyclarr.Pipelines.CustomFormat;
using Recyclarr.Server.Api;
using Recyclarr.Server.Features.Diagnostics.List;
using Recyclarr.Server.Features.Instances;
using Recyclarr.Server.Features.Instances.Create;
using Recyclarr.Server.Features.Instances.Get;
using Recyclarr.Server.Features.Instances.List;
using Recyclarr.Server.Features.Instances.Test;
using Recyclarr.Server.Features.Instances.TestSaved;
using Recyclarr.Server.Features.Instances.Update;
using Recyclarr.Server.Features.Sync.GetResults;
using Recyclarr.Server.Instances;
using Recyclarr.Server.Persistence;
using Recyclarr.Server.Sync;
using Recyclarr.Server.TestLibrary;
using Recyclarr.Server.Tests.Reusable;
using Recyclarr.Sync.Results;
using Recyclarr.TrashGuide;
using Refit;
using Serilog.Events;

namespace Recyclarr.Server.Tests.Http;

/// <summary>
/// The instance list, instance writes, and connection tests over HTTP (ADR-012, ADR-041). YAML
/// and API instances share one list; only API instances accept writes, and every write is judged
/// against the whole pool before it is stored.
/// </summary>
[SuppressMessage(
    "Design",
    "CA1001:Types that own disposable fields should be disposable",
    Justification = "TUnit owns the test lifetime; an [After(Test)] hook disposes the database"
)]
internal sealed class InstancesHttpTest : ServerHttpFixture
{
    private const string StoredKey = "stored-secret-key";

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase) },
    };

    private static readonly Uri Instances = new("/api/v1/instances", UriKind.Relative);
    private static readonly Uri TestUnsaved = new("/api/v1/instances/test", UriKind.Relative);

    private readonly IServiceInformation _service = Substitute.For<IServiceInformation>();
    private readonly IRadarrCapabilityFetcher _capabilities =
        Substitute.For<IRadarrCapabilityFetcher>();

    // Shared by a test's server and a restarted one, so the restart reads what the first stored.
    private readonly ServerDatabase _database = ServerDatabase.InMemory();

    [After(Test)]
    public void DisposeDatabase()
    {
        _database.Dispose();
    }

    // Tests override these answers before the server starts, which registers the stubs.
    [Before(Test)]
    public void ServiceAnswersAsRadarr()
    {
        _service.GetAppName(default).ReturnsForAnyArgs("Radarr");
        ServiceRunsVersion(new Version(6, 1));
    }

    protected override void RegisterStubsAndMocks(ContainerBuilder builder)
    {
        builder.RegisterInstance(_service).As<IServiceInformation>();

        builder.RegisterInstance(_capabilities).As<IRadarrCapabilityFetcher>();
    }

    private void ServiceRunsVersion(Version version)
    {
        _service.GetVersion(default).ReturnsForAnyArgs(version);
        _capabilities.GetCapabilities(default).ReturnsForAnyArgs(new RadarrCapabilities(version));
    }

    private void AddYaml(string yaml) =>
        Fs.AddFile(Paths.ConfigDirectory.File("recyclarr.yml"), new MockFileData(yaml));

    private const string YamlInstances = """
        radarr:
          movies:
            base_url: http://movies:7878
            api_key: yaml-secret-key
          broken:
            base_url: http://broken:7878
            enabled: false
        """;

    private static Task<HttpResponseMessage> Create(
        HttpClient client,
        string name,
        string baseUrl = "http://films:7878"
    ) =>
        client.PostAsJsonAsync(
            Instances,
            new CreateInstanceRequest
            {
                Name = name,
                Service = SupportedServices.Radarr,
                BaseUrl = baseUrl,
                ApiKey = StoredKey,
            },
            Json
        );

    private static async Task<IReadOnlyList<InstanceResponse>> List(HttpClient client) =>
        (await client.GetFromJsonAsync<ListInstancesResponse>(Instances, Json))!.Instances;

    private static async Task<InstanceDetailResponse> Get(HttpClient client, string name) =>
        (await client.GetFromJsonAsync<InstanceDetailResponse>(InstanceUri(name), Json))!;

    private static Uri InstanceUri(string name) =>
        new($"/api/v1/instances/{Uri.EscapeDataString(name)}", UriKind.Relative);

    private static Task<HttpResponseMessage> TestSaved(
        HttpClient client,
        string name,
        TestSavedInstanceRequest? request = null
    ) =>
        client.PostAsJsonAsync(
            new Uri($"/api/v1/instances/{name}/test", UriKind.Relative),
            request ?? new TestSavedInstanceRequest(),
            Json
        );

    [Test]
    public async Task List_shows_both_sources_with_their_status_and_never_a_key()
    {
        AddYaml(YamlInstances);
        using var client = CreateClient();
        (await Create(client, "films")).StatusCode.Should().Be(HttpStatusCode.Created);

        var body = await client.GetStringAsync(Instances);
        var instances = await List(client);

        instances
            .Should()
            .BeEquivalentTo([
                new
                {
                    Name = "movies",
                    Source = "yaml",
                    File = (string?)"recyclarr.yml",
                    Status = "valid",
                    BaseUrl = "http://movies:7878",
                    Enabled = true,
                },
                new
                {
                    Name = "broken",
                    Source = "yaml",
                    File = (string?)"recyclarr.yml",
                    Status = "leftOut",
                    BaseUrl = "http://broken:7878",
                    Enabled = false,
                },
                new
                {
                    Name = "films",
                    Source = "api",
                    File = (string?)null,
                    Status = "valid",
                    BaseUrl = "http://films:7878",
                    Enabled = true,
                },
            ]);
        instances
            .Single(x => x.Name == "broken")
            .Errors.Should()
            .ContainSingle()
            .Which.Should()
            .BeEquivalentTo(
                new
                {
                    Field = "apiKey",
                    Code = "valueRequired",
                    Detail = "api_key must be set",
                }
            );
        body.Should().NotContain(StoredKey).And.NotContain("yaml-secret-key");
    }

    [Test]
    public async Task Errors_name_their_code_and_their_field_when_they_have_one()
    {
        AddYaml(
            """
            radarr:
              first:
                base_url: http://same:7878
                api_key: key
              second:
                base_url: http://same:7878/
                api_key: key
              sizes:
                base_url: http://sizes:7878
                api_key: key
                quality_definition: {}
            """
        );
        using var client = CreateClient();

        var instances = await List(client);

        instances
            .Where(x => x.Name is "first" or "second")
            .Should()
            .AllSatisfy(x =>
                x.Errors.Should()
                    .ContainSingle()
                    .Which.Should()
                    .BeEquivalentTo(new { Field = "baseUrl", Code = "baseUrlShared" })
            );
        instances
            .Single(x => x.Name == "sizes")
            .Errors.Should()
            .ContainSingle()
            .Which.Should()
            .BeEquivalentTo(new { Field = (string?)null, Code = "invalidInstanceConfig" });
    }

    [Test]
    public async Task Renamed_property_in_an_include_links_its_upgrade_guide_from_the_error()
    {
        Fs.AddFile(
            Paths.YamlIncludeDirectory.File("scores.yml"),
            new MockFileData(
                """
                custom_formats:
                  - trash_ids: [aabbccdd]
                    quality_profiles:
                      - name: HD
                """
            )
        );
        AddYaml(
            """
            radarr:
              movies:
                base_url: http://movies:7878
                api_key: key
                include:
                  - config: scores.yml
            """
        );
        using var client = CreateClient();

        var error = (await List(client))
            .Should()
            .ContainSingle()
            .Which.Errors.Should()
            .ContainSingle()
            .Which;

        error.Detail.Should().Contain("assign_scores_to").And.NotContain("https://");
        error
            .Links.Should()
            .BeEquivalentTo([
                new
                {
                    Title = "v8.0 upgrade guide",
                    Url = new Uri(
                        "https://recyclarr.dev/guide/upgrade-guide/v8.0/#assign-scores-to"
                    ),
                },
            ]);
    }

    [Test]
    public async Task Disabled_instances_count_in_clash_checks()
    {
        AddYaml(
            """
            radarr:
              enabled-one:
                base_url: http://same:7878
                api_key: key
              disabled-one:
                base_url: http://same:7878
                api_key: key
                enabled: false
            """
        );
        using var client = CreateClient();

        var instances = await List(client);

        instances
            .Should()
            .AllSatisfy(x =>
                x.Errors.Should().ContainSingle().Which.Code.Should().Be("baseUrlShared")
            );
    }

    [Test]
    public async Task Get_returns_one_instance_or_not_found()
    {
        AddYaml(YamlInstances);
        using var client = CreateClient();

        var found = await client.GetFromJsonAsync<InstanceResponse>(InstanceUri("MOVIES"), Json);
        var missing = await client.GetAsync(InstanceUri("unknown"));

        found!.Name.Should().Be("movies");
        missing.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Test]
    [Arguments("100% 4K & más")]
    [Arguments("movies/4k")]
    public async Task Get_finds_an_instance_whose_name_needs_encoding_in_the_address(string name)
    {
        AddYaml(
            $"""
            radarr:
              "{name}":
                base_url: http://movies:7878
                api_key: key
            """
        );
        using var client = CreateClient();

        var found = await Get(client, name);

        found.Name.Should().Be(name);
    }

    [Test]
    public async Task Get_reports_the_version_the_service_runs_now_without_a_sync()
    {
        AddYaml(YamlInstances);
        using var client = CreateClient();

        var before = await Get(client, "movies");
        ServiceRunsVersion(new Version(6, 2));
        var upgraded = await Get(client, "movies");

        before.ServiceVersion.Should().Be("6.1");
        before.ServiceFailure.Should().BeNull();
        before.LastSync.Should().BeNull();
        upgraded.ServiceVersion.Should().Be("6.2");
    }

    [Test]
    public async Task Get_names_the_failure_until_the_service_answers_again()
    {
        _service
            .GetAppName(default)
            .ThrowsAsyncForAnyArgs(await CreateApiException(HttpStatusCode.Unauthorized));
        AddYaml(YamlInstances);
        using var client = CreateClient();

        var failed = await Get(client, "movies");
        _service.GetAppName(default).ReturnsForAnyArgs("Radarr");
        var recovered = await Get(client, "movies");

        failed.ServiceVersion.Should().BeNull();
        failed.ServiceFailure.Should().Be(InstanceFailureCategory.ServiceUnauthenticated);
        recovered.ServiceVersion.Should().Be("6.1");
        recovered.ServiceFailure.Should().BeNull();
    }

    [Test]
    public async Task Get_has_neither_version_nor_failure_without_a_usable_definition()
    {
        AddYaml(YamlInstances);
        using var client = CreateClient();

        var leftOut = await Get(client, "broken");

        leftOut.Status.Should().Be("leftOut");
        leftOut.ServiceVersion.Should().BeNull();
        leftOut.ServiceFailure.Should().BeNull();
    }

    [Test]
    public async Task Last_sync_shows_the_outcome_and_version_and_follows_a_rename()
    {
        using var client = CreateClient();
        await Create(client, "films");
        Complete(
            new SyncInstanceResult(
                "films",
                SupportedServices.Radarr,
                [],
                serviceVersion: new Version(6, 1)
            )
        );

        var before = (await List(client)).Single();
        await client.PatchAsJsonAsync(
            InstanceUri("films"),
            new UpdateInstanceRequest { NewName = "movies-4k" },
            Json
        );
        var after = (await List(client)).Single();

        before
            .LastSync.Should()
            .BeEquivalentTo(new { Status = "succeeded", ServiceVersion = "6.1" });
        after.Name.Should().Be("movies-4k");
        after.LastSync.Should().BeEquivalentTo(before.LastSync);
    }

    [Test]
    public async Task Active_sync_names_the_oldest_waiting_or_running_job_of_each_instance()
    {
        using var client = CreateClient();
        await Create(client, "films");
        await Create(client, "series", "http://series:7878");
        await Create(client, "idle", "http://idle:7878");
        var jobs = Resolve<ISyncJobStore>();
        var running = jobs.CreateManualJob(["series"]);
        jobs.Update(running.Id, x => x.Status = SyncJobStatus.Running);
        var waiting = jobs.CreateManualJob(["films"]);
        jobs.CreateManualJob(["films", "series"]);

        var instances = await List(client);

        instances
            .ToDictionary(x => x.Name, x => x.ActiveSync?.JobId)
            .Should()
            .BeEquivalentTo(
                new Dictionary<string, Guid?>
                {
                    ["films"] = waiting.Id.Value,
                    ["series"] = running.Id.Value,
                    ["idle"] = null,
                }
            );
    }

    [Test]
    public async Task Finished_sync_moves_from_active_sync_to_last_sync()
    {
        using var client = CreateClient();
        await Create(client, "films");

        var finished = Complete(new SyncInstanceResult("films", SupportedServices.Radarr, []));
        var instance = (await List(client)).Single();

        instance
            .Should()
            .BeEquivalentTo(
                new
                {
                    ActiveSync = (ActiveSyncResponse?)null,
                    LastSync = new { JobId = finished.Value },
                }
            );
    }

    [Test]
    public async Task Last_sync_counts_the_outcomes_of_its_results()
    {
        using var client = CreateClient();
        await Create(client, "films");
        Complete(
            new SyncInstanceResult(
                "films",
                SupportedServices.Radarr,
                [
                    new CustomFormatPipelineResult(
                        completedResources: 1,
                        incompleteResources: 0,
                        [new EmptyCustomFormatGroupOutcome("Empty", "empty-group")],
                        [],
                        []
                    ),
                ]
            )
        );

        var lastSync = (await List(client)).Single().LastSync;

        lastSync
            .Should()
            .BeEquivalentTo(new { OutcomeCounts = new OutcomeCountsResponse(0, 1, 0) });
    }

    [Test]
    public async Task Last_sync_names_the_failure_category_of_a_failed_sync()
    {
        using var client = CreateClient();
        await Create(client, "films");
        Complete(
            new SyncInstanceResult(
                "films",
                SupportedServices.Radarr,
                [],
                failure: new ServiceUnauthenticatedFailure()
            )
        );

        var lastSync = (await List(client)).Single().LastSync;

        lastSync
            .Should()
            .BeEquivalentTo(
                new
                {
                    Status = "failed",
                    Failure = (InstanceFailureCategory?)
                        InstanceFailureCategory.ServiceUnauthenticated,
                }
            );
    }

    [Test]
    public async Task Api_instances_survive_a_restart_and_keys_stay_out_of_logs()
    {
        const string replacedKey = "replaced-secret-key";
        var log = new RecordingLogger();
        _service
            .GetAppName(default)
            .ThrowsAsyncForAnyArgs(await CreateApiException(HttpStatusCode.Unauthorized));
        ConfigureServer(b =>
        {
            b.RegisterInstance(_database).ExternallyOwned();
            b.RegisterInstance(log).As<ILogger>();
        });
        using var client = CreateClient();
        await Create(client, "films");
        await TestSaved(client, "films");
        await client.PatchAsJsonAsync(
            InstanceUri("films"),
            new UpdateInstanceRequest { ApiKey = replacedKey },
            Json
        );

        await using var restarted = new InProcessServer();
        restarted.Configure(b => b.RegisterInstance(_database).ExternallyOwned());
        using var restartedClient = restarted.CreateClient();
        var instances = await List(restartedClient);

        instances.Should().ContainSingle().Which.Name.Should().Be("films");
        log.Events.Should().NotBeEmpty();
        log.Events.Select(Text)
            .Should()
            .AllSatisfy(x => x.Should().NotContain(StoredKey).And.NotContain(replacedKey));
    }

    /// <summary>
    /// A YAML instance added under an API instance's name clashes at the next start, where neither
    /// is the incumbent. The list holds one instance per name, so the API copy must still be
    /// reported, or it disappears from every view the user has.
    /// </summary>
    [Test]
    public async Task Api_instance_clashing_with_yaml_at_startup_is_reported()
    {
        ConfigureServer(b => b.RegisterInstance(_database).ExternallyOwned());
        using (var client = CreateClient())
        {
            await Create(client, "films");
        }

        await using var restarted = new InProcessServer();
        restarted.Configure(b => b.RegisterInstance(_database).ExternallyOwned());
        restarted.Fs.AddFile(
            restarted.Paths.ConfigDirectory.File("recyclarr.yml"),
            new MockFileData(
                """
                radarr:
                  films:
                    base_url: http://other-films:7878
                    api_key: yaml-secret-key
                """
            )
        );
        using var restartedClient = restarted.CreateClient();
        var diagnostics = await restartedClient.GetFromJsonAsync<ListDiagnosticsResponse>(
            new Uri("/api/v1/diagnostics", UriKind.Relative),
            Json
        );

        diagnostics!
            .Diagnostics.Where(x => x.Message.Contains("films", StringComparison.Ordinal))
            .Select(x => x.Message)
            .Should()
            .Contain(x => x.Contains("in the API was ignored", StringComparison.Ordinal))
            .And.Contain(x => x.Contains("is left out", StringComparison.Ordinal));
    }

    /// <summary>
    /// A newer version may store a service this version lacks; after a downgrade that row must not
    /// stop the server, or the web UI that could fix things is unreachable.
    /// </summary>
    [Test]
    public async Task Stored_instance_of_an_unknown_service_does_not_stop_startup()
    {
        ConfigureServer(b => b.RegisterInstance(_database).ExternallyOwned());
        using (var client = CreateClient())
        {
            await Create(client, "films");
            await Create(client, "shows", "http://shows:7878");
        }

        await using (var db = DatabaseContextFactory.Server(_database).CreateDbContext())
        {
            await db.Database.ExecuteSqlRawAsync(
                "UPDATE ApiInstances SET Service = 'Lidarr' "
                    + "WHERE InstanceId = (SELECT Id FROM Instances WHERE Name = 'films')"
            );
        }

        await using var restarted = new InProcessServer();
        restarted.Configure(b => b.RegisterInstance(_database).ExternallyOwned());
        using var restartedClient = restarted.CreateClient();

        (await List(restartedClient)).Select(x => x.Name).Should().Equal("shows");
    }

    [Test]
    public async Task Never_synced_instance_has_no_last_sync()
    {
        using var client = CreateClient();
        await Create(client, "films");

        (await List(client)).Single().LastSync.Should().BeNull();
    }

    [Test]
    public async Task Created_instance_joins_syncs()
    {
        using var client = CreateClient();

        var created = await Create(client, "films");
        var sync = await client.PostAsJsonAsync(
            new Uri("/api/v1/sync/jobs", UriKind.Relative),
            new { instances = new[] { "films" } }
        );

        created.Headers.Location.Should().Be(new Uri("/api/v1/instances/films", UriKind.Relative));
        sync.StatusCode.Should().Be(HttpStatusCode.Accepted);
    }

    [Test]
    public async Task Edit_without_a_key_keeps_the_stored_key()
    {
        using var client = CreateClient();
        await Create(client, "films");

        await client.PatchAsJsonAsync(
            InstanceUri("films"),
            new UpdateInstanceRequest { BaseUrl = "http://films-new:7878" },
            Json
        );
        var test = await TestSaved(client, "films");

        test.StatusCode.Should().Be(HttpStatusCode.OK);
        (await List(client)).Single().BaseUrl.Should().Be("http://films-new:7878");
        Resolve<IApiInstanceStore>().GetAll().Single().ApiKey.Should().Be(StoredKey);
    }

    [Test]
    public async Task Instance_created_disabled_is_listed_disabled()
    {
        using var client = CreateClient();

        var created = await client.PostAsJsonAsync(
            Instances,
            new CreateInstanceRequest
            {
                Name = "films",
                Service = SupportedServices.Radarr,
                BaseUrl = "http://films:7878",
                ApiKey = StoredKey,
                Enabled = false,
            },
            Json
        );

        created.StatusCode.Should().Be(HttpStatusCode.Created);
        (await List(client)).Single().Enabled.Should().BeFalse();
    }

    [Test]
    public async Task Disabling_keeps_the_settings_and_leaves_unnamed_syncs()
    {
        using var client = CreateClient();
        await Create(client, "films");
        var syncAll = new Uri("/api/v1/sync/jobs", UriKind.Relative);

        var disable = await client.PatchAsJsonAsync(
            InstanceUri("films"),
            new UpdateInstanceRequest { Enabled = false },
            Json
        );
        var syncWhileDisabled = await client.PostAsJsonAsync(syncAll, new { });
        var disabled = (await List(client)).Single();
        await client.PatchAsJsonAsync(
            InstanceUri("films"),
            new UpdateInstanceRequest { Enabled = true },
            Json
        );
        var syncWhileEnabled = await client.PostAsJsonAsync(syncAll, new { });

        disable.StatusCode.Should().Be(HttpStatusCode.OK);
        disabled
            .Should()
            .BeEquivalentTo(
                new
                {
                    Name = "films",
                    BaseUrl = "http://films:7878",
                    Enabled = false,
                }
            );
        Resolve<IApiInstanceStore>().GetAll().Single().ApiKey.Should().Be(StoredKey);
        syncWhileDisabled.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        syncWhileEnabled.StatusCode.Should().Be(HttpStatusCode.Accepted);
    }

    [Test]
    public async Task Deleted_instance_leaves_the_list_and_syncs()
    {
        using var client = CreateClient();
        await Create(client, "films");

        var deleted = await client.DeleteAsync(InstanceUri("films"));
        var sync = await client.PostAsJsonAsync(
            new Uri("/api/v1/sync/jobs", UriKind.Relative),
            new { instances = new[] { "films" } }
        );

        deleted.StatusCode.Should().Be(HttpStatusCode.NoContent);
        (await List(client)).Should().BeEmpty();
        sync.StatusCode.Should().Be(HttpStatusCode.Conflict);
    }

    [Test]
    public async Task Writes_to_yaml_instances_are_refused()
    {
        AddYaml(YamlInstances);
        using var client = CreateClient();

        var edit = await client.PatchAsJsonAsync(
            InstanceUri("movies"),
            new UpdateInstanceRequest { BaseUrl = "http://other:7878" },
            Json
        );
        var delete = await client.DeleteAsync(InstanceUri("movies"));

        edit.StatusCode.Should().Be(HttpStatusCode.Conflict);
        delete.StatusCode.Should().Be(HttpStatusCode.Conflict);
        foreach (var response in new[] { edit, delete })
        {
            var problem = await response.Content.ReadFromJsonAsync<ApiProblemDetails>(Json);
            problem!.Problems.Should().ContainSingle().Which.Code.Should().Be("instanceFromYaml");
        }
        (await List(client))
            .Single(x => x.Name == "movies")
            .BaseUrl.Should()
            .Be("http://movies:7878");
    }

    [Test]
    [Arguments(
        "movies",
        "http://films2:7878",
        "name",
        "instanceNameTaken",
        DisplayName = "Name of a YAML instance"
    )]
    [Arguments(
        "films2",
        "http://movies:7878/",
        "baseUrl",
        "baseUrlShared",
        DisplayName = "Base URL of YAML"
    )]
    [Arguments(
        "FILMS",
        "http://films2:7878",
        "name",
        "instanceNameTaken",
        DisplayName = "Name of an API instance"
    )]
    [Arguments(
        "films2",
        "http://films:7878",
        "baseUrl",
        "baseUrlShared",
        DisplayName = "Base URL of API"
    )]
    public async Task Clashing_writes_are_refused_under_their_field_and_change_nothing(
        string name,
        string baseUrl,
        string field,
        string code
    )
    {
        AddYaml(YamlInstances);
        using var client = CreateClient();
        await Create(client, "films");
        var before = await List(client);

        var response = await Create(client, name, baseUrl);
        var problem = await response.Content.ReadFromJsonAsync<ApiProblemDetails>(Json);

        response.StatusCode.Should().Be(HttpStatusCode.Conflict);
        problem!.Problems.Should().Contain(x => x.Field == field && x.Code == code);
        (await List(client)).Should().BeEquivalentTo(before);
        Resolve<IApiInstanceStore>().GetAll().Should().ContainSingle();
    }

    [Test]
    public async Task Invalid_fields_are_refused()
    {
        using var client = CreateClient();

        var response = await client.PostAsJsonAsync(
            Instances,
            new CreateInstanceRequest
            {
                Name = "a/b",
                Service = SupportedServices.Radarr,
                BaseUrl = "ftp://films",
                ApiKey = "",
            },
            Json
        );

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await List(client)).Should().BeEmpty();
    }

    [Test]
    public async Task Invalid_new_name_is_refused_under_the_name_field()
    {
        using var client = CreateClient();
        await Create(client, "films");

        var response = await client.PatchAsJsonAsync(
            InstanceUri("films"),
            new UpdateInstanceRequest { NewName = "a/b" },
            Json
        );
        var problem = await response.Content.ReadFromJsonAsync<ApiProblemDetails>(Json);

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        problem!
            .Problems.Should()
            .ContainSingle()
            .Which.Should()
            .BeEquivalentTo(new { Field = "name", Code = "invalidInstanceName" });
        (await List(client)).Single().Name.Should().Be("films");
    }

    [Test]
    public async Task Parallel_writes_each_get_a_documented_status_and_leave_no_clash()
    {
        using var client = CreateClient();

        var responses = await Task.WhenAll(ClashingCreates(client, 8));

        responses
            .Select(x => x.StatusCode)
            .Should()
            .OnlyContain(x => x == HttpStatusCode.Created || x == HttpStatusCode.Conflict);
        var instances = await List(client);
        instances.Should().HaveCount(2);
        instances.Select(x => x.BaseUrl).Should().OnlyHaveUniqueItems();
        instances.Should().OnlyContain(x => x.Status == "valid");
    }

    [Test]
    public async Task Connection_test_reports_the_version()
    {
        using var client = CreateClient();

        var response = await client.PostAsJsonAsync(
            TestUnsaved,
            new TestInstanceRequest
            {
                Service = SupportedServices.Radarr,
                BaseUrl = "http://films:7878",
                ApiKey = "typed-key",
            },
            Json
        );
        var body = await response.Content.ReadFromJsonAsync<TestInstanceResponse>(Json);

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        body!.Version.Should().Be("6.1");
        (await List(client)).Should().BeEmpty();
    }

    [Test]
    public async Task Saved_instance_test_with_overrides_stores_nothing()
    {
        using var client = CreateClient();
        await Create(client, "films");

        var response = await TestSaved(
            client,
            "films",
            new TestSavedInstanceRequest { BaseUrl = "http://films-new:7878" }
        );

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        (await List(client)).Single().BaseUrl.Should().Be("http://films:7878");
    }

    [Test]
    public async Task Saved_instance_without_a_key_needs_one_in_the_request()
    {
        AddYaml(YamlInstances);
        using var client = CreateClient();

        var response = await TestSaved(client, "broken");
        var body = await response.Content.ReadAsStringAsync();

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        body.Should().Contain("\"apiKey\"");
    }

    // Actions are POST only, so a route segment after /instances names an instance for any other
    // method, even when it matches an action name.
    [Test]
    public async Task Instance_named_like_an_action_is_reachable()
    {
        using var client = CreateClient();
        await Create(client, "test");

        var get = await client.GetAsync(InstanceUri("test"));
        var patch = await client.PatchAsJsonAsync(
            InstanceUri("test"),
            new UpdateInstanceRequest { BaseUrl = "http://films-new:7878" },
            Json
        );
        var delete = await client.DeleteAsync(InstanceUri("test"));

        get.StatusCode.Should().Be(HttpStatusCode.OK);
        patch.StatusCode.Should().Be(HttpStatusCode.OK);
        delete.StatusCode.Should().Be(HttpStatusCode.NoContent);
        (await List(client)).Should().BeEmpty();
    }

    [Test]
    public async Task Connection_test_with_a_rejected_key_fails_with_its_category()
    {
        _service
            .GetAppName(default)
            .ThrowsAsyncForAnyArgs(await CreateApiException(HttpStatusCode.Unauthorized));
        AddYaml(YamlInstances);
        using var client = CreateClient();

        var response = await TestSaved(client, "movies");
        var body = await response.Content.ReadAsStringAsync();

        response.StatusCode.Should().Be(HttpStatusCode.BadGateway);
        body.Should()
            .Contain("\"failure\":\"serviceUnauthenticated\"")
            .And.NotContain("yaml-secret-key");
    }

    [Test]
    public async Task Connection_test_for_an_unknown_instance_is_not_found()
    {
        using var client = CreateClient();

        var response = await TestSaved(client, "unknown");

        response.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    // Names repeat every four writes and base URLs every two, so most writes clash.
    private static IEnumerable<Task<HttpResponseMessage>> ClashingCreates(
        HttpClient client,
        int count
    )
    {
        for (var i = 0; i < count; i++)
        {
            yield return Create(client, $"films-{i % 4}", $"http://films-{i % 2}:7878");
        }
    }

    private T Resolve<T>()
        where T : notnull => Services.GetRequiredService<T>();

    private static string Text(LogEvent logEvent) =>
        string.Join(
            ' ',
            logEvent.RenderMessage(CultureInfo.InvariantCulture),
            logEvent.Exception,
            string.Join(' ', logEvent.Properties.Values)
        );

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

    // Records one finished manual sync of the given instance.
    private JobId Complete(SyncInstanceResult result)
    {
        var jobs = Resolve<ISyncJobStore>();
        var job = jobs.CreateManualJob([result.InstanceName]);
        jobs.Update(job.Id, x => x.Status = SyncJobStatus.Running);
        Resolve<SyncJobFinalizer>().Complete(job.Id, new SyncRunResult([result]));
        return job.Id;
    }

    [SuppressMessage(
        "Reliability",
        "CA2000:Dispose objects before losing scope",
        Justification = "ApiException.Create takes ownership of request and response"
    )]
    private static Task<ApiException> CreateApiException(HttpStatusCode statusCode)
    {
        var request = new HttpRequestMessage(
            HttpMethod.Get,
            "http://movies:7878/api/v3/system/status"
        );
        var response = new HttpResponseMessage(statusCode);
        return ApiException.Create(request, HttpMethod.Get, response, new RefitSettings());
    }
}

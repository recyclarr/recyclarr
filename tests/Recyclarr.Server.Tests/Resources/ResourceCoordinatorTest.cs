using System.IO.Abstractions;
using System.Text.Json;
using Autofac;
using Quartz;
using Recyclarr.Repo;
using Recyclarr.ResourceProviders.Domain;
using Recyclarr.ResourceProviders.Storage;
using Recyclarr.Server.Diagnostics;
using Recyclarr.Server.Hosting;
using Recyclarr.Server.Instances;
using Recyclarr.Server.Resources;
using Recyclarr.Server.Sync;
using Recyclarr.Server.Tests.Reusable;
using Recyclarr.Sync;
using Recyclarr.Sync.Results;
using Recyclarr.VersionControl;
using Serilog.Core;
using Serilog.Events;

namespace Recyclarr.Server.Tests.Resources;

internal sealed class ResourceCoordinatorTest : ServerIntegrationFixture
{
    private const string Guides = "trash-guides";
    private const string Templates = "config-templates";

    private readonly TimerObservingTimeProvider _time = new();
    private readonly RecordingSink _log = new();
    private FakeGitRemote _remote = null!;

    private ResourceCoordinator Coordinator => Resolve<ResourceCoordinator>();

    private IReadOnlyList<string> DiagnosticCodesNow =>
        [.. Resolve<ServerDiagnostics>().Current.Select(x => x.Code)];

    protected override void RegisterStubsAndMocks(ContainerBuilder builder)
    {
        base.RegisterStubsAndMocks(builder);
        builder
            .RegisterInstance(
                new LoggerConfiguration().Enrich.FromLogContext().WriteTo.Sink(_log).CreateLogger()
            )
            .As<ILogger>();
        builder.RegisterInstance(_time).As<TimeProvider>();
        builder.RegisterType<FakeGitRemote>().As<IRepoUpdater>().AsSelf().SingleInstance();
        builder.RegisterType<FakeGitRemote.Repository>().As<IGitRepository>();
    }

    [Before(Test)]
    public void SetUp()
    {
        // No config-templates provider is added by default, so includes need a configured one.
        Fs.AddFile(
            Paths.ConfigDirectory.File("settings.yml"),
            new MockFileData(
                """
                resource_providers:
                  - name: includes
                    type: config-templates
                    clone_url: https://example.com/includes.git
                """
            )
        );
        _remote = Resolve<FakeGitRemote>();
        CommitGuide("cf-one");
        CommitTemplates("movie-include");
    }

    private void CommitGuide(params string[] customFormats)
    {
        var files = new Dictionary<string, string>
        {
            ["metadata.json"] = """
                {
                  "json_paths": {
                    "radarr": { "custom_formats": ["cf"] },
                    "sonarr": {}
                  }
                }
                """,
        };
        foreach (var cf in customFormats)
        {
            files[$"cf/{cf}.json"] = $$"""{ "trash_id": "{{cf}}", "name": "{{cf}}" }""";
        }

        _remote.Commit(Guides, files);
    }

    private void CommitTemplates(params string[] includeIds)
    {
        var entries = includeIds.Select(id => $$"""{ "id": "{{id}}", "template": "inc.yml" }""");
        _remote.Commit(
            Templates,
            new Dictionary<string, string>
            {
                ["includes.json"] = $$"""
                { "radarr": [{{string.Join(",", entries)}}], "sonarr": [] }
                """,
                ["inc.yml"] = "quality_definition:\n  type: movie\n",
            }
        );
    }

    private void AddInstanceUsingInclude(string includeId)
    {
        Fs.AddFile(
            Paths.ConfigDirectory.File("recyclarr.yml"),
            new MockFileData(
                $"""
                radarr:
                  movies:
                    base_url: http://movies:7878
                    api_key: asdf
                    include:
                      - template: {includeId}
                """
            )
        );
    }

    private async Task<IReadOnlyList<string>> GuideCustomFormats()
    {
        using var lease = await Coordinator.AcquireReadAsync(CancellationToken.None);
        return lease
            .Snapshot.Guide.Files.Get<RadarrCustomFormatResource>()
            .Select(f => Path.GetFileNameWithoutExtension(f.Name))
            .Order()
            .ToList();
    }

    private Task Startup() => Coordinator.LoadAsync(CancellationToken.None);

    private async Task Background()
    {
        await Coordinator.LoadChangesAsync(CancellationToken.None);
        await Coordinator.UpdateProvidersAsync(CancellationToken.None);
    }

    // A coordinator over the same files, as after a restart.
    private ResourceCoordinator Restarted() =>
        Resolve<ILifetimeScope>()
            .BeginLifetimeScope(b => b.RegisterType<ResourceCoordinator>().SingleInstance())
            .Resolve<ResourceCoordinator>();

    private static async Task<ProviderDataStatus> LoadedStatus(ResourceCoordinator coordinator)
    {
        await coordinator
            .WaitUntilLoadedAsync(CancellationToken.None)
            .WaitAsync(TimeSpan.FromSeconds(10));
        return coordinator.Status;
    }

    private static async Task<int> GuideCustomFormatCount(ResourceCoordinator coordinator)
    {
        using var lease = await coordinator.AcquireReadAsync(CancellationToken.None);
        return lease.Snapshot.Guide.Files.Get<RadarrCustomFormatResource>().Count;
    }

    [Test]
    public async Task Start_uses_saved_data_when_its_update_is_slow()
    {
        await Startup();
        CommitGuide("cf-one", "cf-two");
        _time.Advance(ResourceCoordinator.Ttl);
        var stall = _remote.Stall(Guides);
        var fetched = _remote.NextFetch(Guides);
        var restarted = Restarted();
        var load = restarted.LoadAsync(CancellationToken.None);
        await fetched;

        _time.Advance(ResourceCoordinator.SavedDataWait - TimeSpan.FromMilliseconds(1));
        var beforeLimit = restarted.Status;
        _time.Advance(TimeSpan.FromMilliseconds(1));

        beforeLimit.Should().Be(ProviderDataStatus.Loading);
        (await LoadedStatus(restarted)).Should().Be(ProviderDataStatus.Ready);
        (await GuideCustomFormatCount(restarted)).Should().Be(1);
        DiagnosticCodesNow.Should().Equal("resourceProviderUpdateDelayed");

        stall.SetResult();
        await load;
        (await GuideCustomFormatCount(restarted)).Should().Be(2);
        DiagnosticCodesNow.Should().BeEmpty();
    }

    [Test]
    public async Task Start_after_a_source_change_waits_longer_before_using_the_old_data()
    {
        await Startup();
        var stateFile = Paths
            .ResourceDirectory.SubDirectory(Guides)
            .SubDirectory("git")
            .File("official.state.json");
        (ProviderRefreshState.Read(stateFile)! with { SourceIdentity = "old" }).Write(stateFile);
        _remote.Stall(Guides);
        var fetched = _remote.NextFetch(Guides);
        var restarted = Restarted();
        var load = restarted.LoadAsync(CancellationToken.None);
        await fetched;

        _time.Advance(ResourceCoordinator.DownloadLimit - TimeSpan.FromMilliseconds(1));
        var beforeLimit = restarted.Status;
        _time.Advance(TimeSpan.FromMilliseconds(1));
        await load;

        beforeLimit.Should().Be(ProviderDataStatus.Loading);
        restarted.Status.Should().Be(ProviderDataStatus.Ready);
        (await GuideCustomFormatCount(restarted)).Should().Be(1);
        DiagnosticCodesNow.Should().Equal("resourceProviderUpdateFailed");
    }

    [Test]
    public async Task Start_with_one_provider_missing_is_unavailable_until_a_retry_succeeds()
    {
        var stall = _remote.Stall(Templates);
        var fetched = _remote.NextFetch(Templates);
        var load = Startup();
        await fetched;

        _time.Advance(ResourceCoordinator.DownloadLimit - TimeSpan.FromMilliseconds(1));
        var beforeLimit = Coordinator.Status;
        _time.Advance(TimeSpan.FromMilliseconds(1));
        await load;

        beforeLimit.Should().Be(ProviderDataStatus.Loading);
        var read = () => Coordinator.AcquireReadAsync(CancellationToken.None);
        var refusal = (await read.Should().ThrowAsync<ProviderDataNotReadyException>()).Which;
        refusal.Status.Should().Be(ProviderDataStatus.Unavailable);
        refusal.MissingProviders.Should().Equal("includes");

        stall.SetResult();
        _time.Advance(ResourceCoordinator.FetchBackoff);
        await Background();

        Coordinator.Status.Should().Be(ProviderDataStatus.Ready);
        (await GuideCustomFormats()).Should().Equal("cf-one");
    }

    [Test]
    public async Task Data_within_the_ttl_is_not_fetched_again()
    {
        await Startup();
        _time.Advance(ResourceCoordinator.Ttl - TimeSpan.FromMinutes(1));

        await Background();

        _remote.Fetches(Guides).Should().Be(1);
    }

    [Test]
    public async Task Expired_data_is_fetched_and_published()
    {
        await Startup();
        CommitGuide("cf-one", "cf-two");
        _time.Advance(ResourceCoordinator.Ttl);

        await Background();

        (await GuideCustomFormats()).Should().Equal("cf-one", "cf-two");
    }

    [Test]
    public async Task Guide_paths_outside_the_provider_are_ignored()
    {
        var outside = Paths.ConfigDirectory.SubDirectory("outside");
        Fs.AddFile(outside.File("leaked.json"), new MockFileData("{}"));
        var clone = Paths
            .ResourceDirectory.SubDirectory(Guides)
            .SubDirectory("git")
            .SubDirectory("official");
        var relative = Fs.Path.GetRelativePath(clone.FullName, outside.FullName);
        var paths = JsonSerializer.Serialize<string[]>(["cf", outside.FullName, relative]);
        _remote.Commit(
            Guides,
            new Dictionary<string, string>
            {
                ["metadata.json"] = $$"""
                { "json_paths": { "radarr": { "custom_formats": {{paths}} }, "sonarr": {} } }
                """,
                ["cf/cf-one.json"] = """{ "trash_id": "cf-one", "name": "cf-one" }""",
            }
        );

        await Startup();

        (await GuideCustomFormats()).Should().Equal("cf-one");
    }

    [Test]
    public async Task Changed_source_identity_is_fetched_before_the_ttl_expires()
    {
        await Startup();
        var stateFile = Paths
            .ResourceDirectory.SubDirectory(Guides)
            .SubDirectory("git")
            .File("official.state.json");
        (ProviderRefreshState.Read(stateFile)! with { SourceIdentity = "old" }).Write(stateFile);

        await Background();

        _remote.Fetches(Guides).Should().Be(2);
    }

    [Test]
    public async Task Download_that_finishes_while_readers_hold_the_data_is_applied_after_them()
    {
        await Startup();
        CommitGuide("cf-one", "cf-two");
        _time.Advance(ResourceCoordinator.Ttl);

        using (await Coordinator.AcquireReadAsync(CancellationToken.None))
        {
            await Background();
            await Background();
            (await GuideCustomFormats()).Should().Equal("cf-one");
        }

        await Background();
        (await GuideCustomFormats()).Should().Equal("cf-one", "cf-two");
        _remote.Fetches(Guides).Should().Be(2, "the waiting download is not repeated");
    }

    [Test]
    public async Task Readers_and_edits_continue_during_a_stalled_download()
    {
        WriteConfig("recyclarr.yml", Instance("movies"));
        await Startup();
        CommitGuide("cf-one", "cf-two");
        _time.Advance(ResourceCoordinator.Ttl);
        var stall = _remote.Stall(Guides);
        var update = Coordinator.UpdateProvidersAsync(CancellationToken.None);

        (await GuideCustomFormats()).Should().Equal("cf-one");

        WriteConfig("recyclarr.yml", Instance("films"));
        await Coordinator.LoadChangesAsync(CancellationToken.None);
        Coordinator.Current.Configuration.InstanceNames.Should().Equal("films");

        WriteConfig("recyclarr.yml", Instance("shows"));
        var latest = await Coordinator.LatestConfigurationAsync(CancellationToken.None);
        latest.InstanceNames.Should().Equal("shows");

        update.IsCompleted.Should().BeFalse();
        stall.SetResult();
        await update;
        (await GuideCustomFormats()).Should().Equal("cf-one", "cf-two");
    }

    [Test]
    public async Task Download_past_its_limit_fails_and_waits_before_retrying()
    {
        await Startup();
        CommitGuide("cf-one", "cf-two");
        _time.Advance(ResourceCoordinator.Ttl);
        _remote.Stall(Guides);
        var update = Coordinator.UpdateProvidersAsync(CancellationToken.None);

        _time.Advance(ResourceCoordinator.DownloadLimit);
        await update.WaitAsync(TimeSpan.FromSeconds(10));
        await Background();

        _remote.Fetches(Guides).Should().Be(2);
        (await GuideCustomFormats()).Should().Equal("cf-one");
    }

    [Test]
    public async Task Failed_fetch_keeps_cached_data_and_waits_before_retrying()
    {
        await Startup();
        _remote.Offline = true;
        _time.Advance(ResourceCoordinator.Ttl);

        await Background();
        _time.Advance(ResourceCoordinator.FetchBackoff - TimeSpan.FromMinutes(1));
        await Background();
        var fetchesDuringBackoff = _remote.Fetches(Guides);
        _time.Advance(TimeSpan.FromMinutes(1));
        await Background();

        fetchesDuringBackoff.Should().Be(2);
        _remote.Fetches(Guides).Should().Be(3);
        (await GuideCustomFormats()).Should().Equal("cf-one");
    }

    [Test]
    public async Task Update_that_breaks_the_configuration_is_reverted()
    {
        AddInstanceUsingInclude("movie-include");
        await Startup();
        CommitTemplates("renamed-include");
        _time.Advance(ResourceCoordinator.Ttl);

        await Background();

        Coordinator.Current.Configuration.InstanceNames.Should().Equal("movies");
        var includes = Paths
            .ResourceDirectory.SubDirectory(Templates)
            .SubDirectory("git")
            .SubDirectory("includes")
            .File("includes.json");
        (await Fs.File.ReadAllTextAsync(includes.FullName)).Should().Contain("movie-include");
    }

    [Test]
    public async Task Breaking_update_without_a_good_mark_keeps_the_current_snapshot()
    {
        AddInstanceUsingInclude("movie-include");
        await Startup();
        var before = Coordinator.Current;
        _remote.ForgetGoodMarks();
        CommitTemplates("renamed-include");
        _time.Advance(ResourceCoordinator.Ttl);

        await Background();

        Coordinator.Current.Should().BeSameAs(before);
    }

    [Test]
    public async Task Sync_run_keeps_its_guide_data_until_it_finishes()
    {
        await Startup();
        CommitGuide("cf-one", "cf-two");
        _time.Advance(ResourceCoordinator.Ttl);
        IReadOnlyList<string> duringRun = [];
        Resolve<ISyncOrchestrator>()
            .RunAsync(default!, default!, default!, default)
            .ReturnsForAnyArgs(async _ =>
            {
                await Background();
                duringRun = await GuideCustomFormats();
                return new SyncRunResult([]);
            });
        var job = Resolve<ISyncJobStore>().CreateManualJob([]);

        await RunSyncJob(job.Id);
        await Background();

        duringRun.Should().Equal("cf-one");
        (await GuideCustomFormats()).Should().Equal("cf-one", "cf-two");
    }

    [Test]
    public async Task Background_worker_refreshes_expired_data()
    {
        // Saved data that expires on the worker's first tick. A second tick could read the data
        // while the update tries to replace it, which would postpone the update.
        await Startup();
        _time.Advance(ResourceCoordinator.Ttl - ResourceRefreshWorker.Interval);
        CommitGuide("cf-one", "cf-two");
        var restarted = Restarted();
        using var worker = new ResourceRefreshWorker(
            Resolve<ILogger>(),
            restarted,
            ServerMode.Persistent,
            _time
        );
        await worker.StartAsync(CancellationToken.None);

        // The worker creates its timer on another thread; one tick needs that timer to exist.
        await _time.NextTimer(ResourceRefreshWorker.Interval);
        (await LoadedStatus(restarted)).Should().Be(ProviderDataStatus.Ready);
        (await GuideCustomFormatCount(restarted)).Should().Be(1);

        var updated = _remote.NextMarkedGood(Guides);
        _time.Advance(ResourceRefreshWorker.Interval);
        await updated;

        (await GuideCustomFormatCount(restarted)).Should().Be(2);
        await worker.StopAsync(CancellationToken.None);
    }

    [Test]
    public async Task Background_worker_keeps_updating_after_a_cancellation_other_than_shutdown()
    {
        await Startup();
        _time.Advance(ResourceCoordinator.Ttl);
        _remote.CancelNextCheckout = true;
        var restarted = Restarted();
        using var worker = new ResourceRefreshWorker(
            Resolve<ILogger>(),
            restarted,
            ServerMode.Persistent,
            _time
        );
        await worker.StartAsync(CancellationToken.None);
        await _time.NextTimer(ResourceRefreshWorker.Interval);
        (await LoadedStatus(restarted)).Should().Be(ProviderDataStatus.Unavailable);

        var fetched = _remote.NextFetch(Guides);
        _time.Advance(ResourceRefreshWorker.Interval);

        await fetched;
        _log.Events.Should()
            .ContainSingle(evt =>
                evt.Level == LogEventLevel.Error
                && evt.MessageTemplate.Text.Contains("refresh failed", StringComparison.Ordinal)
            );
        await worker.StopAsync(CancellationToken.None);
    }

    private async Task RunSyncJob(JobId id)
    {
        await Resolve<SyncJobExecution>()
            .Execute(Substitute.For<IJobExecutionContext>(), new SyncJobInput(id.Value));
    }

    [Test]
    public async Task Startup_leaves_out_an_invalid_instance_and_loads_the_rest()
    {
        WriteConfig(
            "recyclarr.yml",
            Instance("movies") + "\n    include:\n      - template: missing-include\n"
        );
        Fs.AddFile(
            Paths.YamlConfigDirectory.File("extra.yml"),
            new MockFileData(Instance("films"))
        );

        await Startup();

        Coordinator.Current.Configuration.InstanceNames.Should().Equal("films");
        StateOf("movies").Status.Should().Be(InstanceStatus.LeftOut);
    }

    [Test]
    public async Task Left_out_instance_joins_syncs_once_fixed()
    {
        WriteConfig("recyclarr.yml", Instance("movies", apiKey: "''"));
        await Startup();
        WriteConfig("recyclarr.yml", Instance("movies"));

        await Background();

        StateOf("movies").Status.Should().Be(InstanceStatus.Valid);
        Coordinator.Current.Configuration.InstanceNames.Should().Equal("movies");
    }

    [Test]
    public async Task One_edit_applies_each_instance_on_its_own()
    {
        WriteConfig("recyclarr.yml", Instances(("movies", "asdf"), ("films", "''")));
        await Startup();
        WriteConfig("recyclarr.yml", Instances(("movies", "''"), ("films", "asdf")));

        await Background();

        StateOf("films").Status.Should().Be(InstanceStatus.Valid);
        var movies = StateOf("movies");
        movies.Status.Should().Be(InstanceStatus.ChangeRejected);
        movies.Active.Should().NotBeNull();
        Coordinator.Current.Configuration.InstanceNames.Should().BeEquivalentTo("movies", "films");
    }

    [Test]
    public async Task Edit_that_moves_onto_another_base_url_is_rejected()
    {
        WriteConfig("recyclarr.yml", Instances(("movies", "asdf"), ("films", "asdf")));
        await Startup();
        WriteConfig(
            "recyclarr.yml",
            Instances(("movies", "asdf"), ("films", "asdf"))
                .Replace("films:7878", "movies:7878/", StringComparison.Ordinal)
        );

        await Background();

        StateOf("movies").Status.Should().Be(InstanceStatus.Valid);
        var films = StateOf("films");
        films.Status.Should().Be(InstanceStatus.ChangeRejected);
        films.Active!.BaseUrl.Should().Be(new Uri("http://films:7878"));
    }

    [Test]
    public async Task Instances_sharing_a_base_url_at_startup_are_left_out()
    {
        WriteConfig(
            "recyclarr.yml",
            Instances(("movies", "asdf"), ("films", "asdf"))
                .Replace("films:7878", "movies:7878", StringComparison.Ordinal)
        );

        await Startup();

        StateOf("movies").Status.Should().Be(InstanceStatus.LeftOut);
        StateOf("films").Status.Should().Be(InstanceStatus.LeftOut);
    }

    [Test]
    public async Task Unreadable_file_at_startup_loads_the_other_files()
    {
        WriteConfig("recyclarr.yml", InvalidYaml);
        Fs.AddFile(
            Paths.YamlConfigDirectory.File("extra.yml"),
            new MockFileData(Instance("films"))
        );

        await Startup();

        Coordinator.Current.Configuration.InstanceNames.Should().Equal("films");
    }

    [Test]
    public async Task Provider_updates_from_one_check_are_judged_on_their_own()
    {
        AddInstanceUsingInclude("movie-include");
        await Startup();
        CommitGuide("cf-one", "cf-two");
        CommitTemplates("renamed-include");
        _time.Advance(ResourceCoordinator.Ttl);

        await Background();

        (await GuideCustomFormats()).Should().Equal("cf-one", "cf-two");
        StateOf("movies").Status.Should().Be(InstanceStatus.Valid);
        var includes = Paths
            .ResourceDirectory.SubDirectory(Templates)
            .SubDirectory("git")
            .SubDirectory("includes")
            .File("includes.json");
        (await Fs.File.ReadAllTextAsync(includes.FullName)).Should().Contain("movie-include");
    }

    private InstanceState StateOf(string name) =>
        Coordinator.Current.Configuration.Find(name)
        ?? throw new InvalidOperationException($"No state for {name}");

    private static string Instances(params (string Name, string ApiKey)[] instances) =>
        "radarr:\n"
        + string.Concat(
            instances.Select(x =>
                $"  {x.Name}:\n    base_url: http://{x.Name}:7878\n    api_key: {x.ApiKey}\n"
            )
        );

    private void WriteConfig(string fileName, string yaml) =>
        Fs.AddFile(Paths.ConfigDirectory.File(fileName), new MockFileData(yaml));

    private static string Instance(string name, string apiKey = "asdf") => $"""
        radarr:
          {name}:
            base_url: http://{name}:7878
            api_key: {apiKey}
        """;

    private const string InvalidYaml = "radarr: [unclosed";

    private int ErrorCount => _log.Events.Count(e => e.Level == LogEventLevel.Error);

    [Test]
    public async Task Edited_configuration_is_reloaded_without_a_guide_update()
    {
        WriteConfig("recyclarr.yml", Instance("movies"));
        await Startup();
        WriteConfig("recyclarr.yml", Instance("films"));

        await Background();

        Coordinator.Current.Configuration.InstanceNames.Should().Equal("films");
        _remote.Fetches(Guides).Should().Be(1);
    }

    [Test]
    public async Task Unchanged_inputs_are_not_resolved_again()
    {
        WriteConfig("recyclarr.yml", Instance("movies"));
        await Startup();
        var before = Coordinator.Current;
        var events = _log.Events.Count;

        await Background();

        Coordinator.Current.Should().BeSameAs(before);
        _log.Events.Count.Should().Be(events);
    }

    [Test]
    public async Task Invalid_edit_keeps_the_previous_configuration_and_is_logged_once()
    {
        WriteConfig("recyclarr.yml", Instance("movies"));
        await Startup();
        WriteConfig("recyclarr.yml", InvalidYaml);

        await Background();
        var errorsAfterFirstCheck = ErrorCount;
        await Background();

        Coordinator.Current.Configuration.InstanceNames.Should().Equal("movies");
        errorsAfterFirstCheck.Should().BePositive();
        ErrorCount.Should().Be(errorsAfterFirstCheck);
    }

    [Test]
    public async Task Fixed_edit_after_a_rejection_is_loaded()
    {
        WriteConfig("recyclarr.yml", Instance("movies"));
        await Startup();
        WriteConfig("recyclarr.yml", InvalidYaml);
        await Background();
        WriteConfig("recyclarr.yml", Instance("films"));

        await Background();

        Coordinator.Current.Configuration.InstanceNames.Should().Equal("films");
    }

    [Test]
    public async Task Added_and_deleted_config_files_are_reloaded()
    {
        WriteConfig("recyclarr.yml", Instance("movies"));
        await Startup();
        var extra = Paths.YamlConfigDirectory.File("extra.yml");

        Fs.AddFile(extra, new MockFileData(Instance("films")));
        await Background();
        var namesWithExtra = Coordinator.Current.Configuration.InstanceNames;
        extra.Delete();
        await Background();

        namesWithExtra.Should().BeEquivalentTo("movies", "films");
        Coordinator.Current.Configuration.InstanceNames.Should().Equal("movies");
    }

    [Test]
    public async Task Edited_secrets_are_reloaded()
    {
        WriteConfig("secrets.yml", "movies_key: old");
        WriteConfig("recyclarr.yml", Instance("movies", "!secret movies_key"));
        await Startup();
        WriteConfig("secrets.yml", "movies_key: new");

        await Background();

        Coordinator
            .Current.Configuration.Instances.Should()
            .ContainSingle()
            .Which.ApiKey.Should()
            .Be("new");
    }

    [Test]
    public async Task Edited_file_tag_target_is_reloaded()
    {
        WriteConfig("movies.key", "old");
        WriteConfig("recyclarr.yml", Instance("movies", "!file movies.key"));
        await Startup();
        WriteConfig("movies.key", "new");

        await Background();

        Coordinator
            .Current.Configuration.Instances.Should()
            .ContainSingle()
            .Which.ApiKey.Should()
            .Be("new");
    }

    [Test]
    public async Task Edited_local_include_file_is_checked()
    {
        var include = Paths.YamlIncludeDirectory.File("local.yml");
        Fs.AddFile(include, new MockFileData("quality_definition:\n  type: movie\n"));
        WriteConfig(
            "recyclarr.yml",
            Instance("movies") + "\n    include:\n      - config: local.yml\n"
        );
        await Startup();

        Fs.AddFile(include, new MockFileData(InvalidYaml));
        await Background();

        ErrorCount.Should().BePositive();
    }

    [Test]
    public async Task Reload_message_has_no_config_file_scope()
    {
        AddInstanceUsingInclude("movie-include");
        await Startup();
        WriteConfig(
            "recyclarr.yml",
            Instance("films") + "\n    include:\n      - template: movie-include\n"
        );

        await Background();

        _log.Events.Should()
            .ContainSingle(e =>
                e.MessageTemplate.Text.Contains("reloaded", StringComparison.Ordinal)
            )
            .Which.Properties.Should()
            .NotContainKey("Scope");
    }

    [Test]
    public async Task Unreadable_edit_keeps_its_instances_and_does_not_block_a_guide_update()
    {
        AddInstanceUsingInclude("movie-include");
        await Startup();
        CommitTemplates("movie-include", "added-include");
        _time.Advance(ResourceCoordinator.Ttl);
        WriteConfig("recyclarr.yml", InvalidYaml);

        await Background();

        Coordinator.Current.Configuration.InstanceNames.Should().Equal("movies");
        var includes = Paths
            .ResourceDirectory.SubDirectory(Templates)
            .SubDirectory("git")
            .SubDirectory("includes")
            .File("includes.json");
        (await Fs.File.ReadAllTextAsync(includes.FullName)).Should().Contain("added-include");
        _log.Events.Should()
            .NotContain(e =>
                e.Level == LogEventLevel.Warning
                && e.MessageTemplate.Text.Contains("resource provider", StringComparison.Ordinal)
            );
    }

    // Enriches from the log context like the server's logger, so leaked scopes are visible.
    private sealed class RecordingSink : ILogEventSink
    {
        public List<LogEvent> Events { get; } = [];

        public void Emit(LogEvent logEvent) => Events.Add(logEvent);
    }
}

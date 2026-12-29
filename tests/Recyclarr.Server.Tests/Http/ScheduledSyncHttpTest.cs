using System.Diagnostics;
using System.IO.Abstractions;
using System.Net;
using Autofac;
using Microsoft.Extensions.DependencyInjection;
using Recyclarr.Repo;
using Recyclarr.Server.Features.Sync.CreateJob;
using Recyclarr.Server.Features.Sync.GetSchedule;
using Recyclarr.Server.Hosting;
using Recyclarr.Server.Resources;
using Recyclarr.Server.Sync;
using Recyclarr.Server.TestLibrary;
using Recyclarr.Server.Tests.Resources;
using Recyclarr.Server.Tests.Reusable;
using Recyclarr.Sync;
using Recyclarr.VersionControl;
using Refit;
using Serilog.Events;
using GeneratedJobSummary = Recyclarr.Client.V1.SyncJobSummaryResponse;
using ISyncApi = Recyclarr.Client.V1.ISyncApi;

namespace Recyclarr.Server.Tests.Http;

// The scheduler waits on the server's TimeProvider, so advancing fake time fires occurrences. The
// job queue reads the same clock, so a queued job is due as soon as it is created. The fake clock's
// local time zone (UTC unless a test sets it) stands in for the system time zone.
internal sealed class ScheduledSyncHttpTest : ServerHttpFixture
{
    private static readonly DateTimeOffset Start = new(2025, 1, 1, 12, 0, 0, TimeSpan.Zero);
    private static readonly DateTimeOffset Midnight = new(2025, 1, 2, 0, 0, 0, TimeSpan.Zero);

    private readonly TimerObservingTimeProvider _time = new(Start);
    private readonly ScriptedOrchestrator _orchestrator = new();
    private readonly RecordingLogger _log = new();

    protected override void RegisterStubsAndMocks(ContainerBuilder builder)
    {
        builder.RegisterInstance(_log).As<ILogger>();
        builder.RegisterInstance(_time).As<TimeProvider>();
        builder.RegisterInstance(_orchestrator).As<ISyncOrchestrator>();
        builder.Register(_ => ServerMode.Persistent);
    }

    private void AddSettings(string schedule)
    {
        Fs.AddFile(
            Paths.ConfigDirectory.File("settings.yml"),
            new MockFileData($"server:\n  schedule:\n{schedule}")
        );
    }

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

    [Test]
    public async Task Default_schedule_is_daily_at_midnight()
    {
        using var client = CreateClient();

        var schedule = await GetSchedule(client);

        schedule.Enabled.Should().BeTrue();
        schedule.Cron.Should().Be("0 0 * * *");
        schedule.PreviousOccurrence.Should().BeNull();
        schedule.NextOccurrence.Should().Be(Midnight);
    }

    [Test]
    public async Task System_time_zone_applies_to_the_cron_expression()
    {
        _time.SetLocalTimeZone(TimeZoneInfo.FindSystemTimeZoneById("America/Chicago"));
        AddSettings("    cron: 30 6 * * *\n");
        using var client = CreateClient();

        var schedule = await GetSchedule(client);

        schedule.TimeZone.Should().Be("America/Chicago");
        schedule
            .NextOccurrence.Should()
            .Be(new DateTimeOffset(2025, 1, 1, 12, 30, 0, TimeSpan.Zero));
    }

    // Whether an occurrence runs or is skipped is decided when its job is created; running a
    // queued job to completion is covered by the CLI's HTTP tests.
    [Test]
    public async Task Occurrence_while_idle_queues_a_scheduled_job()
    {
        AddInstance();
        using var client = CreateClient();
        (await GetSchedule(client)).NextOccurrence.Should().Be(Midnight);

        await SchedulerWait();
        _time.SetUtcNow(Midnight);
        await SchedulerWait();

        var queued = await TheOnlyScheduledJob(client);
        var job = (await RestService.For<ISyncApi>(client).JobsGet(queued.Id)).Content;
        job?.Status.Should().NotBe(nameof(SyncJobStatus.Skipped));
        job?.ScheduledFor.Should().Be(Midnight);
        var schedule = await GetSchedule(client);
        schedule.PreviousOccurrence.Should().Be(Midnight);
        schedule.NextOccurrence.Should().Be(Midnight.AddDays(1));
    }

    // Operators match logged job ids against the ids the API returns.
    [Test]
    public async Task Queued_job_is_logged_with_the_id_clients_see()
    {
        AddInstance();
        using var client = CreateClient();

        await SchedulerWait();
        _time.SetUtcNow(Midnight);
        await SchedulerWait();
        var queued = await TheOnlyScheduledJob(client);

        _log.Events.Should()
            .ContainSingle(evt =>
                evt.MessageTemplate.Text.Contains("queued as job", StringComparison.Ordinal)
            )
            .Which.Properties["JobId"]
            .Should()
            .BeOfType<ScalarValue>()
            .Which.Value?.ToString()
            .Should()
            .Be(queued.Id.ToString());
    }

    [Test]
    public async Task Scheduled_job_runs_in_its_own_trace_without_links()
    {
        using var spans = new RecordedSpans();
        AddInstance();
        using var client = CreateClient();

        await SchedulerWait();
        _time.SetUtcNow(Midnight);
        await SchedulerWait();
        var scheduled = await TheOnlyScheduledJob(client);
        await FirstJobFinished(client);

        var span = spans.ForJob(scheduled.Id);
        span.ParentSpanId.Should().Be(default(ActivitySpanId));
        span.Links.Should().BeEmpty();
        span.GetTagItem("recyclarr.sync.job.trigger").Should().Be("scheduled");
    }

    [Test]
    public async Task Occurrence_during_an_active_job_is_skipped()
    {
        AddInstance();
        using var client = CreateClient();
        var active = Services.GetRequiredService<ISyncJobStore>().CreateManualJob(["movies"]);

        await SchedulerWait();
        _time.SetUtcNow(Midnight);
        await SchedulerWait();
        var skipped = await TheOnlyScheduledJob(client);
        var job = await RestService.For<ISyncApi>(client).JobsGet(skipped.Id);

        job.Content?.Status.Should().Be(nameof(SyncJobStatus.Skipped));
        job.Content?.ScheduledFor.Should().Be(Midnight);
        job.Content?.SkippedBecause?.JobId.Should().Be(active.Id.Value);
    }

    [Test]
    public async Task Clock_jump_past_several_occurrences_creates_one_job()
    {
        AddInstance();
        using var client = CreateClient();

        await SchedulerWait();
        _time.Advance(TimeSpan.FromDays(3));
        await SchedulerWait();

        (await ListScheduledJobs(client)).Should().ContainSingle();
        (await GetSchedule(client)).NextOccurrence.Should().Be(Midnight.AddDays(3));
    }

    [Test]
    public async Task Occurrence_skips_disabled_instances()
    {
        Fs.AddFile(
            Paths.ConfigDirectory.File("recyclarr.yml"),
            new MockFileData(
                """
                radarr:
                  movies:
                    base_url: http://localhost:7878
                    api_key: asdf
                  movies-test:
                    base_url: http://localhost:7879
                    api_key: asdf
                    enabled: false
                """
            )
        );
        using var client = CreateClient();

        await SchedulerWait();
        _time.SetUtcNow(Midnight);
        await SchedulerWait();

        var queued = await TheOnlyScheduledJob(client);
        var job = (await RestService.For<ISyncApi>(client).JobsGet(queued.Id)).Content;
        job.Should().NotBeNull();
        job.Progress.Select(x => x.Name).Should().Equal("movies");
    }

    [Test]
    public async Task Occurrence_includes_an_instance_added_to_yaml_before_it()
    {
        AddInstance();
        using var client = CreateClient();
        Fs.AddFile(
            Paths.YamlConfigDirectory.File("added.yml"),
            new MockFileData(
                """
                radarr:
                  added:
                    base_url: http://added:7878
                    api_key: asdf
                """
            )
        );

        await SchedulerWait();
        _time.SetUtcNow(Midnight);
        await SchedulerWait();

        var queued = await TheOnlyScheduledJob(client);
        var job = (await RestService.For<ISyncApi>(client).JobsGet(queued.Id)).Content;
        job.Should().NotBeNull();
        job.Progress.Select(x => x.Name).Should().BeEquivalentTo("movies", "added");
    }

    [Test]
    public async Task Occurrence_with_every_instance_disabled_creates_no_job()
    {
        Fs.AddFile(
            Paths.ConfigDirectory.File("recyclarr.yml"),
            new MockFileData(
                """
                radarr:
                  movies:
                    base_url: http://localhost:7878
                    api_key: asdf
                    enabled: false
                """
            )
        );
        using var client = CreateClient();

        await SchedulerWait();
        _time.SetUtcNow(Midnight);
        await SchedulerWait();

        (await ListScheduledJobs(client)).Should().BeEmpty();
        _log.Events.Should()
            .ContainSingle(evt =>
                evt.Level == LogEventLevel.Warning
                && evt.MessageTemplate.Text.Contains(
                    "no instances are enabled",
                    StringComparison.Ordinal
                )
            );
    }

    // The occurrence comes due before the loading time limit passes.
    [Test]
    public async Task Occurrence_while_provider_data_loads_runs_afterwards()
    {
        var remote = UseFakeRemote();
        var stall = remote.Stall("trash-guides");
        DoNotWaitForProviderData();
        AddSettings("    cron: 1 12 * * *\n");
        AddInstance();
        using var client = CreateClient();

        _time.Advance(TimeSpan.FromMinutes(1));
        (await ListScheduledJobs(client)).Should().BeEmpty();
        stall.SetResult();
        await SchedulerWait();

        (await TheOnlyScheduledJob(client)).Should().NotBeNull();
    }

    [Test]
    public async Task Occurrence_without_provider_data_creates_no_job()
    {
        UseFakeRemote().Offline = true;
        AddInstance();
        using var client = CreateClient();

        await SchedulerWait();
        _time.SetUtcNow(Midnight);
        await SchedulerWait();

        (await ListScheduledJobs(client)).Should().BeEmpty();
        _log.Events.Should()
            .ContainSingle(evt =>
                evt.Level == LogEventLevel.Warning
                && evt.MessageTemplate.Text.Contains(
                    "provider data is unavailable",
                    StringComparison.Ordinal
                )
            );
    }

    [Test]
    public async Task Schedule_continues_after_a_cancellation_other_than_shutdown()
    {
        ConfigureServer(b =>
            b.RegisterDecorator<ISyncJobStore>((_, _, store) => new CancelsFirstOccurrence(store))
        );
        AddInstance();
        using var client = CreateClient();

        await SchedulerWait();
        _time.SetUtcNow(Midnight);
        await SchedulerWait();
        _time.SetUtcNow(Midnight.AddDays(1));
        await SchedulerWait();

        var queued = await TheOnlyScheduledJob(client);
        var job = (await RestService.For<ISyncApi>(client).JobsGet(queued.Id)).Content;
        job.Should().NotBeNull();
        job.ScheduledFor.Should().Be(Midnight.AddDays(1));
        _log.Events.Should()
            .ContainSingle(evt =>
                evt.Level == LogEventLevel.Error
                && evt.MessageTemplate.Text.Contains("failed to start", StringComparison.Ordinal)
            );
    }

    private FakeGitRemote UseFakeRemote()
    {
        var remote = new FakeGitRemote(Fs);
        remote.Commit(
            "trash-guides",
            new Dictionary<string, string> { ["metadata.json"] = """{ "json_paths": {} }""" }
        );
        ConfigureServer(b =>
        {
            b.RegisterInstance(remote).As<IRepoUpdater>().AsSelf();
            b.RegisterType<FakeGitRemote.Repository>().As<IGitRepository>();
        });
        return remote;
    }

    // A disabled schedule never starts the scheduler loop (decided during host startup), so no
    // amount of elapsed time can create a job and the test need not wait for one.
    [Test]
    public async Task Disabled_schedule_creates_no_jobs()
    {
        AddSettings("    enabled: false\n");
        AddInstance();
        using var client = CreateClient();

        var schedule = await GetSchedule(client);

        schedule.Enabled.Should().BeFalse();
        schedule.NextOccurrence.Should().BeNull();
        (await ListScheduledJobs(client)).Should().BeEmpty();
    }

    [Test]
    public async Task Ephemeral_server_never_schedules()
    {
        ConfigureServer(b => b.Register(_ => ServerMode.Ephemeral));
        AddInstance();
        using var client = CreateClient();

        var schedule = await GetSchedule(client);

        schedule.Enabled.Should().BeFalse();
        (await ListScheduledJobs(client)).Should().BeEmpty();
    }

    private static async Task<SyncScheduleResponse> GetSchedule(HttpClient client)
    {
        var schedule = await client.GetFromJsonAsync<SyncScheduleResponse>(
            new Uri("/api/v1/sync/schedule", UriKind.Relative)
        );
        return schedule!;
    }

    private static async Task<IReadOnlyList<GeneratedJobSummary>> ListScheduledJobs(
        HttpClient client
    )
    {
        var response = await RestService
            .For<ISyncApi>(client)
            .JobsGet(status: null, trigger: "scheduled");
        response.Content.Should().NotBeNull();
        return response.Content.Jobs;
    }

    /// <summary>
    /// Completes when the scheduler next waits on fake time (a one-shot delay). Moving the clock
    /// before the first wait would let the scheduler size that wait from the moved clock and miss
    /// the occurrence. Each occurrence is handled before the next wait, so awaiting a wait after
    /// moving the clock proves the occurrence's job exists.
    /// </summary>
    private Task SchedulerWait() =>
        _time.NextTimer(Timeout.InfiniteTimeSpan, dueAfter: ResourceCoordinator.DownloadLimit);

    // The queue finishes one job before it starts the next, so a later manual job starting proves
    // the scheduled job (the first run) has finished.
    private async Task FirstJobFinished(HttpClient client)
    {
        var response = await client.PostAsJsonAsync(
            new Uri("/api/v1/sync/jobs", UriKind.Relative),
            new CreateSyncJobRequest { Instances = ["movies"] }
        );
        response.StatusCode.Should().Be(HttpStatusCode.Accepted);
        await _orchestrator.Started(2);
    }

    private static async Task<GeneratedJobSummary> TheOnlyScheduledJob(HttpClient client) =>
        (await ListScheduledJobs(client)).Should().ContainSingle().Subject;

    // Reports a cancellation nobody requested for the first occurrence; otherwise the real store.
    private sealed class CancelsFirstOccurrence(ISyncJobStore store) : ISyncJobStore
    {
        private bool _cancelled;

        public SyncJob CreateScheduled(
            ServerSyncSettings request,
            IReadOnlyList<string> instanceNames,
            DateTimeOffset scheduledFor
        )
        {
            if (!_cancelled)
            {
                _cancelled = true;
                throw new OperationCanceledException();
            }

            return store.CreateScheduled(request, instanceNames, scheduledFor);
        }

        public SyncJob Create(
            ServerSyncSettings request,
            IReadOnlyList<string> instanceNames,
            string? traceParent
        ) => store.Create(request, instanceNames, traceParent);

        public SyncJob? Get(JobId id) => store.Get(id);

        public IReadOnlyList<SyncJobSummary> GetAll(
            SyncJobStatus? status,
            SyncJobTrigger? trigger
        ) => store.GetAll(status, trigger);

        public DateTimeOffset? LatestScheduledOccurrence() => store.LatestScheduledOccurrence();

        public void Update(JobId id, Action<SyncJob> mutate) => store.Update(id, mutate);

        public void InterruptActive() => store.InterruptActive();

        public IReadOnlyDictionary<string, InstanceSyncState> SyncStates() => store.SyncStates();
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
}

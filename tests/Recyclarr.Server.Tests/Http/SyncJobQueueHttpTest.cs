using System.Collections.Concurrent;
using System.IO.Abstractions;
using System.Net;
using Autofac;
using Microsoft.Extensions.DependencyInjection;
using Quartz;
using Recyclarr.Config.Models;
using Recyclarr.Server.Features.Sync.CreateJob;
using Recyclarr.Server.Sync;
using Recyclarr.Server.TestLibrary;
using Recyclarr.Sync;
using Recyclarr.Sync.Results;
using Refit;
using ISyncApi = Recyclarr.Client.V1.ISyncApi;

namespace Recyclarr.Server.Tests.Http;

// Exercises the job queue through the API: jobs created over HTTP run through the real Quartz
// scheduler, with only the sync engine stubbed.
internal sealed class SyncJobQueueHttpTest : ServerHttpFixture
{
    private readonly BlockingOrchestrator _orchestrator = new();

    protected override void RegisterStubsAndMocks(ContainerBuilder builder)
    {
        builder.RegisterInstance(_orchestrator).As<ISyncOrchestrator>();
    }

    [Before(Test)]
    public void SetUp()
    {
        Fs.AddFile(
            Paths.ConfigDirectory.File("recyclarr.yml"),
            new MockFileData(
                """
                radarr:
                  first:
                    base_url: http://first:7878
                    api_key: asdf
                  second:
                    base_url: http://second:7878
                    api_key: asdf
                  third:
                    base_url: http://third:7878
                    api_key: asdf
                """
            )
        );
    }

    // The overlap check catches a parallel queue only when a later job starts before the release;
    // without a real-time wait it cannot prove that no overlap could ever happen.
    [Test]
    public async Task Jobs_run_one_at_a_time_in_creation_order()
    {
        using var client = CreateClient();

        await CreateJob(client, "first");
        await _orchestrator.Started("first");
        await CreateJob(client, "second");
        await CreateJob(client, "third");
        _orchestrator.ReleaseAll();
        await _orchestrator.Started("third");

        _orchestrator.RunOrder.Should().Equal("first", "second", "third");
        _orchestrator.MaxConcurrentRuns.Should().Be(1);
    }

    // A running sync holds guide data, which once kept edits from loading until it finished.
    [Test]
    public async Task Request_during_a_running_sync_can_name_an_instance_added_to_yaml()
    {
        using var client = CreateClient();
        await CreateJob(client, "first");
        await _orchestrator.Started("first");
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

        await CreateJob(client, "added");
        _orchestrator.ReleaseAll();
        await _orchestrator.Started("added");

        _orchestrator.RunOrder.Should().Equal("first", "added");
    }

    [Test]
    public async Task Job_that_cannot_be_queued_fails()
    {
        using var client = CreateClient();
        var scheduler = Services.GetRequiredService<IScheduler>();
        await SchedulerStarted(scheduler);
        await scheduler.Shutdown();

        var id = await CreateJob(client, "first");

        var job = (await RestService.For<ISyncApi>(client).JobsGet(id)).Content;
        job?.Status.Should().Be(nameof(SyncJobStatus.Failed));
    }

    // The Quartz hosted service starts the scheduler in the background once the host has started.
    // A start still in progress sets the scheduler running after a shutdown completes, so a
    // shutdown issued before the start finishes can leave a scheduler that accepts jobs but never
    // runs them. The listener is added before the status check so a start that finishes in between
    // is not missed.
    private static Task SchedulerStarted(IScheduler scheduler)
    {
        var listener = new StartedListener();
        scheduler.ListenerManager.AddSchedulerListener(listener);
        if (scheduler.Status == SchedulerStatus.Running)
        {
            return Task.CompletedTask;
        }

        return listener.Started.WaitAsync(TimeSpan.FromSeconds(10));
    }

    private sealed class StartedListener : ISchedulerListener
    {
        private readonly TaskCompletionSource _started = new(
            TaskCreationOptions.RunContinuationsAsynchronously
        );

        public Task Started => _started.Task;

        public ValueTask SchedulerStarted(IScheduler scheduler, CancellationToken ct = default)
        {
            _started.TrySetResult();
            return default;
        }
    }

    private static async Task<Guid> CreateJob(HttpClient client, string instance)
    {
        var response = await client.PostAsJsonAsync(
            new Uri("/api/v1/sync/jobs", UriKind.Relative),
            new CreateSyncJobRequest { Instances = [instance] }
        );
        response.StatusCode.Should().Be(HttpStatusCode.Accepted);
        var created = await response.Content.ReadFromJsonAsync<CreateSyncJobResponse>();
        return created!.Id;
    }

    // Holds every run until released, recording which instance each run synced and how many runs
    // overlapped.
    private sealed class BlockingOrchestrator : ISyncOrchestrator
    {
        private readonly TaskCompletionSource _release = new(
            TaskCreationOptions.RunContinuationsAsynchronously
        );
        private readonly ConcurrentDictionary<string, TaskCompletionSource> _started = [];
        private readonly ConcurrentQueue<string> _runOrder = [];
        private int _running;
        private int _maxRunning;

        public IReadOnlyCollection<string> RunOrder => _runOrder;
        public int MaxConcurrentRuns => _maxRunning;

        public Task Started(string instance) =>
            Signal(instance).Task.WaitAsync(TimeSpan.FromSeconds(10));

        public void ReleaseAll() => _release.TrySetResult();

        public async Task<SyncRunResult> RunAsync(
            IReadOnlyList<IServiceConfiguration> configs,
            ISyncSettings settings,
            IInstanceSyncProgress progress,
            CancellationToken ct
        )
        {
            var running = Interlocked.Increment(ref _running);
            InterlockedMax(ref _maxRunning, running);
            var instance = configs.Single().InstanceName;
            _runOrder.Enqueue(instance);
            Signal(instance).TrySetResult();
            try
            {
                await _release.Task.WaitAsync(ct);
                return new SyncRunResult([]);
            }
            finally
            {
                Interlocked.Decrement(ref _running);
            }
        }

        private TaskCompletionSource Signal(string instance) =>
            _started.GetOrAdd(instance, _ => new TaskCompletionSource(
                TaskCreationOptions.RunContinuationsAsynchronously
            ));

        private static void InterlockedMax(ref int target, int value)
        {
            var current = Volatile.Read(ref target);
            while (value > current)
            {
                var previous = Interlocked.CompareExchange(ref target, value, current);
                if (previous == current)
                {
                    return;
                }

                current = previous;
            }
        }
    }
}

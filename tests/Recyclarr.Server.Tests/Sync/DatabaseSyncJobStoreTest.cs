using System.Data.Common;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Recyclarr.Server.Persistence;
using Recyclarr.Server.Sync;
using Recyclarr.Server.Sync.Progress;
using Recyclarr.Server.Tests.Reusable;

namespace Recyclarr.Server.Tests.Sync;

// Runs against a real (in-memory) SQLite database through the production store.
internal sealed class DatabaseSyncJobStoreTest : ServerIntegrationFixture
{
    private static readonly ServerSyncSettings Settings = new(null, [], Preview: false);
    private static readonly DateTimeOffset Occurrence = new(2026, 10, 5, 0, 0, 0, TimeSpan.Zero);

    [Test]
    public void Scheduled_occurrence_without_active_jobs_is_pending()
    {
        var store = Resolve<ISyncJobStore>();

        var job = store.CreateScheduled(Settings, ["movies"], Occurrence);

        job.Status.Should().Be(SyncJobStatus.Pending);
        job.Trigger.Should().Be(SyncJobTrigger.Scheduled);
        job.ScheduledFor.Should().Be(Occurrence);
        job.SkippedBy.Should().BeNull();
    }

    [Test]
    public void Manual_job_keeps_the_trace_context_of_its_request()
    {
        var store = Resolve<ISyncJobStore>();
        const string traceParent = "00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01";

        var manual = store.Create(Settings, ["movies"], traceParent);
        var scheduled = store.CreateScheduled(Settings, ["movies"], Occurrence);

        store.Get(manual.Id)?.TraceParent.Should().Be(traceParent);
        store.Get(scheduled.Id)?.TraceParent.Should().BeNull();
    }

    [Test]
    [Arguments(SyncJobStatus.Pending)]
    [Arguments(SyncJobStatus.Running)]
    public void Scheduled_occurrence_during_an_active_job_is_skipped(SyncJobStatus activeStatus)
    {
        var store = Resolve<ISyncJobStore>();
        var active = store.CreateManualJob(["movies"]);
        store.Update(active.Id, job => job.Status = activeStatus);

        var skipped = store.CreateScheduled(Settings, ["movies"], Occurrence);

        skipped.Status.Should().Be(SyncJobStatus.Skipped);
        skipped.SkippedBy.Should().Be(active.Id);
        skipped.FinishedAt.Should().NotBeNull();
        skipped
            .Progress.Instances.Should()
            .ContainSingle()
            .Which.Status.Should()
            .Be(InstanceProgressStatus.NotRun);
    }

    [Test]
    public void Scheduled_occurrence_after_jobs_finish_is_pending()
    {
        var store = Resolve<ISyncJobStore>();
        Finish(store, store.CreateManualJob([]).Id, SyncJobStatus.Succeeded);

        store.CreateScheduled(Settings, [], Occurrence).Status.Should().Be(SyncJobStatus.Pending);
    }

    [Test]
    public async Task Concurrent_occurrences_admit_exactly_one_job()
    {
        var store = Resolve<ISyncJobStore>();

        var jobs = await Task.WhenAll(
            Enumerable
                .Range(0, 20)
                .Select(_ => Task.Run(() => store.CreateScheduled(Settings, [], Occurrence)))
        );

        jobs.Should().ContainSingle(job => job.Status == SyncJobStatus.Pending);
        jobs.Where(job => job.Status != SyncJobStatus.Pending)
            .Should()
            .AllSatisfy(job => job.Status.Should().Be(SyncJobStatus.Skipped));
    }

    [Test]
    [Arguments(SyncJobStatus.Pending, SyncJobStatus.Running)]
    [Arguments(SyncJobStatus.Pending, SyncJobStatus.Interrupted)]
    [Arguments(SyncJobStatus.Running, SyncJobStatus.Succeeded)]
    [Arguments(SyncJobStatus.Running, SyncJobStatus.Partial)]
    [Arguments(SyncJobStatus.Running, SyncJobStatus.Failed)]
    [Arguments(SyncJobStatus.Running, SyncJobStatus.Interrupted)]
    public void Allowed_transition_is_persisted(SyncJobStatus from, SyncJobStatus to)
    {
        var store = Resolve<ISyncJobStore>();
        var job = store.CreateManualJob([]);
        Reach(store, job.Id, from);

        store.Update(job.Id, x => x.Status = to);

        store.Get(job.Id)?.Status.Should().Be(to);
    }

    [Test]
    [Arguments(SyncJobStatus.Pending, SyncJobStatus.Succeeded)]
    [Arguments(SyncJobStatus.Pending, SyncJobStatus.Failed)]
    [Arguments(SyncJobStatus.Pending, SyncJobStatus.Skipped)]
    [Arguments(SyncJobStatus.Running, SyncJobStatus.Pending)]
    [Arguments(SyncJobStatus.Running, SyncJobStatus.Skipped)]
    public void Rejected_transition_throws_and_persists_nothing(
        SyncJobStatus from,
        SyncJobStatus to
    )
    {
        var store = Resolve<ISyncJobStore>();
        var job = store.CreateManualJob([]);
        Reach(store, job.Id, from);

        var act = () => store.Update(job.Id, x => x.Status = to);

        act.Should().Throw<InvalidOperationException>();
        store.Get(job.Id)?.Status.Should().Be(from);
    }

    [Test]
    [Arguments(SyncJobStatus.Succeeded)]
    [Arguments(SyncJobStatus.Interrupted)]
    public void Terminal_job_is_never_mutated(SyncJobStatus terminal)
    {
        var store = Resolve<ISyncJobStore>();
        var job = store.CreateManualJob(["movies"]);
        Finish(store, job.Id, terminal);

        store.Update(job.Id, x => x.Status = SyncJobStatus.Running);

        store.Get(job.Id)?.Status.Should().Be(terminal);
    }

    [Test]
    public void Skipped_job_is_never_mutated()
    {
        var store = Resolve<ISyncJobStore>();
        store.CreateManualJob([]);
        var skipped = store.CreateScheduled(Settings, [], Occurrence);

        store.Update(skipped.Id, x => x.Status = SyncJobStatus.Running);

        store.Get(skipped.Id)?.Status.Should().Be(SyncJobStatus.Skipped);
    }

    [Test]
    public void Interrupting_stops_active_jobs_and_leaves_finished_jobs_alone()
    {
        var store = Resolve<ISyncJobStore>();
        var pending = store.CreateManualJob(["waiting"]);
        var running = store.CreateManualJob(["running"]);
        store.Update(running.Id, job =>
        {
            job.Status = SyncJobStatus.Running;
            job.Progress = job.Progress.Start("running");
        });
        var finished = store.CreateManualJob([]);
        Finish(store, finished.Id, SyncJobStatus.Succeeded);

        store.InterruptActive();

        store.Get(pending.Id)?.Status.Should().Be(SyncJobStatus.Interrupted);
        store
            .Get(pending.Id)
            ?.Progress.Instances.Should()
            .ContainSingle()
            .Which.Status.Should()
            .Be(InstanceProgressStatus.NotRun);
        store
            .Get(running.Id)
            ?.Progress.Instances.Should()
            .ContainSingle()
            .Which.Status.Should()
            .Be(InstanceProgressStatus.Interrupted);
        store.Get(finished.Id)?.Status.Should().Be(SyncJobStatus.Succeeded);
    }

    [Test]
    public void Retention_evicts_oldest_terminal_jobs_but_never_active_ones()
    {
        var store = Resolve<ISyncJobStore>();
        var active = store.CreateManualJob([]);
        var terminal = Enumerable
            .Range(0, 51)
            .Select(_ =>
            {
                var job = store.CreateManualJob([]);
                Finish(store, job.Id, SyncJobStatus.Succeeded);
                return job.Id;
            })
            .ToList();

        store.Get(active.Id).Should().NotBeNull();
        store.Get(terminal[0]).Should().BeNull();
        store.GetAll(SyncJobStatus.Succeeded, null).Should().HaveCount(50);
    }

    [Test]
    public void Jobs_are_listed_oldest_first_and_filtered_by_trigger()
    {
        var store = Resolve<ISyncJobStore>();
        var manual = store.CreateManualJob([]);
        var scheduled = store.CreateScheduled(Settings, [], Occurrence);

        store.GetAll(null, null).Select(x => x.Id).Should().Equal(manual.Id, scheduled.Id);
        store.GetAll(null, SyncJobTrigger.Scheduled).Select(x => x.Id).Should().Equal(scheduled.Id);
    }

    // The in-memory database (ephemeral servers, tests) locks each table separately. A job read
    // must hold no table while it waits for another, or it deadlocks with a running job's progress
    // update until the busy timeout ends, and the read fails.
    [Test]
    public async Task Reading_a_job_blocks_no_table_while_it_waits_for_an_update()
    {
        using var database = ServerDatabase.InMemory();
        var job = CreateJob(database);
        var progressRead = new ProgressReadSignal();
        var factory = new InterceptedFactory(database, progressRead);
        var store = new DatabaseSyncJobStore(
            factory,
            new DatabaseInstanceStore(factory, Substitute.For<ILogger>()),
            TimeProvider.System
        );

        // A progress update in flight: it has written the progress table and will write the jobs
        // table next. Its short timeout turns a deadlock into a quick failure.
        await using var updater = DatabaseContextFactory.Server(database).CreateDbContext();
        updater.Database.SetCommandTimeout(1);
        await using var update = await updater.Database.BeginTransactionAsync();
        await updater.Database.ExecuteSqlAsync($"UPDATE SyncJobInstances SET Status = Status");

        var read = Task.Run(() => store.Get(job.Id));
        await progressRead.Started.WaitAsync(TimeSpan.FromSeconds(10));
        var updateFinished = await TryFinishUpdate(updater);
        await update.CommitAsync();

        (await read).Should().NotBeNull();
        updateFinished.Should().BeTrue();
    }

    private static async Task<bool> TryFinishUpdate(ServerDbContext updater)
    {
        try
        {
            await updater.Database.ExecuteSqlAsync($"UPDATE SyncJobs SET Status = Status");
            return true;
        }
        catch (SqliteException)
        {
            return false;
        }
    }

    private static SyncJob CreateJob(ServerDatabase database)
    {
        var factory = DatabaseContextFactory.Server(database);
        using (var db = factory.CreateDbContext())
        {
            db.Database.Migrate();
        }

        var store = new DatabaseSyncJobStore(
            factory,
            new DatabaseInstanceStore(factory, Substitute.For<ILogger>()),
            TimeProvider.System
        );
        return store.CreateManualJob(["first", "second"]);
    }

    // Moves a new (Pending) job to an active status through allowed transitions.
    private static void Reach(ISyncJobStore store, JobId id, SyncJobStatus active)
    {
        if (active == SyncJobStatus.Running)
        {
            store.Update(id, x => x.Status = SyncJobStatus.Running);
        }
    }

    // Moves a new (Pending) job to a terminal status through allowed transitions.
    private static void Finish(ISyncJobStore store, JobId id, SyncJobStatus terminal)
    {
        store.Update(id, x => x.Status = SyncJobStatus.Running);
        store.Update(id, x => x.Status = terminal);
    }

    private sealed class InterceptedFactory(ServerDatabase database, IInterceptor interceptor)
        : IDbContextFactory<ServerDbContext>
    {
        public ServerDbContext CreateDbContext()
        {
            var options = new DbContextOptionsBuilder<ServerDbContext>();
            database.Configure(options, ServerDbContext.MigrationsHistoryTable);
            return new ServerDbContext(options.AddInterceptors(interceptor).Options);
        }
    }

    // Signals when a command that reads job progress is about to run, which is when a read that
    // splits into several queries already holds the jobs table.
    private sealed class ProgressReadSignal : DbCommandInterceptor
    {
        private readonly TaskCompletionSource _started = new(
            TaskCreationOptions.RunContinuationsAsynchronously
        );

        public Task Started => _started.Task;

        public override InterceptionResult<DbDataReader> ReaderExecuting(
            DbCommand command,
            CommandEventData eventData,
            InterceptionResult<DbDataReader> result
        )
        {
            if (command.CommandText.Contains("SyncJobInstances", StringComparison.Ordinal))
            {
                _started.TrySetResult();
            }

            return result;
        }
    }
}

using Microsoft.EntityFrameworkCore;
using Recyclarr.Server.Features.Sync.GetResults;
using Recyclarr.Server.Instances;
using Recyclarr.Server.Sync;
using Recyclarr.Server.Sync.Progress;

namespace Recyclarr.Server.Persistence;

internal sealed class DatabaseSyncJobStore(
    IDbContextFactory<ServerDbContext> dbFactory,
    IInstanceRegistry instances,
    TimeProvider time
) : ISyncJobStore
{
    private const int MaxTerminalJobs = 50;

    // Serializes read-modify-write cycles; the database is local to this process.
    private readonly Lock _gate = new();

    public SyncJob Create(
        ServerSyncSettings request,
        IReadOnlyList<string> instanceNames,
        string? traceParent
    )
    {
        lock (_gate)
        {
            using var db = dbFactory.CreateDbContext();
            var job = NewJob(
                request,
                instanceNames,
                SyncJobTrigger.Manual,
                scheduledFor: null,
                skippedBy: null,
                traceParent
            );
            db.SyncJobs.Add(SyncJobRecordMapper.ToRecord(job, InstanceIds(job)));
            db.SaveChanges();
            return job;
        }
    }

    public SyncJob CreateScheduled(
        ServerSyncSettings request,
        IReadOnlyList<string> instanceNames,
        DateTimeOffset scheduledFor
    )
    {
        lock (_gate)
        {
            using var db = dbFactory.CreateDbContext();
            var active = db
                .SyncJobs.Where(x =>
                    x.Status == SyncJobStatus.Pending || x.Status == SyncJobStatus.Running
                )
                .OrderBy(x => x.CreatedAt)
                .ThenBy(x => x.Id)
                .Select(x => (Guid?)x.Id)
                .FirstOrDefault();

            var job = NewJob(
                request,
                instanceNames,
                SyncJobTrigger.Scheduled,
                scheduledFor,
                skippedBy: active is { } activeId ? new JobId { Value = activeId } : null,
                traceParent: null
            );

            if (job.SkippedBy is not null)
            {
                job.Status = SyncJobStatus.Skipped;
                job.FinishedAt = job.CreatedAt;
                job.Progress = job.Progress.Stop();
            }

            db.SyncJobs.Add(SyncJobRecordMapper.ToRecord(job, InstanceIds(job)));
            SaveWithEviction(db);
            return job;
        }
    }

    public SyncJob? Get(JobId id)
    {
        using var db = dbFactory.CreateDbContext();
        var record = db.SyncJobs.AsNoTracking().FirstOrDefault(x => x.Id == id.Value);
        return record is null ? null : SyncJobRecordMapper.ToJob(record);
    }

    public IReadOnlyList<SyncJobSummary> GetAll(SyncJobStatus? status, SyncJobTrigger? trigger)
    {
        using var db = dbFactory.CreateDbContext();
        IQueryable<SyncJobRecord> query = db.SyncJobs;

        if (status is not null)
        {
            query = query.Where(x => x.Status == status);
        }

        if (trigger is not null)
        {
            query = query.Where(x => x.Trigger == trigger);
        }

        return query
            .OrderBy(x => x.CreatedAt)
            .ThenBy(x => x.Id)
            .Select(x => new SyncJobSummary(
                new JobId { Value = x.Id },
                x.Status,
                x.Trigger,
                x.CreatedAt,
                x.Preview,
                x.Progress.OrderBy(p => p.Ordinal)
                    .Select(p => new SyncJobSummaryInstance(
                        p.Instance!.Name,
                        p.Status,
                        StoredOutcomeCounts(p.ErrorCount, p.WarningCount, p.InfoCount)
                    ))
                    .ToList()
            ))
            .ToList();
    }

    public DateTimeOffset? LatestScheduledOccurrence()
    {
        using var db = dbFactory.CreateDbContext();
        return db
            .SyncJobs.Where(x => x.Trigger == SyncJobTrigger.Scheduled)
            .OrderByDescending(x => x.ScheduledFor)
            .Select(x => x.ScheduledFor)
            .FirstOrDefault();
    }

    public void Update(JobId id, Action<SyncJob> mutate)
    {
        lock (_gate)
        {
            using var db = dbFactory.CreateDbContext();
            var record = db.SyncJobs.FirstOrDefault(x => x.Id == id.Value);
            if (record is null || record.Status.IsTerminal())
            {
                return;
            }

            var job = SyncJobRecordMapper.ToJob(record);
            mutate(job);
            if (!record.Status.CanTransitionTo(job.Status))
            {
                throw new InvalidOperationException(
                    $"Sync job {id.Value} cannot move from {record.Status} to {job.Status}"
                );
            }

            SyncJobRecordMapper.Apply(job, record);
            SaveWithEviction(db);
        }
    }

    public void InterruptActive()
    {
        lock (_gate)
        {
            using var db = dbFactory.CreateDbContext();
            var records = db
                .SyncJobs.Where(x =>
                    x.Status == SyncJobStatus.Pending || x.Status == SyncJobStatus.Running
                )
                .ToList();

            var now = time.GetUtcNow();
            foreach (var record in records)
            {
                var job = SyncJobRecordMapper.ToJob(record);
                job.Progress = job.Progress.Stop();
                job.Status = SyncJobStatus.Interrupted;
                job.FinishedAt = now;
                SyncJobRecordMapper.Apply(job, record);
            }

            SaveWithEviction(db);
        }
    }

    private SyncJob NewJob(
        ServerSyncSettings request,
        IReadOnlyList<string> instanceNames,
        SyncJobTrigger trigger,
        DateTimeOffset? scheduledFor,
        JobId? skippedBy,
        string? traceParent
    ) =>
        new()
        {
            Id = JobId.New(),
            Trigger = trigger,
            Request = request,
            CreatedAt = time.GetUtcNow(),
            ScheduledFor = scheduledFor,
            SkippedBy = skippedBy,
            TraceParent = traceParent,
            Status = SyncJobStatus.Pending,
            Progress = new ProgressSnapshot(instanceNames),
        };

    // Retention keeps at most MaxTerminalJobs finished jobs, so every candidate row is read in one
    // query and the active and latest job per instance are chosen in memory.
    public IReadOnlyDictionary<string, InstanceSyncState> SyncStates()
    {
        using var db = dbFactory.CreateDbContext();
        var rows = db
            .SyncJobInstances.AsNoTracking()
            .Where(x =>
                x.Job!.Status == SyncJobStatus.Pending
                || x.Job.Status == SyncJobStatus.Running
                || (
                    x.Job.FinishedAt != null
                    && (
                        x.Status == InstanceProgressStatus.Succeeded
                        || x.Status == InstanceProgressStatus.Partial
                        || x.Status == InstanceProgressStatus.Failed
                    )
                )
            )
            .Select(x => new SyncStateRow(
                x.Instance!.Name,
                x.JobId,
                x.Job!.Status,
                x.Job.CreatedAt,
                x.Job.FinishedAt,
                x.Status,
                x.ResultJson,
                StoredOutcomeCounts(x.ErrorCount, x.WarningCount, x.InfoCount),
                x.ServiceVersion
            ))
            .ToList();

        return rows.GroupBy(x => x.Name, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(
                x => x.Key,
                x => new InstanceSyncState(ActiveJob(x), LastSync(x)),
                StringComparer.OrdinalIgnoreCase
            );
    }

    private static JobId? ActiveJob(IEnumerable<SyncStateRow> rows) =>
        rows.Where(x => x.JobStatus is SyncJobStatus.Pending or SyncJobStatus.Running)
            .OrderBy(x => x.CreatedAt)
            .ThenBy(x => x.JobId)
            .Select(x => (JobId?)new JobId { Value = x.JobId })
            .FirstOrDefault();

    // Rows of active jobs have no finish time; the query kept only finished rows that count.
    private static InstanceLastSync? LastSync(IEnumerable<SyncStateRow> rows)
    {
        var latest = rows.Where(x => x.FinishedAt is not null).MaxBy(x => x.FinishedAt);
        if (latest?.FinishedAt is not { } finishedAt)
        {
            return null;
        }

        return new InstanceLastSync(
            new JobId { Value = latest.JobId },
            finishedAt,
            latest.Status,
            latest.ResultJson is null ? null : StoredInstanceResult.Deserialize(latest.ResultJson),
            latest.OutcomeCounts,
            latest.ServiceVersion
        );
    }

    private sealed record SyncStateRow(
        string Name,
        Guid JobId,
        SyncJobStatus JobStatus,
        DateTimeOffset CreatedAt,
        DateTimeOffset? FinishedAt,
        InstanceProgressStatus Status,
        string? ResultJson,
        OutcomeCountsResponse? OutcomeCounts,
        string? ServiceVersion
    );

    // The three columns are null together, exactly when the row has no result.
    private static OutcomeCountsResponse? StoredOutcomeCounts(
        int? error,
        int? warning,
        int? info
    ) =>
        error is { } e && warning is { } w && info is { } i
            ? new OutcomeCountsResponse(e, w, i)
            : null;

    private IReadOnlyDictionary<string, int> InstanceIds(SyncJob job) =>
        instances.Ensure(job.Request.Instances.Concat(job.Progress.Instances.Select(x => x.Name)));

    // Caller must hold _gate. Writes the context's changes together with the eviction of terminal
    // jobs beyond the retention limit.
    private static void SaveWithEviction(ServerDbContext db)
    {
        StageEviction(db);
        db.SaveChanges();
    }

    // Stages removal of terminal jobs beyond the retention limit, counting the jobs this context is
    // about to add or finish.
    private static void StageEviction(ServerDbContext db)
    {
        var pending = db.ChangeTracker.Entries<SyncJobRecord>().Select(x => x.Entity).ToList();
        var pendingIds = pending.Select(x => x.Id).ToList();

        var stored = db
            .SyncJobs.Where(x =>
                !pendingIds.Contains(x.Id)
                && x.Status != SyncJobStatus.Pending
                && x.Status != SyncJobStatus.Running
            )
            .Select(x => new EvictionCandidate(x.Id, x.CreatedAt))
            .ToList();

        var excess = stored
            .Concat(
                pending
                    .Where(x => x.Status.IsTerminal())
                    .Select(x => new EvictionCandidate(x.Id, x.CreatedAt))
            )
            .OrderByDescending(x => x.CreatedAt)
            .ThenByDescending(x => x.Id)
            .Skip(MaxTerminalJobs)
            .ToList();

        foreach (var candidate in excess)
        {
            // Untracked jobs are removed through a key-only stub; the database cascades the
            // delete to their instance rows.
            db.SyncJobs.Remove(
                pending.Find(x => x.Id == candidate.Id) ?? new SyncJobRecord { Id = candidate.Id }
            );
        }
    }

    private sealed record EvictionCandidate(Guid Id, DateTimeOffset CreatedAt);
}

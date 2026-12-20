using Recyclarr.Server.Features.Sync.GetResults;
using Recyclarr.Server.Sync.Progress;

namespace Recyclarr.Server.Sync;

/// <summary>
/// Durable sync job storage. Jobs survive server restarts; terminal jobs beyond the retention
/// limit are evicted oldest first, while active jobs are never evicted.
/// </summary>
internal interface ISyncJobStore
{
    SyncJob Create(
        ServerSyncSettings request,
        IReadOnlyList<string> instanceNames,
        string? traceParent
    );

    /// <summary>
    /// Creates the job for one schedule occurrence. When another job is pending or running, the
    /// job is created <see cref="SyncJobStatus.Skipped"/> and names that job; the check and the
    /// insert are atomic.
    /// </summary>
    SyncJob CreateScheduled(
        ServerSyncSettings request,
        IReadOnlyList<string> instanceNames,
        DateTimeOffset scheduledFor
    );

    SyncJob? Get(JobId id);

    // Oldest first.
    IReadOnlyList<SyncJobSummary> GetAll(SyncJobStatus? status, SyncJobTrigger? trigger);

    // The occurrence of the most recent scheduled job still retained, whether it ran or was skipped.
    DateTimeOffset? LatestScheduledOccurrence();

    /// <summary>
    /// Applies <paramref name="mutate"/> to the job and persists the result. Read, mutation, and
    /// write are atomic. Terminal jobs are never mutated; the call is then a no-op. A status change
    /// that <see cref="SyncJobStatusExtensions.CanTransitionTo"/> rejects throws
    /// <see cref="InvalidOperationException"/> and persists nothing.
    /// </summary>
    void Update(JobId id, Action<SyncJob> mutate);

    /// <summary>
    /// Marks every pending or running job <see cref="SyncJobStatus.Interrupted"/>. Only valid at
    /// startup, before any job can run.
    /// </summary>
    void InterruptActive();

    /// <summary>
    /// The sync state of each instance that any retained job includes, keyed by the instance's
    /// current name (ignoring case). Both parts come from one read, so a job that finishes during
    /// the call shows as either active or last, never as neither.
    /// </summary>
    IReadOnlyDictionary<string, InstanceSyncState> SyncStates();
}

/// <summary>
/// Where an instance stands in sync jobs. <see cref="ActiveJob"/> is the oldest pending or running
/// job that includes the instance, whether or not its own run has finished; null when none does.
/// <see cref="LastSync"/> is the instance's latest finished sync; null when it has none. An
/// instance counts as synced when its run succeeded, was partial, or failed; runs that were
/// interrupted or never reached it do not count.
/// </summary>
internal sealed record InstanceSyncState(JobId? ActiveJob, InstanceLastSync? LastSync);

/// <summary>
/// One instance's latest finished sync, from the job <see cref="JobId"/>.
/// <see cref="Result"/> is its stored result and <see cref="OutcomeCounts"/> that result's
/// outcome counts, both null when no result was stored; <see cref="ServiceVersion"/> is null when
/// the run failed before it detected the version.
/// </summary>
internal sealed record InstanceLastSync(
    JobId JobId,
    DateTimeOffset FinishedAt,
    InstanceProgressStatus Status,
    SyncInstanceResultsResponse? Result,
    OutcomeCountsResponse? OutcomeCounts,
    string? ServiceVersion
);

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
    /// The latest finished sync of each instance still retained, keyed by the instance's current
    /// name (ignoring case). An instance counts as synced when its run succeeded, was partial, or
    /// failed; runs that were interrupted or never reached it do not count.
    /// </summary>
    IReadOnlyDictionary<string, InstanceLastSync> LastSyncs();
}

/// <summary>
/// One instance's latest finished sync. <see cref="Result"/> is its stored result;
/// <see cref="ServiceVersion"/> is null when the run failed before it detected the version.
/// </summary>
internal sealed record InstanceLastSync(
    DateTimeOffset FinishedAt,
    InstanceProgressStatus Status,
    SyncInstanceResultsResponse? Result,
    string? ServiceVersion
);

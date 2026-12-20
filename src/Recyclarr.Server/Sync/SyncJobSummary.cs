using Recyclarr.Server.Features.Sync.GetResults;
using Recyclarr.Server.Sync.Progress;

namespace Recyclarr.Server.Sync;

// The fields a job listing reports; reading it does not load instance results. Instances are the
// ones the job selected, in selection order, under their current names. An instance's outcome
// counts are null until it has a result.
internal sealed record SyncJobSummary(
    JobId Id,
    SyncJobStatus Status,
    SyncJobTrigger Trigger,
    DateTimeOffset CreatedAt,
    bool Preview,
    IReadOnlyList<SyncJobSummaryInstance> Instances
);

internal sealed record SyncJobSummaryInstance(
    string Name,
    InstanceProgressStatus Status,
    OutcomeCountsResponse? OutcomeCounts
);

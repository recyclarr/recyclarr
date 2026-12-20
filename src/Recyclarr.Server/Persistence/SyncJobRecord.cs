using Microsoft.EntityFrameworkCore;
using Recyclarr.Server.Sync;
using Recyclarr.Server.Sync.Progress;
using Recyclarr.TrashGuide;

namespace Recyclarr.Server.Persistence;

/// <summary>
/// Stored row for one sync job. Holds what the job API reports after a restart: the accepted
/// request, lifecycle timestamps, and per-instance progress with each finished instance's result.
/// </summary>
[Index(nameof(Status))]
[Index(nameof(CreatedAt))]
internal sealed class SyncJobRecord
{
    public Guid Id { get; set; }
    public SyncJobTrigger Trigger { get; set; }
    public SyncJobStatus Status { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? StartedAt { get; set; }
    public DateTimeOffset? FinishedAt { get; set; }

    // The cron occurrence a scheduled job was created for; null for manual jobs.
    public DateTimeOffset? ScheduledFor { get; set; }

    public SupportedServices? Service { get; set; }

    // The instances the request named, in request order; empty when it named none.
    public List<SyncJobRequestedInstanceRecord> RequestedInstances { get; set; } = [];
    public bool Preview { get; set; }

    // For a skipped scheduled occurrence: the active job that caused the skip.
    public Guid? SkippedByJobId { get; set; }

    public string? FaultReference { get; set; }

    // W3C traceparent of the request that created the job; null for scheduled jobs.
    public string? TraceParent { get; set; }

    public List<SyncJobInstanceRecord> Progress { get; set; } = [];
}

/// <summary>
/// Stored progress for one selected instance of a sync job, in selection order.
/// </summary>
[PrimaryKey(nameof(JobId), nameof(Ordinal))]
internal sealed class SyncJobInstanceRecord
{
    public Guid JobId { get; set; }

    // Inverse of SyncJobRecord.Progress; names the JobId foreign key by convention.
    public SyncJobRecord? Job { get; set; }

    public int Ordinal { get; set; }
    public int InstanceId { get; set; }
    public InstanceRecord? Instance { get; set; }
    public InstanceProgressStatus Status { get; set; }

    // The instance's result in its v1 API representation, serialized once the instance finishes.
    // The name stored inside it is replaced with the instance's current name when read.
    public string? ResultJson { get; set; }

    // Outcome counts of ResultJson by severity, stored so job listings need not read the result;
    // null exactly when ResultJson is.
    public int? ErrorCount { get; set; }
    public int? WarningCount { get; set; }
    public int? InfoCount { get; set; }

    // The Sonarr or Radarr version the run detected; null before detection finished.
    public string? ServiceVersion { get; set; }
}

/// <summary>
/// One instance a sync request named, in request order.
/// </summary>
[PrimaryKey(nameof(JobId), nameof(Ordinal))]
internal sealed class SyncJobRequestedInstanceRecord
{
    public Guid JobId { get; set; }
    public SyncJobRecord? Job { get; set; }
    public int Ordinal { get; set; }
    public int InstanceId { get; set; }
    public InstanceRecord? Instance { get; set; }
}

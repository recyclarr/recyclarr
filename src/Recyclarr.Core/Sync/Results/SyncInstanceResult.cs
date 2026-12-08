using Recyclarr.TrashGuide;

namespace Recyclarr.Sync.Results;

/// <summary>
/// The planning outcomes, terminal pipeline results, and optional failures for one service instance.
/// </summary>
/// <remarks>
/// Status is derived from pipeline results, blocking planning outcomes, operational failures, and
/// unexpected faults rather than from transient progress events.
/// </remarks>
public sealed record SyncInstanceResult
{
    public SyncInstanceResult(
        string instanceName,
        SupportedServices serviceType,
        IReadOnlyList<PipelineResult> pipelines,
        OperationalFailure? failure = null,
        IReadOnlyList<PlanningOutcome>? planningOutcomes = null,
        SyncFault? fault = null,
        Version? serviceVersion = null
    )
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(instanceName);
        ArgumentNullException.ThrowIfNull(pipelines);

        InstanceName = instanceName;
        ServiceVersion = serviceVersion;
        ServiceType = serviceType;
        Pipelines = pipelines;
        PlanningOutcomes = planningOutcomes ?? [];
        Failure = failure;
        Fault = fault;
        Status = SyncResultStatusAggregation.From(
            Pipelines.Select(x => x.Status),
            failure is not null
                || fault is not null
                || PlanningOutcomes.Any(x => x is BlockingPlanningOutcome)
        );
    }

    public string InstanceName { get; }
    public SupportedServices ServiceType { get; }
    public SyncResultStatus Status { get; }
    public IReadOnlyList<PlanningOutcome> PlanningOutcomes { get; }
    public IReadOnlyList<PipelineResult> Pipelines { get; }
    public OperationalFailure? Failure { get; }
    public SyncFault? Fault { get; }

    /// <summary>
    /// The Sonarr or Radarr version the sync detected; null when the instance failed before
    /// detection finished.
    /// </summary>
    public Version? ServiceVersion { get; }
}

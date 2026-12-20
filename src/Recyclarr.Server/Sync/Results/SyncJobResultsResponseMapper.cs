using Recyclarr.Pipelines.CustomFormat;
using Recyclarr.Pipelines.MediaManagement;
using Recyclarr.Pipelines.MediaNaming.Radarr;
using Recyclarr.Pipelines.MediaNaming.Sonarr;
using Recyclarr.Pipelines.QualityProfile;
using Recyclarr.Pipelines.QualitySize;
using Recyclarr.Server.Api;
using Recyclarr.Server.Features.Sync.GetResults;
using Recyclarr.Server.Sync.Progress;
using Recyclarr.Sync.Results;
using Recyclarr.TrashGuide;

namespace Recyclarr.Server.Sync.Results;

internal static class SyncJobResultsResponseMapper
{
    // Assembles results from what the job stored; instances that never finished are absent.
    public static SyncJobResultsResponse Map(SyncJob job) =>
        new()
        {
            Id = job.Id.Value,
            Status = MapJobCompletion(job.Status, job.Progress.Instances.Select(x => x.Status))
                ?? throw new InvalidOperationException(
                    $"Sync job in status {job.Status} has no results"
                ),
            Instances = job
                .Progress.Instances.Select(instance => instance.Result)
                .OfType<SyncInstanceResultsResponse>()
                .ToList(),
            Fault = job.FaultReference is null ? null : new SyncFaultResponse(job.FaultReference),
        };

    /// <summary>
    /// The result a job reached: null while it waits or runs, and for a skipped job that never
    /// ran. An interrupted job is partial when any instance finished with changes applied,
    /// otherwise failed. The job list and the job results both report this value.
    /// </summary>
    public static SyncCompletionStatus? MapJobCompletion(
        SyncJobStatus status,
        IEnumerable<InstanceProgressStatus> instances
    ) =>
        status switch
        {
            SyncJobStatus.Succeeded => SyncCompletionStatus.Succeeded,
            SyncJobStatus.Partial => SyncCompletionStatus.Partial,
            SyncJobStatus.Failed => SyncCompletionStatus.Failed,
            SyncJobStatus.Interrupted => instances.Any(x => x.IsCompletedWork)
                ? SyncCompletionStatus.Partial
                : SyncCompletionStatus.Failed,
            SyncJobStatus.Pending or SyncJobStatus.Running or SyncJobStatus.Skipped => null,
            _ => throw new ArgumentOutOfRangeException(nameof(status), status, null),
        };

    /// <summary>
    /// The result one instance reached: the same value as its <c>status</c> in the job results.
    /// Null when the instance has not finished, and for good when the job stopped before or
    /// during it.
    /// </summary>
    public static SyncCompletionStatus? MapInstanceCompletion(InstanceProgressStatus status) =>
        status switch
        {
            InstanceProgressStatus.Succeeded => SyncCompletionStatus.Succeeded,
            InstanceProgressStatus.Partial => SyncCompletionStatus.Partial,
            InstanceProgressStatus.Failed => SyncCompletionStatus.Failed,
            InstanceProgressStatus.Pending
            or InstanceProgressStatus.Running
            or InstanceProgressStatus.Interrupted
            or InstanceProgressStatus.NotRun => null,
            _ => throw new ArgumentOutOfRangeException(nameof(status), status, null),
        };

    public static SyncInstanceResultsResponse MapInstance(SyncInstanceResult instance) =>
        instance.ServiceType switch
        {
            SupportedServices.Sonarr => new SonarrInstanceResultsResponse
            {
                Name = instance.InstanceName,
                Status = ResultValueMapper.MapCompletionStatus(instance.Status),
                Pipelines = MapSonarrPipelines(instance.Pipelines),
                Failure = instance.Failure?.ToCategory(),
                Fault = MapFault(instance.Fault),
                PlanningOutcomes = MapPlanningOutcomes(instance),
            },
            SupportedServices.Radarr => new RadarrInstanceResultsResponse
            {
                Name = instance.InstanceName,
                Status = ResultValueMapper.MapCompletionStatus(instance.Status),
                Pipelines = MapRadarrPipelines(instance.Pipelines),
                Failure = instance.Failure?.ToCategory(),
                Fault = MapFault(instance.Fault),
                PlanningOutcomes = MapPlanningOutcomes(instance),
            },
            _ => throw new ArgumentOutOfRangeException(
                nameof(instance),
                instance.ServiceType,
                null
            ),
        };

    private static SyncFaultResponse? MapFault(SyncFault? fault) =>
        fault is null ? null : new SyncFaultResponse(fault.Reference);

    private static List<OutcomeResponse> MapPlanningOutcomes(SyncInstanceResult instance) =>
        instance.PlanningOutcomes.Select(OutcomeResponseMapper.Map).ToList();

    private static SonarrPipelinesResponse MapSonarrPipelines(
        IReadOnlyList<PipelineResult> pipelines
    )
    {
        EnsureKnownPipelines(pipelines, typeof(SonarrNamingPipelineResult));

        return new SonarrPipelinesResponse
        {
            CustomFormats = pipelines
                .OfType<CustomFormatPipelineResult>()
                .Select(CustomFormatResponseMapper.ToResponse)
                .SingleOrDefault(),
            QualityProfiles = pipelines
                .OfType<QualityProfilePipelineResult>()
                .Select(QualityProfileResponseMapper.ToSonarrResponse)
                .SingleOrDefault(),
            QualitySizes = pipelines
                .OfType<QualitySizePipelineResult>()
                .Select(QualitySizeResponseMapper.ToResponse)
                .SingleOrDefault(),
            Naming = pipelines
                .OfType<SonarrNamingPipelineResult>()
                .Select(NamingResponseMapper.ToResponse)
                .SingleOrDefault(),
            MediaManagement = pipelines
                .OfType<MediaManagementPipelineResult>()
                .Select(MediaManagementResponseMapper.ToResponse)
                .SingleOrDefault(),
        };
    }

    private static RadarrPipelinesResponse MapRadarrPipelines(
        IReadOnlyList<PipelineResult> pipelines
    )
    {
        EnsureKnownPipelines(pipelines, typeof(RadarrNamingPipelineResult));

        return new RadarrPipelinesResponse
        {
            CustomFormats = pipelines
                .OfType<CustomFormatPipelineResult>()
                .Select(CustomFormatResponseMapper.ToResponse)
                .SingleOrDefault(),
            QualityProfiles = pipelines
                .OfType<QualityProfilePipelineResult>()
                .Select(QualityProfileResponseMapper.ToRadarrResponse)
                .SingleOrDefault(),
            QualitySizes = pipelines
                .OfType<QualitySizePipelineResult>()
                .Select(QualitySizeResponseMapper.ToResponse)
                .SingleOrDefault(),
            Naming = pipelines
                .OfType<RadarrNamingPipelineResult>()
                .Select(NamingResponseMapper.ToResponse)
                .SingleOrDefault(),
            MediaManagement = pipelines
                .OfType<MediaManagementPipelineResult>()
                .Select(MediaManagementResponseMapper.ToResponse)
                .SingleOrDefault(),
        };
    }

    private static void EnsureKnownPipelines(
        IReadOnlyList<PipelineResult> pipelines,
        Type namingType
    )
    {
        var unknown = pipelines.FirstOrDefault(x =>
            x is not CustomFormatPipelineResult
            && x is not QualityProfilePipelineResult
            && x is not QualitySizePipelineResult
            && x is not MediaManagementPipelineResult
            && x.GetType() != namingType
        );

        if (unknown is not null)
        {
            throw new InvalidOperationException(
                $"Unsupported pipeline result type: {unknown.GetType().FullName}"
            );
        }
    }
}

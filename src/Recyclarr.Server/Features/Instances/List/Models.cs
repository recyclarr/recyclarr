using Recyclarr.Server.Api;
using Recyclarr.Server.Features.Sync.GetResults;
using Recyclarr.Server.Instances;
using Recyclarr.Server.Sync;
using Recyclarr.Server.Sync.Progress;
using Recyclarr.TrashGuide;

namespace Recyclarr.Server.Features.Instances.List;

internal sealed record ListInstancesResponse(IReadOnlyList<InstanceResponse> Instances);

/// <summary>
/// One Sonarr or Radarr instance, from a YAML file or the API. The instance API key never appears.
/// </summary>
internal sealed record InstanceResponse
{
    /// <summary>The instance name; unique across both sources, ignoring case.</summary>
    public required string Name { get; init; }

    public required SupportedServices Service { get; init; }

    /// <summary>
    /// Where the configuration comes from: `yaml` (a YAML file on the server, read-only through
    /// the API) or `api` (stored by the server; the instance write endpoints change it).
    /// </summary>
    public required string Source { get; init; }

    /// <summary>
    /// The base URL as written in the latest definition. Absent when the definition sets none.
    /// </summary>
    public string? BaseUrl { get; init; }

    /// <summary>The YAML file, relative to the config directory. Absent for API instances.</summary>
    public string? File { get; init; }

    /// <summary>
    /// Whether syncs that name no instances include the instance (scheduled syncs, Sync all,
    /// `recyclarr sync` without instance names); a sync that names it runs it either way. The
    /// value of the version syncs use, or of the latest definition when the status is `leftOut`.
    /// </summary>
    public required bool Enabled { get; init; }

    /// <summary>
    /// How the latest definition was judged: `valid` (syncs use it), `changeRejected` (it failed
    /// a check, so syncs use the last version that passed), or `leftOut` (no version has passed,
    /// so syncs skip the instance).
    /// </summary>
    public required string Status { get; init; }

    /// <summary>
    /// Why the latest definition failed, with the problem codes of error responses; empty when the
    /// status is `valid`. `field` names the instance setting an error is about (`name`, `baseUrl`,
    /// or `apiKey`; more may be added).
    /// </summary>
    public required IReadOnlyList<ProblemResponse> Errors { get; init; }

    /// <summary>
    /// The sync job that includes the instance while that job waits or runs, even after the
    /// instance's own part finished; absent when no such job exists. With several, the oldest.
    /// </summary>
    public ActiveSyncResponse? ActiveSync { get; init; }

    /// <summary>The latest finished sync of the instance; absent when it has never synced.</summary>
    public LastSyncResponse? LastSync { get; init; }

    public static InstanceResponse From(
        InstanceState state,
        InstanceSyncState? syncState,
        ConfigFileNames fileNames
    ) =>
        new()
        {
            Name = state.Name,
            Service = state.Service,
            Source = ConfigFileNames.SourceName(state.Source),
            BaseUrl = state.BaseUrl,
            File = fileNames.FileOf(state.Source),
            Enabled = state.Enabled,
            Status = state.Status switch
            {
                InstanceStatus.Valid => "valid",
                InstanceStatus.ChangeRejected => "changeRejected",
                InstanceStatus.LeftOut => "leftOut",
                _ => throw new ArgumentOutOfRangeException(nameof(state), state.Status, null),
            },
            Errors = [.. state.Errors.Select(x => x.ToProblem())],
            ActiveSync = syncState?.ActiveJob is { } job
                ? new ActiveSyncResponse { JobId = job.Value }
                : null,
            LastSync = syncState?.LastSync is { } last ? LastSyncResponse.From(last) : null,
        };
}

/// <summary>A sync job that includes the instance and has not finished.</summary>
internal sealed record ActiveSyncResponse
{
    /// <summary>The job; `GET /api/v1/sync/jobs/{id}` reports its progress.</summary>
    public required Guid JobId { get; init; }
}

/// <summary>The latest finished sync of an instance.</summary>
internal sealed record LastSyncResponse
{
    /// <summary>
    /// The sync job that ran the instance; `GET /api/v1/sync/jobs/{id}/results` has its results
    /// while the server keeps the job.
    /// </summary>
    public required Guid JobId { get; init; }

    /// <summary>When the sync job that ran the instance finished.</summary>
    public required DateTimeOffset FinishedAt { get; init; }

    /// <summary>`succeeded`, `partial`, or `failed`.</summary>
    public required string Status { get; init; }

    /// <summary>Present when a call to Sonarr or Radarr failed and stopped the instance.</summary>
    public InstanceFailureCategory? Failure { get; init; }

    /// <summary>The Sonarr or Radarr version the sync found; absent when it failed before.</summary>
    public string? ServiceVersion { get; init; }

    /// <summary>
    /// How many outcomes of each severity the sync's results for the instance hold, the same
    /// counts the job list reports. Absent when the sync stored no results for the instance.
    /// </summary>
    public OutcomeCountsResponse? OutcomeCounts { get; init; }

    public static LastSyncResponse From(InstanceLastSync lastSync) =>
        new()
        {
            JobId = lastSync.JobId.Value,
            FinishedAt = lastSync.FinishedAt,
            Status = lastSync.Status switch
            {
                InstanceProgressStatus.Succeeded => "succeeded",
                InstanceProgressStatus.Partial => "partial",
                _ => "failed",
            },
            Failure = lastSync.Result?.Failure,
            ServiceVersion = lastSync.ServiceVersion,
            OutcomeCounts = lastSync.OutcomeCounts,
        };
}

using Recyclarr.Server.Features.Sync.GetResults;

namespace Recyclarr.Server.Sync.Progress;

// Result is the instance's v1 results representation: what the job stores and serves after the
// run's domain objects are gone. ServiceVersion is the Sonarr or Radarr version the run detected,
// kept beside the result for the instance list; it is not part of the results representation.
internal sealed record InstanceSnapshot(
    string Name,
    InstanceProgressStatus Status,
    SyncInstanceResultsResponse? Result,
    string? ServiceVersion = null
);

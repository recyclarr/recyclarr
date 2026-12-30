using Recyclarr.Compatibility;
using Recyclarr.Config.Models;
using Recyclarr.Server.Api;
using Recyclarr.Sync.Results;

namespace Recyclarr.Server.Features.Instances;

/// <summary>
/// What an instance answered when asked for its version: the version with the API that syncs use for
/// it, or why there is none. Exactly one is set.
/// </summary>
internal sealed record LiveVersion(DetectedService? Service, InstanceFailureCategory? Failure);

/// <summary>
/// Reads the version a Sonarr or Radarr instance runs right now, for requests that show a page.
/// </summary>
/// <remarks>
/// Every read asks the service and nothing is remembered, so an upgraded or recovered service shows
/// on the next request, and parallel requests share no state. A service that does not answer within
/// <see cref="Limit"/> counts as unavailable, because the page has to open without it.
/// </remarks>
internal sealed class LiveVersionReader(InstanceServiceCaller caller, TimeProvider time)
{
    private static readonly TimeSpan Limit = TimeSpan.FromSeconds(10);

    public async Task<LiveVersion> Read(IServiceConfiguration config, CancellationToken ct)
    {
        using var timeout = new CancellationTokenSource(Limit, time);
        using var limited = CancellationTokenSource.CreateLinkedTokenSource(ct, timeout.Token);

        try
        {
            var result = await caller.Detect(config, limited.Token);
            return new LiveVersion(result.Value, result.Failure?.ToCategory());
        }
        catch (OperationCanceledException)
            when (timeout.IsCancellationRequested && !ct.IsCancellationRequested)
        {
            return new LiveVersion(null, new ServiceUnavailableFailure().ToCategory());
        }
    }
}

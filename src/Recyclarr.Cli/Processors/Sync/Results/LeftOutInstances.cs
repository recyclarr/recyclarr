using Recyclarr.Client.V1;

namespace Recyclarr.Cli.Processors.Sync.Results;

/// <summary>
/// Names the instances a sync would have included if the server had not left them out because no
/// version of their configuration was ever valid. A sync's results never mention them; the
/// server's instance list marks them with the <c>leftOut</c> status.
/// </summary>
internal static class LeftOutInstances
{
    private const string LeftOutStatus = "leftOut";

    /// <summary>
    /// Selects left-out instances the way the server selects instances for a sync that names none:
    /// enabled ones of the requested service, or of every service. A sync that names instances
    /// lists none, because the server rejects a request that names a left-out instance.
    /// </summary>
    public static IReadOnlyList<string> Of(
        CreateSyncJobRequest request,
        IEnumerable<InstanceResponse> instances
    )
    {
        if (request.Instances is { Count: > 0 })
        {
            return [];
        }

        return
        [
            .. instances
                .Where(x =>
                    x is { Status: LeftOutStatus, Enabled: true }
                    && (request.Service is null || x.Service == request.Service)
                )
                .Select(x => x.Name),
        ];
    }
}

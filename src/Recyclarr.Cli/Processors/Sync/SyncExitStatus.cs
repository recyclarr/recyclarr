using Recyclarr.Client.V1;
using Recyclarr.Platform;

namespace Recyclarr.Cli.Processors.Sync;

internal static class SyncExitStatus
{
    /// <summary>
    /// Only an outright failure earns a non-zero exit code. A partial sync applied everything it
    /// could, which is the outcome the CLI has always reported as success.
    /// </summary>
    public static ExitStatus Of(SyncJobResultsResponse results)
    {
        return results.Status == SyncCompletionStatus.Failed
            ? ExitStatus.Failed
            : ExitStatus.Succeeded;
    }
}

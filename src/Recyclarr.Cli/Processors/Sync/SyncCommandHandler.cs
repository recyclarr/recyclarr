using Recyclarr.Cli.Processors.Sync.Progress;
using Recyclarr.Cli.Processors.Sync.Results;
using Recyclarr.Cli.Server;
using Recyclarr.Client.V1;
using Recyclarr.Platform;

namespace Recyclarr.Cli.Processors.Sync;

internal class SyncCommandHandler(
    ILogger log,
    SyncJobCreator jobCreator,
    SyncProgressRenderer progressRenderer,
    SyncResultsPresenter resultsPresenter
)
{
    public async Task<ExitStatus> RunAsync(
        ISyncApi api,
        IDiagnosticsApi diagnosticsApi,
        IInstancesApi instancesApi,
        CreateSyncJobRequest request,
        CancellationToken ct
    )
    {
        var jobId = await jobCreator.CreateAsync(api, request, ct);
        if (jobId is null)
        {
            return ExitStatus.Failed;
        }

        var job = await progressRenderer.RenderProgressAsync(
            onSnapshot => SyncJobPoller.PollAsync(api, jobId.Value, onSnapshot, ct),
            ct
        );

        using var response = await api.Results(jobId.Value, ct);
        var results = response.ContentOrThrow();
        var serverDiagnostics = await GetServerDiagnosticsAsync(diagnosticsApi, ct);
        var instances = await GetInstancesAsync(instancesApi, ct);
        resultsPresenter.Present(
            results,
            serverDiagnostics,
            job.Progress,
            LeftOutInstances.Of(request, instances),
            job.Preview
        );

        return SyncExitStatus.Of(results);
    }

    /// <summary>
    /// The server's current problems, shown with the sync results. They add context to a sync
    /// that already finished, so a failed request shows nothing rather than failing the command.
    /// </summary>
    private async Task<IReadOnlyList<DiagnosticResponse>> GetServerDiagnosticsAsync(
        IDiagnosticsApi api,
        CancellationToken ct
    )
    {
        try
        {
            using var response = await api.Diagnostics(ct);
            if (response is { IsSuccessful: true, Content: { } content })
            {
                return content.Diagnostics;
            }

            log.Debug("Server diagnostics unavailable: {Error}", response.Error?.Message);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            log.Debug(e, "Server diagnostics unavailable");
        }

        return [];
    }

    /// <summary>
    /// The server's instances, used to list those left out of syncs. Like server diagnostics, they
    /// add context to a finished sync, so a failed request shows nothing rather than failing the
    /// command.
    /// </summary>
    private async Task<IReadOnlyList<InstanceResponse>> GetInstancesAsync(
        IInstancesApi api,
        CancellationToken ct
    )
    {
        try
        {
            using var response = await api.InstancesGet(ct);
            if (response is { IsSuccessful: true, Content: { } content })
            {
                return content.Instances;
            }

            log.Debug("Instance list unavailable: {Error}", response.Error?.Message);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            log.Debug(e, "Instance list unavailable");
        }

        return [];
    }
}

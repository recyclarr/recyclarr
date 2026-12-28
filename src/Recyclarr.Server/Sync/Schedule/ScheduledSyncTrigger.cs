using Recyclarr.Server.Resources;

namespace Recyclarr.Server.Sync.Schedule;

/// <summary>
/// Handles one schedule occurrence: queues a sync of every enabled instance, or records the
/// occurrence as skipped when another job is pending or running. A skipped occurrence never runs.
/// Instances come from the configuration with every edit saved before the occurrence. An occurrence
/// that comes due while provider data is loading waits for it, and does not run when the data turns
/// out to be unavailable.
/// </summary>
internal sealed class ScheduledSyncTrigger(
    ILogger log,
    ResourceCoordinator resources,
    ISyncJobStore store,
    SyncJobLauncher launcher
)
{
    public async Task TriggerAsync(DateTimeOffset occurrence, CancellationToken ct)
    {
        await resources.WaitUntilLoadedAsync(ct);
        if (resources.Status != ProviderDataStatus.Ready)
        {
            log.Warning(
                "Scheduled sync at {Occurrence} not run: provider data is unavailable",
                occurrence
            );
            return;
        }

        var configuration = await resources.LatestConfigurationAsync(ct);
        if (configuration.Instances.Count == 0)
        {
            log.Warning(
                "Scheduled sync at {Occurrence} not run: no instances are configured",
                occurrence
            );
            return;
        }

        var settings = new ServerSyncSettings(Service: null, Instances: [], Preview: false);
        var instances = configuration.Select(settings.Service, settings.Instances);
        if (instances.Count == 0)
        {
            log.Warning(
                "Scheduled sync at {Occurrence} not run: no instances are enabled",
                occurrence
            );
            return;
        }

        var job = store.CreateScheduled(
            settings,
            [.. instances.Select(x => x.InstanceName)],
            occurrence
        );

        if (job.SkippedBy is { } activeJob)
        {
            log.Information(
                "Scheduled sync at {Occurrence} skipped: sync job {ActiveJobId} is still active",
                occurrence,
                activeJob
            );
            return;
        }

        log.Information("Scheduled sync at {Occurrence} queued as job {JobId}", occurrence, job.Id);
        await launcher.LaunchAsync(job.Id);
    }
}

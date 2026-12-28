using System.Diagnostics.CodeAnalysis;
using Recyclarr.Server.Hosting;

namespace Recyclarr.Server.Resources;

/// <summary>
/// Keeps a persistent server's provider data and configuration current after startup (ADR-031).
/// The coordinator decides whether anything is due, so ticks are cheap.
/// </summary>
/// <remarks>
/// A tick starts provider updates only when the previous ones ended, and does not wait for them, so
/// configuration edits are still noticed on every tick during a slow download.
/// <para>
/// Ephemeral servers serve one CLI command and rely on the startup refresh alone, as they do for
/// the sync schedule.
/// </para>
/// </remarks>
internal sealed class ResourceRefreshWorker(
    ILogger log,
    ResourceCoordinator resources,
    ServerMode mode,
    TimeProvider time
) : BackgroundService
{
    public static readonly TimeSpan Interval = TimeSpan.FromMinutes(1);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (mode == ServerMode.Ephemeral)
        {
            return;
        }

        var update = Task.CompletedTask;
        using var timer = new PeriodicTimer(Interval, time);
        try
        {
            while (await timer.WaitForNextTickAsync(stoppingToken))
            {
                await RunAsync(resources.LoadChangesAsync, stoppingToken);
                if (update.IsCompleted)
                {
                    update = RunAsync(resources.UpdateProvidersAsync, stoppingToken);
                }
            }
        }
        finally
        {
            // A download still running at shutdown is stopped before the server exits.
            await update;
        }
    }

    // A failed refresh must not stop later ones.
    [SuppressMessage("Design", "CA1031:Do not catch general exception types")]
    private async Task RunAsync(Func<CancellationToken, Task> refresh, CancellationToken ct)
    {
        try
        {
            await refresh(ct);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            log.Error(e, "Resource refresh failed");
        }
    }
}

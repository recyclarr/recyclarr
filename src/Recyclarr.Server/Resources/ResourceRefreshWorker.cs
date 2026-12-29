using System.Diagnostics.CodeAnalysis;
using Recyclarr.Server.Hosting;

namespace Recyclarr.Server.Resources;

/// <summary>
/// Loads provider data and configuration when the server starts, without holding up the start, and
/// keeps them current on a persistent server (ADR-031). The coordinator decides whether anything is
/// due, so ticks are cheap.
/// </summary>
/// <remarks>
/// A tick starts provider updates unless earlier ones are unfinished; during the first load, they
/// start when it ends. The tick does not wait for them, so configuration edits are still noticed on
/// every tick during a slow download.
/// <para>
/// Ephemeral servers serve one CLI command and rely on the first load alone.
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

    // How long a shutdown waits for a download to stop and clean up.
    private static readonly TimeSpan StopLimit = TimeSpan.FromSeconds(5);

    // The work has its own thread and is abandoned after a limit, because a read from a folder that
    // stopped responding blocks the thread and cannot be cancelled.
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var work = Task.Run(() => LoadAndRefreshAsync(stoppingToken), CancellationToken.None);
        await Task.WhenAny(work, StopLimitAsync(stoppingToken));
    }

    private async Task StopLimitAsync(CancellationToken stoppingToken)
    {
        await Task.Delay(Timeout.InfiniteTimeSpan, time, stoppingToken)
            .ConfigureAwait(ConfigureAwaitOptions.SuppressThrowing);
        await Task.Delay(StopLimit, time, CancellationToken.None);
    }

    private async Task LoadAndRefreshAsync(CancellationToken ct)
    {
        var load = RunAsync(resources.LoadAsync, ct);
        var update = Task.CompletedTask;
        try
        {
            if (mode == ServerMode.Ephemeral)
            {
                return;
            }

            using var timer = new PeriodicTimer(Interval, time);
            while (await timer.WaitForNextTickAsync(ct))
            {
                await RunAsync(resources.LoadChangesAsync, ct);
                if (update.IsCompleted)
                {
                    update = UpdateAfterLoadAsync();
                }
            }
        }
        finally
        {
            await Task.WhenAll(load, update);
        }

        async Task UpdateAfterLoadAsync()
        {
            await load;
            await RunAsync(resources.UpdateProvidersAsync, ct);
        }
    }

    // A failed refresh must not stop later ones; shutdown does.
    [SuppressMessage("Design", "CA1031:Do not catch general exception types")]
    private async Task RunAsync(Func<CancellationToken, Task> refresh, CancellationToken ct)
    {
        try
        {
            await refresh(ct);
        }
        catch (Exception e) when (!e.IsCancellationOf(ct))
        {
            log.Error(e, "Resource refresh failed");
        }
    }
}

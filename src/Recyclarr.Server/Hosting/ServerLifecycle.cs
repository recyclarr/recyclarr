using System.Diagnostics.CodeAnalysis;
using System.ServiceProcess;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.Extensions.Options;
using Recyclarr.Logging;
using Recyclarr.Platform;
using Recyclarr.Server.Api.Auth;
using Recyclarr.Server.Observability;
using Recyclarr.Settings.Models;

namespace Recyclarr.Server.Hosting;

internal static class ServerLifecycle
{
    extension(WebApplication app)
    {
        /// <summary>
        /// Starts the server, reports readiness, and waits for it to stop. Returns the process exit
        /// code: 1 when startup fails or a background service faulted, otherwise 0.
        /// </summary>
        [SuppressMessage(
            "Design",
            "CA1031:Do not catch general exception types",
            Justification = "A faulted background service can throw any type; the exit code reports it"
        )]
        public async Task<int> RunServerAsync()
        {
            if (!await app.StartServerAsync())
            {
                return 1;
            }

            var failed = await WaitForStopAsync(app);
            try
            {
                await app.StopAsync();
            }
            catch when (failed)
            {
                // The host rethrows the faulted service's exception, which it already logged.
            }

            return failed ? 1 : 0;
        }

        /// <summary>
        /// Starts the server and reports readiness. Returns false when startup fails; the cause is
        /// already logged. In-process test hosts start through this too, so they report startup
        /// failures the same way.
        /// </summary>
        public async Task<bool> StartServerAsync()
        {
            var launch = app.Services.GetRequiredService<ServerLaunchOptions>();
            if (!await TryStartAsync(app, launch.IsDocumentGeneration))
            {
                return false;
            }

            AnnounceReady(app, launch);
            return true;
        }
    }

    private static async Task<bool> TryStartAsync(WebApplication app, bool isDocumentGeneration)
    {
        try
        {
            if (!isDocumentGeneration)
            {
                // First, so nothing touches directories another running server owns.
                app.Services.GetRequiredService<DataDirectoryLock>().Acquire();

                // Throws with every settings problem; the host would also, but its message wraps
                // them.
                _ = app.Services.GetRequiredService<IOptions<RecyclarrSettings>>().Value;

                // Fail closed: without a key the server would serve its API to anyone (ADR-027).
                app.Services.GetRequiredService<ServerApiKey>();
                app.Services.GetRequiredService<SignInSettings>();
                var listenUrls = app.Services.GetRequiredService<ListenUrls>();
                listenUrls.EnsureValidPorts();

                // Document generation substitutes a server that has no address list.
                foreach (var url in listenUrls.Resolve())
                {
                    app.Urls.Add(url);
                }
            }

            await app.StartAsync();
            return true;
        }
        catch (Exception e) when (StartupFailures(e) is { Count: > 0 } failures)
        {
            // The cause is already logged; startup fails without a READY line so a parent CLI sees
            // the child exit instead of a server that cannot sync (ADR-019).
            var log = app.Services.GetRequiredService<ILogger>();
            foreach (var failure in failures)
            {
                log.Fatal("Server startup failed: {Message}", failure);
            }

            return false;
        }
    }

    private static IReadOnlyList<string> StartupFailures(Exception e)
    {
        if (
            (
                e as OptionsValidationException
                ?? e.FindInnerException<OptionsValidationException>()
            ) is
            { } settings
        )
        {
            return [.. settings.Failures];
        }

        if ((e as EnvironmentException ?? e.FindInnerException<EnvironmentException>()) is { } env)
        {
            return [env.Message];
        }

        return (e as FatalException ?? e.FindInnerException<FatalException>()) is { } fatal
            ? [fatal.Message]
            : [];
    }

    // Uses bound addresses, not configured ones: the ephemeral launcher requests port 0, so only
    // the bound address carries the real port. Only an ephemeral server writes the READY line;
    // nothing reads it from a persistent server, whose stdout carries its console log, so the
    // logged listen addresses mark readiness there.
    private static void AnnounceReady(WebApplication app, ServerLaunchOptions launch)
    {
        if (launch.IsDocumentGeneration)
        {
            return;
        }

        var addresses = app.Services.GetRequiredService<IServer>()
            .Features.Get<IServerAddressesFeature>()
            ?.Addresses
            ?? [];

        var management = app.Services.GetRequiredService<ManagementPort>();
        LogListenAddresses(app.Services.GetRequiredService<ILogger>(), addresses, management);

        if (launch.Mode != ServerMode.Ephemeral)
        {
            return;
        }

        var apiPort = addresses
            .Select(a => new Uri(a).Port)
            .FirstOrDefault(p => p != management.Number, -1);
        app.Services.GetRequiredService<IReadySignal>().Ready(apiPort);
    }

    private static void LogListenAddresses(
        ILogger log,
        IEnumerable<string> addresses,
        ManagementPort management
    )
    {
        foreach (var address in addresses)
        {
            if (new Uri(address).Port != management.Number)
            {
                log.Information("API listening on {Address}", address);
                log.Information(
                    "API reference available at {Address}",
                    new Uri(new Uri(address), "/scalar/").AbsoluteUri
                );
                continue;
            }

            var serves = management.ServesMetrics ? "health, metrics" : "health";
            log.Information("Management ({Serves}) listening on {Address}", serves, address);
        }
    }

    // A faulted background service stops the host the same way a stop request does. Exiting with
    // 0 after one would hide the failure from systemd (Restart=on-failure) and the Windows SCM
    // recovery actions, so the stop is reported as a failure before the host lifetime announces
    // it.
    private static async Task<bool> WaitForStopAsync(WebApplication app)
    {
        var stopping = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        app.Lifetime.ApplicationStopping.Register(() => stopping.TrySetResult());
        await stopping.Task;

        var failed = app
            .Services.GetServices<IHostedService>()
            .OfType<BackgroundService>()
            .Any(s => s.ExecuteTask is { IsFaulted: true });

        if (
            failed
            && OperatingSystem.IsWindows()
            && app.Services.GetRequiredService<IHostLifetime>() is ServiceBase windowsService
        )
        {
            // The SCM reads the exit code from the SERVICE_STOPPED status, not from the process.
            const int errorExceptionInService = 1064;
            windowsService.ExitCode = errorExceptionInService;
        }

        return failed;
    }
}

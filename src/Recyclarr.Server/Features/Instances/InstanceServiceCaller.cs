using Autofac;
using Recyclarr.Compatibility;
using Recyclarr.Config;
using Recyclarr.Config.Models;
using Recyclarr.Server.Resources;
using Recyclarr.Sync.Results;

namespace Recyclarr.Server.Features.Instances;

// The outcome of one call to a configured Sonarr or Radarr instance outside a sync job. Value is
// set only when the instance exists and the call succeeded.
internal sealed record InstanceCallResult<T>(
    bool InstanceFound,
    T? Value = default,
    OperationalFailure? Failure = null
);

// Runs a service call inside the named instance's scope, the same scope a sync uses, and
// classifies expected service failures with the classifier sync results use.
internal sealed class InstanceServiceCaller(
    ILogger log,
    ResourceCoordinator resources,
    InstanceScopeFactory scopes
)
{
    public async Task<InstanceCallResult<T>> Call<TService, T>(
        string instanceName,
        Func<TService, Task<T>> call,
        CancellationToken ct
    )
        where TService : notnull
    {
        var config = Find(instanceName);
        if (config is null)
        {
            return new InstanceCallResult<T>(InstanceFound: false);
        }

        return await Run(
            config,
            async (detectedScope, _) => await call(detectedScope.Resolve<TService>()),
            ct
        );
    }

    /// <summary>
    /// Connects to the instance <paramref name="config"/> describes, which need not be part of the
    /// configuration, and returns the version it reports with the API that syncs use for it. Fails
    /// the same way a sync would when the URL, the key, or the service type is wrong.
    /// </summary>
    public Task<InstanceCallResult<DetectedService>> Detect(
        IServiceConfiguration config,
        CancellationToken ct
    ) => Run(config, (_, detected) => Task.FromResult(detected), ct);

    private async Task<InstanceCallResult<T>> Run<T>(
        IServiceConfiguration config,
        Func<ILifetimeScope, DetectedService, Task<T>> call,
        CancellationToken ct
    )
    {
        using var instance = scopes.Start<ILifetimeScope>(config);
        try
        {
            // Gateways are selected by the detected API version, so they resolve only from the
            // scope created after detection.
            var enforcer = instance.Entry.Resolve<ServiceAgnosticCapabilityEnforcer>();
            var detected = await enforcer.Check(config, ct);
            await using var detectedScope = instance.Entry.BeginDetectedServiceScope(detected);
            var value = await call(detectedScope, detected);
            return new InstanceCallResult<T>(InstanceFound: true, Value: value);
        }
        catch (Exception e) when (OperationalFailureClassifier.Classify(e) is { } failure)
        {
            log.Warning(e, "Call to instance {Instance} failed", config.InstanceName);
            return new InstanceCallResult<T>(InstanceFound: true, Failure: failure);
        }
    }

    private IServiceConfiguration? Find(string instanceName) =>
        resources.Current.Configuration.Instances.FirstOrDefault(x =>
            x.InstanceName.Equals(instanceName, StringComparison.OrdinalIgnoreCase)
        );
}

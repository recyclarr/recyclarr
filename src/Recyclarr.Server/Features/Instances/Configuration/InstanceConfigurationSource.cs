using FluentValidation.Results;
using Recyclarr.Config;
using Recyclarr.Config.Models;
using Recyclarr.Pipelines.Effective;
using Recyclarr.Server.Api;
using Recyclarr.Server.Instances;
using Recyclarr.Server.Resources;

namespace Recyclarr.Server.Features.Instances.Configuration;

/// <summary>
/// The configuration syncs use for an instance, or the problem to answer with when there is none.
/// Exactly one is set.
/// </summary>
internal sealed record InstanceConfigurationResult<T>(
    T? Value,
    InstanceConfigurationProblem? Problem
)
    where T : class;

internal sealed record InstanceConfigurationProblem(int StatusCode, ValidationFailure Failure);

/// <summary>
/// Reads the configuration syncs use for an instance, for the endpoints below
/// <c>/instances/{name}/configuration</c>.
/// </summary>
internal sealed class InstanceConfigurationSource(
    ResourceCoordinator resources,
    SyncRunScopeFactory scopes
)
{
    public const string NotFoundDescription = "No instance has this name.";
    public const string NotUsableDescription =
        "The instance is left out of syncs because no version of its configuration has passed its "
        + "checks.";

    /// <summary>
    /// Holds a lease on the guide data while <paramref name="read"/> runs, which keeps refreshes
    /// waiting, so nothing slow, such as a call to the service, belongs in it.
    /// </summary>
    public async Task<InstanceConfigurationResult<T>> Read<T>(
        string name,
        Func<EffectiveConfigurationReader, IServiceConfiguration, T> read,
        CancellationToken ct
    )
        where T : class
    {
        using var lease = await resources.AcquireReadAsync(ct);
        var state = lease.Snapshot.Configuration.Find(name);
        if (state?.Active is not { } active)
        {
            return new InstanceConfigurationResult<T>(null, ProblemOf(state));
        }

        using var scope = scopes.Start<EffectiveConfigurationReader>(lease.Snapshot.Guide);
        return new InstanceConfigurationResult<T>(read(scope.Entry, active), null);
    }

    private static InstanceConfigurationProblem ProblemOf(InstanceState? state) =>
        state is null
            ? new InstanceConfigurationProblem(
                404,
                ProblemCodes.InstanceNotFound.Failure("No instance has this name.")
            )
            : new InstanceConfigurationProblem(
                409,
                ProblemCodes.InstanceLeftOut.Failure(
                    $"Instance {state.Name} is left out of syncs until its errors are fixed.",
                    new InstanceProblemData(state.Name)
                )
            );
}

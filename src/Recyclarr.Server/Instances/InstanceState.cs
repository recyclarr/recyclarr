using Recyclarr.Config.Models;
using Recyclarr.TrashGuide;

namespace Recyclarr.Server.Instances;

/// <summary>
/// How an instance's latest definition was judged (ADR-019). Wire values are camelCase strings, so
/// members can be added without breaking clients.
/// </summary>
internal enum InstanceStatus
{
    /// <summary>The latest definition passed every check and is the one syncs use.</summary>
    Valid,

    /// <summary>The latest definition failed a check; syncs use the last version that passed.</summary>
    ChangeRejected,

    /// <summary>No definition of the instance has passed every check, so syncs leave it out.</summary>
    LeftOut,
}

/// <summary>
/// One instance name in a published configuration. <see cref="Active"/> is the version syncs use:
/// the latest definition when <see cref="Status"/> is valid, the last good version when the change
/// was rejected, and null when the instance is left out. <see cref="Source"/>,
/// <see cref="Service"/>, <see cref="BaseUrl"/>, and <see cref="LatestEnabled"/> describe the latest
/// definition, or the active version when no definition could be read.
/// </summary>
internal sealed record InstanceState(
    string Name,
    SupportedServices Service,
    InstanceSource Source,
    string? BaseUrl,
    bool LatestEnabled,
    InstanceStatus Status,
    IServiceConfiguration? Active,
    IReadOnlyList<InstanceError> Errors
)
{
    /// <summary>
    /// Whether syncs that name no instances include the instance: the active version's value, so
    /// a rejected change never turns an instance off, or the latest definition's when it is left
    /// out.
    /// </summary>
    public bool Enabled => Active?.Enabled ?? LatestEnabled;
}

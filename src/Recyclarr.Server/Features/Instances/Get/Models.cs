using System.Diagnostics.CodeAnalysis;
using Recyclarr.Server.Api;
using Recyclarr.Server.Features.Instances.List;

namespace Recyclarr.Server.Features.Instances.Get;

internal sealed record GetInstanceRequest
{
    /// <summary>The instance name; matching ignores case.</summary>
    public string Name { get; init; } = "";
}

/// <summary>
/// One instance as the instance list shows it, plus what Sonarr or Radarr answered during this
/// request. `serviceVersion` and `serviceFailure` are both absent when the status is `leftOut`,
/// because there is no usable address to ask.
/// </summary>
internal sealed record InstanceDetailResponse : InstanceResponse
{
    public InstanceDetailResponse() { }

    [SetsRequiredMembers]
    public InstanceDetailResponse(InstanceResponse instance)
        : base(instance) { }

    /// <summary>
    /// The version Sonarr or Radarr reports now. Absent when `serviceFailure` says why it could not
    /// be read.
    /// </summary>
    public string? ServiceVersion { get; init; }

    /// <summary>
    /// Why the version could not be read; a service that does not answer within 10 seconds is
    /// `serviceUnavailable`.
    /// </summary>
    public InstanceFailureCategory? ServiceFailure { get; init; }
}

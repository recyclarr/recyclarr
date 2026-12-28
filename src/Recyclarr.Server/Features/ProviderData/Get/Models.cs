using System.Diagnostics;
using Recyclarr.Server.Resources;

namespace Recyclarr.Server.Features.ProviderData.Get;

internal sealed record ProviderDataResponse
{
    /// <summary>
    /// `loading` until the server has tried to load the data once, then `ready`, or `unavailable`
    /// when a resource provider has no data. `unavailable` can still change to `ready`, because the
    /// server keeps trying. More values can be added.
    /// </summary>
    public required string Status { get; init; }

    public static ProviderDataResponse From(ProviderDataStatus status) =>
        new()
        {
            Status = status switch
            {
                ProviderDataStatus.Loading => "loading",
                ProviderDataStatus.Ready => "ready",
                ProviderDataStatus.Unavailable => "unavailable",
                _ => throw new UnreachableException(),
            },
        };
}

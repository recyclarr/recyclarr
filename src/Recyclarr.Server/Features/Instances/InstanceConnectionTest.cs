using Recyclarr.Config.Models;
using Recyclarr.Server.Api;
using Recyclarr.TrashGuide;

namespace Recyclarr.Server.Features.Instances;

internal sealed record TestInstanceResponse
{
    /// <summary>The version the Sonarr or Radarr instance reports.</summary>
    public required string Version { get; init; }
}

/// <summary>
/// Shared by the two connection test endpoints: one tests settings that are not saved, the other a
/// saved instance. Both connect the way a sync does, store nothing, and answer the same way.
/// </summary>
internal static class InstanceConnectionTest
{
    public const string ResponseDescription =
        "The instance answered with a matching service and version.";

    public static ServiceConfiguration Target(
        SupportedServices service,
        string name,
        string baseUrl,
        string apiKey
    )
    {
        var uri = new Uri(baseUrl.TrimEnd('/'));
        var source = new ApiInstanceSource();
        return service switch
        {
            SupportedServices.Sonarr => new SonarrConfiguration
            {
                InstanceName = name,
                Source = source,
                BaseUrl = uri,
                ApiKey = apiKey,
            },
            SupportedServices.Radarr => new RadarrConfiguration
            {
                InstanceName = name,
                Source = source,
                BaseUrl = uri,
                ApiKey = apiKey,
            },
            _ => throw new ArgumentOutOfRangeException(nameof(service), service, null),
        };
    }

    /// <summary>
    /// Connects to <paramref name="target"/> and returns the response to send: the version, or the
    /// service failure as Problem Details.
    /// </summary>
    public static async Task<IResult> Run(
        HttpContext context,
        InstanceServiceCaller caller,
        ServiceConfiguration target,
        CancellationToken ct
    )
    {
        var result = await caller.Detect(target, ct);
        return result switch
        {
            { Failure: { } failure } => ServiceFailureProblemDetails.Create(context, failure),
            { Value: { } detected } => Results.Ok(
                new TestInstanceResponse { Version = detected.Version.ToString() }
            ),
            _ => throw new InvalidOperationException("A detection returned neither result"),
        };
    }
}

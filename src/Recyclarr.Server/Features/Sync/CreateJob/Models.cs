using FastEndpoints;
using FluentValidation;
using Recyclarr.Server.Api;
using Recyclarr.Server.Features.Guide;
using Recyclarr.TrashGuide;

namespace Recyclarr.Server.Features.Sync.CreateJob;

internal sealed record CreateSyncJobRequest
{
    /// <summary>
    /// Sync only instances of this service: `radarr` or `sonarr`. When omitted, instances of
    /// both services are eligible.
    /// </summary>
    public SupportedServices? Service { get; init; }

    /// <summary>
    /// Names of the configured instances to sync; matching ignores case. When omitted or empty,
    /// every instance of the selected service syncs.
    /// </summary>
    public IReadOnlyCollection<string>? Instances { get; init; }

    /// <summary>
    /// When true, the job computes the changes without applying them to Sonarr or Radarr.
    /// </summary>
    public bool Preview { get; init; }
}

internal sealed record CreateSyncJobResponse
{
    public required Guid Id { get; init; }

    /// <summary>The job status when it was created; see the job resource for the values.</summary>
    public required string Status { get; init; }

    public required DateTimeOffset CreatedAt { get; init; }
}

/// <summary>
/// Problem Details for a rejected sync request. A request that names unknown instances lists the
/// unknown and the available instance names; one that names instances left out of syncs lists
/// those instances with their errors.
/// </summary>
internal sealed record CreateSyncJobProblemDetails : ApiProblemDetails
{
    /// <summary>Requested instance names that no configured instance has.</summary>
    public IReadOnlyList<string>? UnknownInstances { get; init; }

    /// <summary>Names of every instance that syncs can use.</summary>
    public IReadOnlyList<string>? AvailableInstances { get; init; }

    /// <summary>
    /// Requested instances that exist but are left out of syncs because no version of them passed
    /// validation, each with the errors to fix.
    /// </summary>
    public IReadOnlyList<InvalidInstanceResponse>? InvalidInstances { get; init; }
}

internal sealed record InvalidInstanceResponse(string Name, IReadOnlyList<string> Errors);

internal sealed class Validator : Validator<CreateSyncJobRequest>
{
    public Validator()
    {
        RuleFor(x => x.Service)
            .IsInEnum()
            .WithProblem(
                ProblemCodes.ValueNotAllowed,
                GuideRequest.InvalidServiceResponse,
                GuideRequest.AllowedServices
            );
    }
}

using FastEndpoints;
using Recyclarr.Server.Api;
using Recyclarr.Server.Features.Instances.List;
using Recyclarr.Server.Instances;
using Recyclarr.Server.Resources;
using Recyclarr.Server.Sync;

namespace Recyclarr.Server.Features.Instances.Get;

internal sealed record GetInstanceRequest
{
    /// <summary>The instance name; matching ignores case.</summary>
    public string Name { get; init; } = "";
}

internal sealed class Endpoint(
    ResourceCoordinator resources,
    ISyncJobStore jobs,
    ConfigFileNames fileNames
) : Endpoint<GetInstanceRequest, InstanceResponse>
{
    public override void Configure()
    {
        Get("/instances/{name}");

        Description(b =>
            b.Produces<InstanceResponse>().ProducesProblems(404, 503).WithTags("Instances")
        );
        Summary(s =>
        {
            s.Summary = "Get an instance";
            s.Description = "Returns one instance in the same shape as the instance list.";
            s.Responses[200] = "The instance.";
            s.Responses[404] = "No instance has this name.";
        });
    }

    public override async Task HandleAsync(GetInstanceRequest req, CancellationToken ct)
    {
        if (resources.Current.Configuration.Find(req.Name) is not { } state)
        {
            AddError(ProblemCodes.InstanceNotFound.Failure("No instance has this name."));
            await Send.ErrorsAsync(404, ct);
            return;
        }

        var syncState = jobs.SyncStates().GetValueOrDefault(state.Name);
        await Send.OkAsync(InstanceResponse.From(state, syncState, fileNames), ct);
    }
}

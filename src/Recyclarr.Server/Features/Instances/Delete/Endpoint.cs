using FastEndpoints;
using Recyclarr.Config.Models;
using Recyclarr.Server.Api;
using Recyclarr.Server.Instances;
using Recyclarr.Server.Resources;

namespace Recyclarr.Server.Features.Instances.Delete;

internal sealed record DeleteInstanceRequest
{
    /// <summary>The instance name; matching ignores case.</summary>
    public string Name { get; init; } = "";
}

internal sealed class Endpoint(ResourceCoordinator resources, IApiInstanceStore store)
    : Endpoint<DeleteInstanceRequest>
{
    public override void Configure()
    {
        Delete("/instances/{name}");

        Description(b =>
            b.ClearDefaultProduces()
                .Produces(204)
                .ProducesProblems(404, 409, 503)
                .WithTags("Instances")
        );
        Summary(s =>
        {
            s.Summary = "Delete an instance";
            s.Description =
                "Removes an API instance. Syncs stop using it at once; its sync history stays "
                + "and returns if an instance with the same name is added later. YAML instances "
                + "are removed only from their file.";
            s.Responses[204] = "The instance was removed.";
            s.Responses[404] = "No instance has this name.";
            s.Responses[409] = "The instance comes from a YAML file.";
        });
    }

    public override async Task HandleAsync(DeleteInstanceRequest req, CancellationToken ct)
    {
        if (resources.Current.Configuration.Find(req.Name) is not { } state)
        {
            AddError(ProblemCodes.InstanceNotFound.Failure("No instance has this name."));
            await Send.ErrorsAsync(404, ct);
            return;
        }

        if (state.Source is not ApiInstanceSource)
        {
            AddError(
                ProblemCodes.InstanceFromYaml.Failure(
                    $"{state.Name} comes from a YAML file; remove it from the file.",
                    new InstanceProblemData(state.Name)
                )
            );
            await Send.ErrorsAsync(409, ct);
            return;
        }

        var result = resources.WriteApiInstances(
            all =>
                [.. all.Where(x => !x.Name.Equals(state.Name, StringComparison.OrdinalIgnoreCase))],
            written: null,
            () => store.Delete(state.Name)
        );
        if (!result.Accepted)
        {
            InstanceWriteResponses.AddErrors(ValidationFailures, result.Errors);
            await Send.ErrorsAsync(409, ct);
            return;
        }

        await Send.NoContentAsync(ct);
    }
}

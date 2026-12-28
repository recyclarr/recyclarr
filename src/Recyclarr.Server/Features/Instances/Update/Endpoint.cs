using FastEndpoints;
using Recyclarr.Config.Models;
using Recyclarr.Server.Api;
using Recyclarr.Server.Features.Instances.List;
using Recyclarr.Server.Instances;
using Recyclarr.Server.Resources;
using Recyclarr.Server.Sync;

namespace Recyclarr.Server.Features.Instances.Update;

internal sealed class Endpoint(
    ResourceCoordinator resources,
    IApiInstanceStore store,
    ApiInstanceCandidates candidates,
    ISyncJobStore jobs,
    ConfigFileNames fileNames
) : Endpoint<UpdateInstanceRequest, InstanceResponse>
{
    public override void Configure()
    {
        Patch("/instances/{name}");

        Description(b =>
            b.Produces<InstanceResponse>()
                .ProducesProblems(400, 404, 409, 503)
                .WithTags("Instances")
        );
        Summary(s =>
        {
            s.Summary = "Change an instance";
            s.Params["name"] = "The current instance name; matching ignores case.";
            s.Description =
                "Changes an API instance's name, base URL, API key, or whether it is enabled. "
                + "Every instance is checked "
                + "with the change in place, and syncs use the change at once. YAML instances "
                + "change only in their file.";
            s.Responses[200] = "The instance was changed.";
            s.Responses[400] = "The request is not valid, or the change fails a check.";
            s.Responses[404] = "No instance has this name.";
            s.Responses[409] =
                "The instance comes from a YAML file, or another instance has the same name or "
                + "base URL. Nothing was changed.";
        });
    }

    public override async Task HandleAsync(UpdateInstanceRequest req, CancellationToken ct)
    {
        if (resources.Current.Configuration.Find(Route<string>("name") ?? "") is not { } state)
        {
            AddError(ProblemCodes.InstanceNotFound.Failure("No instance has this name."));
            await Send.ErrorsAsync(404, ct);
            return;
        }

        if (state.Source is not ApiInstanceSource)
        {
            AddError(
                ProblemCodes.InstanceFromYaml.Failure(
                    $"{state.Name} comes from a YAML file; change it in the file.",
                    new InstanceProblemData(state.Name)
                )
            );
            await Send.ErrorsAsync(409, ct);
            return;
        }

        var stored = store
            .GetAll()
            .First(x => x.Name.Equals(state.Name, StringComparison.OrdinalIgnoreCase));
        var changed = stored with
        {
            Name = req.NewName ?? stored.Name,
            BaseUrl = req.BaseUrl ?? stored.BaseUrl,
            ApiKey = req.ApiKey ?? stored.ApiKey,
            Enabled = req.Enabled ?? stored.Enabled,
        };

        if (candidates.ToCandidate(changed).Errors is { Count: > 0 } invalid)
        {
            await SendErrorsAsync(400, invalid, ct);
            return;
        }

        var renamedOnto = resources.Current.Configuration.Find(changed.Name);
        if (renamedOnto is not null && renamedOnto.Name != state.Name)
        {
            AddError(InstanceWriteResponses.NameTaken(renamedOnto.Name));
            await Send.ErrorsAsync(409, ct);
            return;
        }

        var result = resources.WriteApiInstances(
            all => [.. all.Select(x => x.Name == stored.Name ? changed : x)],
            changed.Name,
            () => store.Update(stored.Name, changed)
        );
        if (!result.Accepted)
        {
            await SendErrorsAsync(409, result.Errors, ct);
            return;
        }

        await Send.OkAsync(
            InstanceWriteResponses.Current(resources, jobs, fileNames, changed.Name),
            ct
        );
    }

    private async Task SendErrorsAsync(
        int status,
        IEnumerable<InstanceError> errors,
        CancellationToken ct
    )
    {
        InstanceWriteResponses.AddErrors(ValidationFailures, errors);
        await Send.ErrorsAsync(status, ct);
    }
}

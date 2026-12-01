using FastEndpoints;
using Recyclarr.Server.Api;
using Recyclarr.Server.Features.Instances.List;
using Recyclarr.Server.Instances;
using Recyclarr.Server.Resources;
using Recyclarr.Server.Sync;

namespace Recyclarr.Server.Features.Instances.Create;

internal sealed class Endpoint(
    ResourceCoordinator resources,
    IApiInstanceStore store,
    ApiInstanceCandidates candidates,
    ISyncJobStore jobs,
    ConfigFileNames fileNames
) : Endpoint<CreateInstanceRequest, InstanceResponse>
{
    public override void Configure()
    {
        Post("/instances");

        Description(b =>
            b.ClearDefaultProduces()
                .Produces<InstanceResponse>(201)
                .ProducesProblems(400, 409)
                .WithTags("Instances")
        );
        Summary(s =>
        {
            s.Summary = "Add an instance";
            s.Description =
                "Stores a new API instance. Every instance is checked with the new one in place, "
                + "and the instance joins syncs at once. Only connection settings can be set "
                + "today; sections the API cannot set change nothing on the instance during a "
                + "sync.";
            s.Responses[201] = "The instance was stored. `Location` names it.";
            s.Responses[400] = "The request is not valid, or the instance fails a check.";
            s.Responses[409] =
                "Another instance has the same name or base URL, so the instance was not stored.";
        });
    }

    public override async Task HandleAsync(CreateInstanceRequest req, CancellationToken ct)
    {
        var instance = new ApiInstance(req.Name, req.Service, req.BaseUrl, req.ApiKey);
        if (candidates.ToCandidate(instance).Errors is { Count: > 0 } invalid)
        {
            await SendErrorsAsync(400, invalid, ct);
            return;
        }

        if (resources.Current.Configuration.Find(req.Name) is { } existing)
        {
            await SendErrorsAsync(
                409,
                [
                    new InstanceError(
                        InstanceField.Name,
                        $"An instance named {existing.Name} already exists"
                    ),
                ],
                ct
            );
            return;
        }

        var result = resources.WriteApiInstances(
            stored => [.. stored, instance],
            instance.Name,
            () => store.Create(instance)
        );
        if (!result.Accepted)
        {
            await SendErrorsAsync(409, result.Errors, ct);
            return;
        }

        var response = InstanceWriteResponses.Current(resources, jobs, fileNames, instance.Name);
        HttpContext.Response.Headers.Location =
            $"/api/v1/instances/{Uri.EscapeDataString(response.Name)}";
        await Send.ResponseAsync(response, 201, ct);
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

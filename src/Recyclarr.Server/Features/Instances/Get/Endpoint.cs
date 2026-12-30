using FastEndpoints;
using Recyclarr.Server.Api;
using Recyclarr.Server.Features.Instances.List;
using Recyclarr.Server.Instances;
using Recyclarr.Server.Resources;
using Recyclarr.Server.Sync;

namespace Recyclarr.Server.Features.Instances.Get;

internal sealed class Endpoint(
    ResourceCoordinator resources,
    ISyncJobStore jobs,
    ConfigFileNames fileNames,
    LiveVersionReader versions
) : Endpoint<GetInstanceRequest, InstanceDetailResponse>
{
    public override void Configure()
    {
        Get("/instances/{name}");

        Description(b =>
            b.Produces<InstanceDetailResponse>().ProducesProblems(404, 503).WithTags("Instances")
        );
        Summary(s =>
        {
            s.Summary = "Get an instance";
            s.Description =
                "Returns one instance as the instance list shows it, plus the version Sonarr or "
                + "Radarr runs now. The server asks the service during the request, so the "
                + "response can take up to 10 seconds; a service that does not answer never makes "
                + "the request fail.";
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

        var live = state.Active is { } active ? await versions.Read(active, ct) : null;
        var syncState = jobs.SyncStates().GetValueOrDefault(state.Name);
        await Send.OkAsync(
            new InstanceDetailResponse(InstanceResponse.From(state, syncState, fileNames))
            {
                ServiceVersion = live?.Service?.Version.ToString(),
                ServiceFailure = live?.Failure,
            },
            ct
        );
    }
}

using FastEndpoints;
using Recyclarr.Server.Api;
using Recyclarr.Server.Instances;
using Recyclarr.Server.Resources;
using Recyclarr.Server.Sync;

namespace Recyclarr.Server.Features.Instances.List;

internal sealed class Endpoint(
    ResourceCoordinator resources,
    ISyncJobStore jobs,
    ConfigFileNames fileNames
) : EndpointWithoutRequest<ListInstancesResponse>
{
    public override void Configure()
    {
        Get("/instances");

        Description(b =>
            b.Produces<ListInstancesResponse>().ProducesProblems(503).WithTags("Instances")
        );
        Summary(s =>
        {
            s.Summary = "List instances";
            s.Description =
                "Lists every Sonarr and Radarr instance from YAML files and from the API, "
                + "including instances left out of syncs because their configuration is "
                + "invalid. A YAML file that cannot be read has no instances here; it is listed "
                + "as a server diagnostic.";
            s.Responses[200] = "Every instance.";
        });
    }

    public override async Task HandleAsync(CancellationToken ct)
    {
        var syncStates = jobs.SyncStates();
        var instances = resources
            .Current.Configuration.States.Select(x =>
                InstanceResponse.From(x, syncStates.GetValueOrDefault(x.Name), fileNames)
            )
            .ToList();

        await Send.OkAsync(new ListInstancesResponse(instances), ct);
    }
}

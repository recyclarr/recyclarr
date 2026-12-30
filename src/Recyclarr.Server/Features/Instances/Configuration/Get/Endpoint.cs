using FastEndpoints;
using Recyclarr.Server.Api;
using Recyclarr.Server.Resources;

namespace Recyclarr.Server.Features.Instances.Configuration.Get;

internal sealed class Endpoint(
    ResourceCoordinator resources,
    LiveVersionReader versions,
    InstanceConfigurationSource configuration
) : Endpoint<GetInstanceConfigurationRequest, InstanceConfigurationResponse>
{
    public override void Configure()
    {
        Get("/instances/{name}/configuration");

        Description(b =>
            b.Produces<InstanceConfigurationResponse>()
                .ProducesProblems(404, 409, 503)
                .WithTags("Instances")
        );
        Summary(s =>
        {
            s.Summary = "Get an instance's configuration";
            s.Description =
                "Returns everything that syncs use for the instance, with includes and guide "
                + "defaults applied. After a change that fails its checks, it still returns the "
                + "configuration in use. The server asks Sonarr or Radarr for its version during "
                + "the request, so the response can take up to 10 seconds; a service that does "
                + "not answer never makes the request fail.";
            s.Responses[200] = "The configuration.";
            s.Responses[404] = InstanceConfigurationSource.NotFoundDescription;
            s.Responses[409] = InstanceConfigurationSource.NotUsableDescription;
        });
    }

    public override async Task HandleAsync(
        GetInstanceConfigurationRequest req,
        CancellationToken ct
    )
    {
        // Asked before the read below, which must not wait for a service.
        var active = resources.Current.Configuration.Find(req.Name)?.Active;
        var live = active is null ? null : await versions.Read(active, ct);

        var result = await configuration.Read(
            req.Name,
            (reader, config) =>
                InstanceConfigurationResponse.From(
                    reader.Read(config, live?.Service),
                    live?.Failure
                ),
            ct
        );

        if (result.Problem is { } problem)
        {
            AddError(problem.Failure);
            await Send.ErrorsAsync(problem.StatusCode, ct);
            return;
        }

        await Send.OkAsync(result.Value!, ct); // non-null: set when there is no problem
    }
}

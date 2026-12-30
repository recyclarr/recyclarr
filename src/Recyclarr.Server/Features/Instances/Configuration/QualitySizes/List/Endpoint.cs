using FastEndpoints;
using Recyclarr.Server.Api;

namespace Recyclarr.Server.Features.Instances.Configuration.QualitySizes.List;

internal sealed class Endpoint(InstanceConfigurationSource configuration)
    : Endpoint<ListInstanceQualitySizesRequest, ListInstanceQualitySizesResponse>
{
    public override void Configure()
    {
        Get("/instances/{name}/configuration/quality-sizes");

        Description(b =>
            b.Produces<ListInstanceQualitySizesResponse>()
                .ProducesProblems(404, 409, 503)
                .WithTags("Instances")
        );
        Summary(s =>
        {
            s.Summary = "List an instance's quality sizes";
            s.Description =
                "Lists the values of every set of quality sizes that the instance's configuration "
                + "uses: the instance's own, and the ones its profiles set or take from the "
                + "guide. Which of them a profile gets can depend on the Sonarr version; the "
                + "instance configuration tells.";
            s.Responses[200] = "The sets of quality sizes.";
            s.Responses[404] = InstanceConfigurationSource.NotFoundDescription;
            s.Responses[409] = InstanceConfigurationSource.NotUsableDescription;
        });
    }

    public override async Task HandleAsync(
        ListInstanceQualitySizesRequest req,
        CancellationToken ct
    )
    {
        var result = await configuration.Read(
            req.Name,
            (reader, config) => reader.ReadQualitySizes(config),
            ct
        );

        if (result.Problem is { } problem)
        {
            AddError(problem.Failure);
            await Send.ErrorsAsync(problem.StatusCode, ct);
            return;
        }

        await Send.OkAsync(
            new ListInstanceQualitySizesResponse([
                .. (result.Value ?? []).Select(InstanceQualitySizesResponse.From),
            ]),
            ct
        );
    }
}

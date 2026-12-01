using FastEndpoints;
using Recyclarr.Server.Api;

namespace Recyclarr.Server.Features.Instances.Test;

internal sealed class Endpoint(InstanceServiceCaller caller)
    : Endpoint<TestInstanceRequest, TestInstanceResponse>
{
    public override void Configure()
    {
        Post("/instances/test");

        Description(b =>
            b.Produces<TestInstanceResponse>()
                .ProducesProblems(400)
                .Produces<ServiceFailureProblemDetails>(502, "application/problem+json")
                .WithTags("Instances")
        );
        Summary(s =>
        {
            s.Summary = "Test unsaved instance settings";
            s.Description =
                "Connects to a Sonarr or Radarr instance the same way a sync does and returns the "
                + "version it reports. Nothing is stored. To test a saved instance with its "
                + "stored key, use `POST /api/v1/instances/{name}/test`.";
            s.Responses[200] = InstanceConnectionTest.ResponseDescription;
            s.Responses[400] = "The request is not valid.";
            s.Responses[502] = ServiceFailureProblemDetails.ResponseDescription;
        });
    }

    public override async Task HandleAsync(TestInstanceRequest req, CancellationToken ct)
    {
        var target = InstanceConnectionTest.Target(
            req.Service,
            "connection-test",
            req.BaseUrl,
            req.ApiKey
        );
        await Send.ResultAsync(await InstanceConnectionTest.Run(HttpContext, caller, target, ct));
    }
}

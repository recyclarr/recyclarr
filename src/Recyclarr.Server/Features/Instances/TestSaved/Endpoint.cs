using FastEndpoints;
using Recyclarr.Server.Api;
using Recyclarr.Server.Instances;
using Recyclarr.Server.Resources;

namespace Recyclarr.Server.Features.Instances.TestSaved;

internal sealed class Endpoint(
    ResourceCoordinator resources,
    IApiInstanceStore apiStore,
    InstanceServiceCaller caller
) : Endpoint<TestSavedInstanceRequest, TestInstanceResponse>
{
    public override void Configure()
    {
        Post("/instances/{name}/test");

        Description(b =>
            b.Produces<TestInstanceResponse>()
                .ProducesProblems(400, 404, 503)
                .Produces<ServiceFailureProblemDetails>(502, "application/problem+json")
                .WithTags("Instances")
        );
        Summary(s =>
        {
            s.Summary = "Test a saved instance";
            s.Description =
                "Connects to a saved instance the same way a sync does and returns the version it "
                + "reports. Nothing is stored. `baseUrl` and `apiKey` replace the saved values for "
                + "this test only, so a changed base URL can be tested with the stored key "
                + "without the client knowing it.";
            s.Responses[200] = InstanceConnectionTest.ResponseDescription;
            s.Responses[400] =
                "The request is not valid, or the instance has no usable saved base URL or API "
                + "key and the request does not send one.";
            s.Responses[404] = "No instance has this name.";
            s.Responses[502] = ServiceFailureProblemDetails.ResponseDescription;
        });
    }

    public override async Task HandleAsync(TestSavedInstanceRequest req, CancellationToken ct)
    {
        if (resources.Current.Configuration.Find(req.Name) is not { } state)
        {
            AddError(ProblemCodes.InstanceNotFound.Failure("No instance has this name."));
            await Send.ErrorsAsync(404, ct);
            return;
        }

        var baseUrl = req.BaseUrl ?? state.BaseUrl;
        if (baseUrl is null || !InstanceRequestRules.IsHttpUrl(baseUrl))
        {
            AddError(
                ProblemCodes.ValueRequired.Failure(
                    "The instance has no valid saved base URL; send baseUrl.",
                    "baseUrl"
                )
            );
        }

        var apiKey = req.ApiKey ?? StoredKey(state);
        if (string.IsNullOrEmpty(apiKey))
        {
            AddError(
                ProblemCodes.ValueRequired.Failure(
                    "The instance has no saved API key; send apiKey.",
                    "apiKey"
                )
            );
        }

        if (ValidationFailed || baseUrl is null || apiKey is null)
        {
            await Send.ErrorsAsync(400, ct);
            return;
        }

        var target = InstanceConnectionTest.Target(state.Service, state.Name, baseUrl, apiKey);
        await Send.ResultAsync(await InstanceConnectionTest.Run(HttpContext, caller, target, ct));
    }

    // A left-out API instance has no active version, but its stored settings still hold its key.
    private string? StoredKey(InstanceState state) =>
        state.Active?.ApiKey
        ?? apiStore
            .GetAll()
            .FirstOrDefault(x => x.Name.Equals(state.Name, StringComparison.OrdinalIgnoreCase))
            ?.ApiKey;
}

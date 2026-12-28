using FastEndpoints;
using Recyclarr.Server.Resources;

namespace Recyclarr.Server.Features.ProviderData.Get;

internal sealed class Endpoint(ResourceCoordinator resources)
    : EndpointWithoutRequest<ProviderDataResponse>
{
    public override void Configure()
    {
        Get("/provider-data");

        Description(b => b.WithTags("Server"));
        Summary(s =>
        {
            s.Summary = "Get the provider data status";
            s.Description =
                "Returns whether the server has the guides and templates that guide, instance, and "
                + "sync requests need. A server loads them after it starts; until then, those "
                + "requests answer 503. While the status is `loading`, the response has a "
                + "`Retry-After` header with the seconds to wait before asking again.";
            s.Responses[200] = "The status.";
        });
    }

    public override async Task HandleAsync(CancellationToken ct)
    {
        var status = resources.Status;
        if (status == ProviderDataStatus.Loading)
        {
            HttpContext.Response.Headers.RetryAfter = ProviderDataProblems.RetryAfterSeconds;
        }

        await Send.OkAsync(ProviderDataResponse.From(status), ct);
    }
}

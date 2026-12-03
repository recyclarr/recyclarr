using Recyclarr.Sync.Results;

namespace Recyclarr.Server.Api;

// 502 response for a Sonarr or Radarr call that failed outside a sync job (ADR-019). The failure
// category is the same one sync results report for the same cause.
internal sealed record ServiceFailureProblemDetails : ApiProblemDetails
{
    public const string ResponseDescription =
        "The Sonarr or Radarr instance could not complete the call. `failure` tells why.";

    private const string Summary = "The Sonarr or Radarr instance could not complete the request";

    public InstanceFailureCategory Failure { get; init; }

    public static IResult Create(HttpContext context, OperationalFailure failure)
    {
        var category = failure.ToCategory();
        var problem = ErrorResponses.Apply(
            new ServiceFailureProblemDetails
            {
                Title = Summary,
                Failure = category,
                Problems =
                [
                    ProblemCodes.ServiceRequestFailed.Create(
                        $"{Summary}.",
                        new ServiceFailureProblemData(category)
                    ),
                ],
            },
            context,
            StatusCodes.Status502BadGateway
        );

        return TypedResults.Json(
            problem,
            statusCode: StatusCodes.Status502BadGateway,
            contentType: "application/problem+json"
        );
    }
}

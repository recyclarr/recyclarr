using Recyclarr.Server.Api;

namespace Recyclarr.Server.Resources;

/// <summary>
/// Answers 503 to every request that needs provider data while the server has none. What a request
/// needs is decided by what it reads, not by its path.
/// </summary>
internal sealed class ProviderDataProblems(RequestDelegate next)
{
    public const string RetryAfterSeconds = "1";

    public async Task InvokeAsync(HttpContext context)
    {
        try
        {
            await next(context);
        }
        catch (ProviderDataNotReadyException e) when (!context.Response.HasStarted)
        {
            await Respond(context, e);
        }
    }

    private static Task Respond(HttpContext context, ProviderDataNotReadyException e)
    {
        var loading = e.Status == ProviderDataStatus.Loading;
        if (loading)
        {
            context.Response.Headers.RetryAfter = RetryAfterSeconds;
        }

        var problem = ErrorResponses.Apply(
            new ApiProblemDetails
            {
                Title = loading ? "Provider data is still loading" : "Provider data is unavailable",
                Detail = e.Message,
                Problems =
                [
                    loading
                        ? ProblemCodes.ProviderDataLoading.Create(e.Message)
                        : ProblemCodes.ProviderDataUnavailable.Create(
                            e.Message,
                            new ProvidersProblemData(e.MissingProviders)
                        ),
                ],
            },
            context,
            StatusCodes.Status503ServiceUnavailable
        );

        return TypedResults
            .Json(
                problem,
                contentType: "application/problem+json",
                statusCode: StatusCodes.Status503ServiceUnavailable
            )
            .ExecuteAsync(context);
    }
}

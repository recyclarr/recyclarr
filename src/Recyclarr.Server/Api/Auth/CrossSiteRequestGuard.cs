namespace Recyclarr.Server.Api.Auth;

/// <summary>
/// Rejects a request that a browser session authenticates and that changes state unless the
/// browser reports it came from a Recyclarr page (ADR-040).
/// </summary>
/// <remarks>
/// <c>SameSite=Lax</c> keeps the cookie off cross-site requests that change state, but it treats
/// every subdomain of one site as the same site, and homelabs often host other apps on sibling
/// subdomains. Browsers set <c>Sec-Fetch-Site</c> themselves and pages cannot forge it, so it
/// distinguishes the same origin from a sibling. API key requests are not affected: a browser
/// never adds the key on its own.
/// </remarks>
internal sealed class CrossSiteRequestGuard(RequestDelegate next)
{
    public const string FetchSiteHeader = "Sec-Fetch-Site";

    public async Task InvokeAsync(HttpContext context)
    {
        if (
            context.User.Identity?.AuthenticationType == SessionAuthenticationHandler.SchemeName
            && !HttpMethods.IsGet(context.Request.Method)
            && !HttpMethods.IsHead(context.Request.Method)
            && !HttpMethods.IsOptions(context.Request.Method)
            && !IsSameOrigin(context.Request)
        )
        {
            await Reject(context);
            return;
        }

        await next(context);
    }

    public static bool IsSameOrigin(HttpRequest request) =>
        string.Equals(
            request.Headers[FetchSiteHeader],
            "same-origin",
            StringComparison.OrdinalIgnoreCase
        );

    public static Task Reject(HttpContext context)
    {
        const string detail =
            "Requests that change data with a browser session must come from the Recyclarr web "
            + "UI.";
        var problem = ErrorResponses.Apply(
            new ApiProblemDetails
            {
                Detail = detail,
                Problems = [ProblemCodes.CrossSiteRequest.Create(detail)],
            },
            context,
            StatusCodes.Status403Forbidden
        );

        return TypedResults
            .Json(
                problem,
                contentType: "application/problem+json",
                statusCode: StatusCodes.Status403Forbidden
            )
            .ExecuteAsync(context);
    }
}

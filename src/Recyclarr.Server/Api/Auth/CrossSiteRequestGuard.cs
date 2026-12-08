namespace Recyclarr.Server.Api.Auth;

/// <summary>
/// Rejects a request that changes state and that a browser on another site could have sent without
/// the user's intent (ADR-040). A request with a browser session must report that it came from a
/// Recyclarr page. In no-auth mode, where any page can call the API without credentials, a request
/// that a browser marks as coming from another site is rejected.
/// </summary>
/// <remarks>
/// <c>SameSite=Lax</c> keeps the cookie off cross-site requests that change state, but it treats
/// every subdomain of one site as the same site, and homelabs often host other apps on sibling
/// subdomains. Browsers set <c>Sec-Fetch-Site</c> themselves and pages cannot forge it, so it
/// distinguishes the same origin from a sibling. API key requests are not affected: a browser
/// never adds the key on its own. Clients that are not browsers send no such header, so in no-auth
/// mode an unmarked request passes.
/// </remarks>
internal sealed class CrossSiteRequestGuard(RequestDelegate next)
{
    public const string FetchSiteHeader = "Sec-Fetch-Site";

    public async Task InvokeAsync(HttpContext context)
    {
        if (!IsReadOnly(context.Request) && IsUnintended(context))
        {
            await Reject(context);
            return;
        }

        await next(context);
    }

    private static bool IsUnintended(HttpContext context) =>
        context.User.Identity?.AuthenticationType switch
        {
            SessionAuthenticationHandler.SchemeName => !IsSameOrigin(context.Request),
            NoAuthAuthenticationHandler.SchemeName => IsFromAnotherSite(context.Request),
            _ => false,
        };

    private static bool IsReadOnly(HttpRequest request) =>
        HttpMethods.IsGet(request.Method)
        || HttpMethods.IsHead(request.Method)
        || HttpMethods.IsOptions(request.Method);

    public static bool IsSameOrigin(HttpRequest request) =>
        string.Equals(
            request.Headers[FetchSiteHeader],
            "same-origin",
            StringComparison.OrdinalIgnoreCase
        );

    /// <summary>
    /// The browser reports that a page on another site, including a sibling subdomain, sent the
    /// request. False when the header is absent (not a browser) or <c>none</c> (the user typed the
    /// address or used a bookmark).
    /// </summary>
    public static bool IsFromAnotherSite(HttpRequest request)
    {
        var fetchSite = request.Headers[FetchSiteHeader];
        return fetchSite.Count > 0
            && !IsSameOrigin(request)
            && !string.Equals(fetchSite, "none", StringComparison.OrdinalIgnoreCase);
    }

    public static Task Reject(HttpContext context)
    {
        const string detail =
            "Browser requests that change data must come from the Recyclarr web UI.";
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

namespace Recyclarr.Server.Api.Auth;

/// <summary>
/// Rejects a request that changes state and that a page other than the Recyclarr web UI could have
/// made a browser send without the user's intent (ADR-040). A request with a browser session must
/// carry the <see cref="WebUiHeader"/> that the web UI adds. In no-auth mode, where any page can
/// call the API without credentials, a request that a browser sent must carry it too.
/// </summary>
/// <remarks>
/// <c>SameSite=Lax</c> keeps the cookie off cross-site requests that change state, but it treats
/// every subdomain of one site as the same site, and homelabs often host other apps on sibling
/// subdomains. A page can add a custom header only to requests to its own origin, unless the
/// target allows it through CORS, which the server never does; so the header proves that a script
/// on the UI's own origin sent the request. Unlike <c>Sec-Fetch-Site</c>, which browsers send only
/// to HTTPS and localhost addresses, this works over plain HTTP, and unlike comparing
/// <c>Origin</c> with <c>Host</c>, it does not break behind a proxy that rewrites <c>Host</c>.
/// API key requests are not affected: a browser never adds the key on its own.
/// </remarks>
internal sealed class CrossSiteRequestGuard(RequestDelegate next)
{
    /// <summary>
    /// The header the web UI adds to every request. Only its presence matters; the value does not.
    /// </summary>
    public const string WebUiHeader = "X-Recyclarr-Web-UI";

    private const string FetchSiteHeader = "Sec-Fetch-Site";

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
            SessionAuthenticationHandler.SchemeName => !IsFromWebUi(context.Request),
            NoAuthAuthenticationHandler.SchemeName => IsFromBrowserOutsideWebUi(context.Request),
            _ => false,
        };

    private static bool IsReadOnly(HttpRequest request) =>
        HttpMethods.IsGet(request.Method)
        || HttpMethods.IsHead(request.Method)
        || HttpMethods.IsOptions(request.Method);

    private static bool IsFromWebUi(HttpRequest request) =>
        request.Headers.ContainsKey(WebUiHeader);

    /// <summary>
    /// A browser sent the request, but not from the web UI's scripts. Browsers mark every request
    /// that changes state with <c>Origin</c>, and requests to HTTPS addresses with
    /// <c>Sec-Fetch-Site</c>; clients that are not browsers send neither, so this is false for them.
    /// </summary>
    public static bool IsFromBrowserOutsideWebUi(HttpRequest request) =>
        !IsFromWebUi(request)
        && (request.Headers.Origin.Count > 0 || request.Headers.ContainsKey(FetchSiteHeader));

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

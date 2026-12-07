using FastEndpoints;
using Recyclarr.Server.Api;
using Recyclarr.Server.Api.Auth;

namespace Recyclarr.Server.Features.Auth.DeleteSession;

internal sealed class Endpoint(IBrowserSessionStore sessions, ILogger log) : EndpointWithoutRequest
{
    public override void Configure()
    {
        Delete("/auth/session");

        Description(b =>
            b.ClearDefaultProduces().Produces(204).ProducesProblems(404).WithTags("Auth")
        );
        Summary(s =>
        {
            s.Summary = "Sign out";
            s.Description = "Ends the browser session that sent the request and clears its cookie.";
            s.Responses[204] = "Signed out.";
            s.Responses[404] =
                "The request has no browser session: it used the server API key, or the server "
                + "needs no sign-in.";
        });
    }

    public override async Task HandleAsync(CancellationToken ct)
    {
        var sessionId = User.FindFirst(SessionAuthenticationHandler.SessionIdClaim)?.Value;
        if (sessionId is null)
        {
            AddError(ProblemCodes.NoBrowserSession.Failure("The request has no browser session."));
            await Send.ErrorsAsync(404, ct);
            return;
        }

        sessions.Delete(Guid.Parse(sessionId));
        BrowserSessionCookie.Clear(HttpContext.Response);
        log.Information("{Username} signed out", User.Identity?.Name);
        await Send.NoContentAsync(ct);
    }
}

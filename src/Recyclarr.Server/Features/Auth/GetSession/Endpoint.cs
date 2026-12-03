using System.Security.Claims;
using FastEndpoints;
using Recyclarr.Server.Api;
using Recyclarr.Server.Api.Auth;
using Recyclarr.Server.Features.Auth.CreateSession;

namespace Recyclarr.Server.Features.Auth.GetSession;

internal sealed class Endpoint : EndpointWithoutRequest<SessionResponse>
{
    public override void Configure()
    {
        Get("/auth/session");

        Description(b =>
            b.ClearDefaultProduces()
                .Produces<SessionResponse>()
                .ProducesProblems(404)
                .WithTags("Auth")
        );
        Summary(s =>
        {
            s.Summary = "Get the current session";
            s.Description =
                "Returns who is signed in with the browser session that sent the request.";
            s.Responses[200] = "The signed-in user.";
            s.Responses[404] =
                "The request authenticated with the server API key, which has no session.";
        });
    }

    public override async Task HandleAsync(CancellationToken ct)
    {
        if (User.Identity?.AuthenticationType != SessionAuthenticationHandler.SchemeName)
        {
            AddError(
                ProblemCodes.NoBrowserSession.Failure(
                    "The request used the server API key, which has no browser session."
                )
            );
            await Send.ErrorsAsync(404, ct);
            return;
        }

        var username = User.FindFirstValue(ClaimTypes.Name) ?? "";
        await Send.ResponseAsync(new SessionResponse { Username = username }, 200, ct);
    }
}

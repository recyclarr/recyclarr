using FastEndpoints;
using Recyclarr.Server.Api.Auth;

namespace Recyclarr.Server.Features.Auth.GetSignInOptions;

internal sealed class Endpoint(
    // Lazy: endpoints are constructed while routes are mapped, before startup validates settings.
    Lazy<SignInSettings> settings
) : EndpointWithoutRequest<SignInOptionsResponse>
{
    public override void Configure()
    {
        Get("/auth/sign-in-options");

        // Anonymous: the sign-in page reads it before anyone has signed in (ADR-027).
        AllowAnonymous();
        Description(b =>
            b.ClearDefaultProduces().Produces<SignInOptionsResponse>().WithTags("Auth")
        );
        Summary(s =>
        {
            s.Summary = "Get the sign-in options";
            s.Description =
                "Lists the ways a browser can sign in to this server. Needs no authentication.";
            s.Responses[200] = "The sign-in options.";
        });
    }

    public override async Task HandleAsync(CancellationToken ct)
    {
        await Send.ResponseAsync(
            new SignInOptionsResponse
            {
                Methods = settings.Value.Methods,
                AutoRedirect = settings.Value.AutoRedirect,
            },
            200,
            ct
        );
    }
}

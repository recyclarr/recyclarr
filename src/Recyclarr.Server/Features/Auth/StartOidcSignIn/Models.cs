using FastEndpoints;
using Recyclarr.Server.Api;

namespace Recyclarr.Server.Features.Auth.StartOidcSignIn;

internal sealed record StartOidcSignInRequest
{
    /// <summary>
    /// The web UI address to return to after sign-in; empty or left out for none. The server hands
    /// it back unchanged on the sign-in page's address; the web UI decides whether it is safe to
    /// follow.
    /// </summary>
    public string ReturnTo { get; init; } = "";
}

internal sealed record StartOidcSignInResponse
{
    /// <summary>The identity provider address the browser opens to sign in.</summary>
    public required Uri AuthorizationUrl { get; init; }
}

internal sealed class Validator : Validator<StartOidcSignInRequest>
{
    public const int MaximumReturnToLength = 2048;

    public Validator()
    {
        RuleFor(x => x.ReturnTo).LengthAtMost(MaximumReturnToLength);
    }
}

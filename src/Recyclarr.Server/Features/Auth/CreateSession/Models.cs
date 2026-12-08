using FastEndpoints;
using Recyclarr.Server.Api;
using Recyclarr.Server.Api.Auth;

namespace Recyclarr.Server.Features.Auth.CreateSession;

internal sealed record CreateSessionRequest
{
    public required string Username { get; init; }
    public required string Password { get; init; }
}

internal sealed record SessionResponse
{
    /// <summary>The signed-in user.</summary>
    public required string Username { get; init; }
}

internal sealed class Validator : Validator<CreateSessionRequest>
{
    public Validator()
    {
        RuleFor(x => x.Username).Required().LengthAtMost(SignInSettings.MaximumUsernameLength);
        RuleFor(x => x.Password).Required().LengthAtMost(SignInSettings.MaximumPasswordLength);
    }
}

using FastEndpoints;
using FluentValidation;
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
        RuleFor(x => x.Username).NotEmpty().MaximumLength(SignInSettings.MaximumUsernameLength);
        RuleFor(x => x.Password).NotEmpty().MaximumLength(SignInSettings.MaximumPasswordLength);
    }
}

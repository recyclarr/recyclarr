using FastEndpoints;

namespace Recyclarr.Server.Features.Auth.OidcCallback;

/// <summary>
/// The query the identity provider adds to the callback address. No validator: the endpoint
/// answers every request with a redirect, so it checks these itself.
/// </summary>
internal sealed record OidcCallbackRequest
{
    /// <summary>The attempt the provider is returning from.</summary>
    [QueryParam]
    public string? State { get; init; }

    /// <summary>The authorization code to exchange.</summary>
    [QueryParam]
    public string? Code { get; init; }

    /// <summary>The provider's error code, when it did not sign the user in.</summary>
    [QueryParam]
    public string? Error { get; init; }
}

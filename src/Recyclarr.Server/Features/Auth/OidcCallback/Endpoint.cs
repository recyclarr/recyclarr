using Recyclarr.Server.Api.Auth;
using Recyclarr.Server.Api.Auth.Oidc;

namespace Recyclarr.Server.Features.Auth.OidcCallback;

/// <summary>
/// The callback's deprecated address inside API version 1, answered until the next major version
/// for operators whose redirect setting and provider registration still name it.
/// </summary>
internal sealed class Endpoint(
    Lazy<SignInSettings> settings,
    Lazy<IOidcProvider> provider,
    PendingOidcSignIns pending,
    IBrowserSessionStore sessions,
    ILogger log
) : OidcCallbackEndpoint(settings, provider, pending, sessions, log)
{
    public override void Configure()
    {
        ConfigureCallback(
            $"Finish single sign-on (deprecated address; use {OidcSettings.CallbackPath})"
        );
        Description(b =>
            b.WithMetadata(new ObsoleteAttribute($"Use {OidcSettings.CallbackPath} instead."))
        );
    }
}

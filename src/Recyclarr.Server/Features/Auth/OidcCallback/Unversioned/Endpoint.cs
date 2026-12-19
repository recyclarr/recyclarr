using Recyclarr.Server.Api;
using Recyclarr.Server.Api.Auth;
using Recyclarr.Server.Api.Auth.Oidc;

namespace Recyclarr.Server.Features.Auth.OidcCallback.Unversioned;

/// <summary>
/// The callback at its fixed address outside the versioned API, the one operators register with
/// their identity provider.
/// </summary>
[BrowserEndpoint]
internal sealed class Endpoint(
    Lazy<SignInSettings> settings,
    Lazy<IOidcProvider> provider,
    PendingOidcSignIns pending,
    IBrowserSessionStore sessions,
    ILogger log
) : OidcCallbackEndpoint(settings, provider, pending, sessions, log)
{
    public override void Configure() => ConfigureCallback("Finish single sign-on");
}

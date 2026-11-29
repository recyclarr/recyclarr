using System.Security.Claims;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.Options;

namespace Recyclarr.Server.Api.Auth;

/// <summary>
/// Authenticates a request whose session cookie names an active browser session (ADR-040). The
/// identity carries the signed-in username and the session id.
/// </summary>
/// <remarks>
/// Challenges go to <see cref="ApiKeyAuthenticationHandler"/> through
/// <see cref="ServerAuthentication"/>, so every 401 has one shape whichever credential failed.
/// Cross-site protection for requests that change state is <see cref="CrossSiteRequestGuard"/>'s
/// job, because a rejected cross-site request is 403, not 401.
/// </remarks>
internal sealed class SessionAuthenticationHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options,
    ILoggerFactory logger,
    UrlEncoder encoder,
    IBrowserSessionStore sessions,
    SignInSettings settings
) : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    public const string SchemeName = "Session";
    public const string SessionIdClaim = "recyclarr:session_id";

    protected override Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        if (BrowserSessionCookie.Read(Request) is not { } token)
        {
            return Task.FromResult(AuthenticateResult.NoResult());
        }

        var session = sessions.FindActive(
            BrowserSessionCookie.Hash(token),
            settings.SessionLifetime
        );
        if (session is null)
        {
            return Task.FromResult(AuthenticateResult.Fail("Unknown or expired session"));
        }

        var identity = new ClaimsIdentity(
            [
                new Claim(ClaimTypes.Name, session.Username),
                new Claim(SessionIdClaim, session.Id.ToString()),
            ],
            SchemeName
        );
        var ticket = new AuthenticationTicket(new ClaimsPrincipal(identity), SchemeName);
        return Task.FromResult(AuthenticateResult.Success(ticket));
    }
}

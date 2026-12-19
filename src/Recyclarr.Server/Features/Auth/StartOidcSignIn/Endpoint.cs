using System.Globalization;
using FastEndpoints;
using Recyclarr.Server.Api;
using Recyclarr.Server.Api.Auth;
using Recyclarr.Server.Api.Auth.Oidc;

namespace Recyclarr.Server.Features.Auth.StartOidcSignIn;

internal sealed class Endpoint(
    // Lazy: endpoints are constructed while routes are mapped, before startup validates settings,
    // and the provider exists only when OIDC is on.
    Lazy<SignInSettings> settings,
    Lazy<IOidcProvider> provider,
    PendingOidcSignIns pending,
    TimeProvider time,
    ILogger log
) : Endpoint<StartOidcSignInRequest, StartOidcSignInResponse>
{
    public override void Configure()
    {
        Post("/auth/oidc/sign-in");

        // Anonymous: this is how a browser starts single sign-on (ADR-027).
        AllowAnonymous();
        Description(b =>
            b.ClearDefaultProduces()
                .Produces<StartOidcSignInResponse>()
                .ProducesProblems(400, 403, 429, 502)
                .WithTags("Auth")
        );
        Summary(s =>
        {
            s.Summary = "Start single sign-on";
            s.Description =
                "Starts an OIDC sign-in with the server's identity provider and returns the "
                + "provider address for the browser to open. The response sets the short-lived "
                + "`recyclarr_oidc` cookie, which the provider's return to the callback must carry. "
                + "Needs no authentication.";
            s.Responses[200] =
                "The provider address to open; the response sets the attempt cookie.";
            s.Responses[400] = "The return address is too long.";
            s.Responses[403] =
                "Single sign-on is not configured, or the request came from another site.";
            s.Responses[429] =
                "Too many single sign-ons are in progress. `Retry-After` says how many seconds to "
                + "wait.";
            s.Responses[502] = "The server cannot reach the identity provider.";
        });
    }

    public override async Task HandleAsync(StartOidcSignInRequest req, CancellationToken ct)
    {
        // A page on another site must not start a sign-in that the browser then finishes.
        if (CrossSiteRequestGuard.IsFromBrowserOutsideWebUi(HttpContext.Request))
        {
            await CrossSiteRequestGuard.Reject(HttpContext);
            return;
        }

        if (settings.Value.Oidc is not { } oidc)
        {
            AddError(
                ProblemCodes.SignInNotConfigured.Failure(
                    "Single sign-on is not configured on the server."
                )
            );
            await Send.ErrorsAsync(403, ct);
            return;
        }

        var browserToken = BrowserSessionCookie.NewToken();
        var attempt = new PendingOidcSignIn(
            OidcAttemptSecrets.New(),
            PendingOidcSignIns.Hash(browserToken),
            req.ReturnTo is "" ? null : req.ReturnTo,
            time.GetUtcNow()
        );

        if (pending.TryAdd(attempt) is { } wait)
        {
            HttpContext.Response.Headers.RetryAfter = Math.Ceiling(wait.TotalSeconds)
                .ToString(CultureInfo.InvariantCulture);
            AddError(
                ProblemCodes.TooManySignIns.Failure(
                    "Too many single sign-ons are in progress; wait, then try again."
                )
            );
            await Send.ErrorsAsync(429, ct);
            return;
        }

        Uri authorizationUrl;
        try
        {
            authorizationUrl = await provider.Value.GetAuthorizationUrlAsync(attempt.Secrets, ct);
        }
        catch (OidcProviderException e)
        {
            pending.Remove(attempt.Secrets.State);
            log.Warning(e, "Cannot start single sign-on");
            AddError(
                ProblemCodes.IdentityProviderUnavailable.Failure(
                    "The server cannot reach the identity provider."
                )
            );
            await Send.ErrorsAsync(502, ct);
            return;
        }

        OidcAttemptCookie.Write(HttpContext.Response, oidc, browserToken);
        await Send.ResponseAsync(
            new StartOidcSignInResponse { AuthorizationUrl = authorizationUrl },
            200,
            ct
        );
    }
}

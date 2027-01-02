using FastEndpoints;
using Recyclarr.Server.Api;
using Recyclarr.Server.Api.Auth;
using Recyclarr.Server.Api.Auth.Oidc;

namespace Recyclarr.Server.Features.Auth.OidcCallback;

/// <summary>
/// Where the identity provider sends the browser back. It always redirects to the web UI's sign-in
/// page, never to an address from the request, so it cannot be used as an open redirect. The page
/// receives the attempt's return address, plus <c>error</c> naming why sign-in failed.
/// </summary>
/// <remarks>
/// A GET that creates a session: the provider controls this redirect, so it cannot be a POST. The
/// attempt cookie, which only the browser that started the attempt holds, protects it instead of
/// the cross-site guard (ADR-040). One subclass per callback address; both behave the same.
/// </remarks>
internal abstract class OidcCallbackEndpoint(
    // Lazy: endpoints are constructed while routes are mapped, before startup validates settings,
    // and the provider exists only when OIDC is on.
    Lazy<SignInSettings> settings,
    Lazy<IOidcProvider> provider,
    PendingOidcSignIns pending,
    IBrowserSessionStore sessions,
    ILogger log
) : Endpoint<OidcCallbackRequest>
{
    // Callback reasons the web UI words (growable; the UI shows a general message for others).
    private const string Denied = "denied";
    private const string Expired = "expired";
    private const string NotAllowed = "notAllowed";
    private const string Failed = "failed";

    // The server creates the state itself, and far shorter; longer ones are refused before lookup.
    // The code has no limit here: providers choose its length, and Kestrel caps the request line.
    private const int MaximumStateLength = 2048;

    // The session's display name comes from the provider; long names are cut, not refused.
    private const int MaximumNameLength = SignInSettings.MaximumUsernameLength;

    /// <summary>
    /// The route and access rules every callback address shares.
    /// </summary>
    protected void ConfigureCallback(string summary)
    {
        Get(OidcSettings.CallbackPath);

        // Anonymous: the provider sends the browser here before it has a session (ADR-027).
        AllowAnonymous();
        Description(b =>
            b.ClearDefaultProduces().Produces(StatusCodes.Status302Found).WithTags("Auth")
        );
        Summary(s =>
        {
            s.Summary = summary;
            s.Description =
                "The address the identity provider sends the browser back to. It always redirects "
                + "to the web UI's `/sign-in` page with the `returnTo` the sign-in started with. "
                + "On success it sets the `recyclarr_session` cookie; on failure the redirect adds "
                + "`error`: `denied` (the provider did not sign the user in), `expired` (the "
                + "attempt is unknown, expired, or started in another browser), `notAllowed` (the "
                + "user is not the one the server allows), or `failed` (any other failure; the "
                + "server log says why). Clients must treat other `error` values as `failed`. Not "
                + "for API clients.";
            s.Responses[302] = "Redirect to the web UI's sign-in page.";
        });
    }

    public override async Task HandleAsync(OidcCallbackRequest req, CancellationToken ct)
    {
        var state = NonEmpty(req.State);
        var code = NonEmpty(req.Code);
        var error = NonEmpty(req.Error);

        if (settings.Value.Oidc is not { } oidc)
        {
            log.Warning("Single sign-on callback received, but single sign-on is not configured");
            await Send.RedirectAsync(SignInPage(returnTo: null, Failed));
            return;
        }

        var browserToken = OidcAttemptCookie.Read(HttpContext.Request);
        var attempt =
            state is null || browserToken is null || state.Length > MaximumStateLength
                ? null
                : pending.TryTake(state, browserToken);
        if (attempt is null)
        {
            log.Warning(
                "Single sign-on failed: the attempt is unknown, expired, or started in another "
                    + "browser"
            );
            await Finish(oidc, returnTo: null, Expired);
            return;
        }

        if (error is not null)
        {
            log.Warning(
                "Single sign-on failed: the identity provider returned {Error}",
                ClientInput.ForLog(error)
            );
            await Finish(oidc, attempt.ReturnTo, Denied);
            return;
        }

        if (code is null)
        {
            log.Warning("Single sign-on failed: the identity provider sent no code");
            await Finish(oidc, attempt.ReturnTo, Failed);
            return;
        }

        OidcUser user;
        try
        {
            user = await provider.Value.CompleteSignInAsync(code, attempt.Secrets, ct);
        }
        catch (OidcProviderException e)
        {
            log.Warning(e, "Single sign-on failed");
            await Finish(oidc, attempt.ReturnTo, Failed);
            return;
        }

        if (oidc.AllowedUser is { } allowed && !allowed.Allows(user))
        {
            log.Warning(
                "Single sign-on refused for {Name} (subject {Subject}): not the allowed user",
                ClientInput.ForLog(user.Name),
                ClientInput.ForLog(user.Subject)
            );
            await Finish(oidc, attempt.ReturnTo, NotAllowed);
            return;
        }

        var name =
            user.Name.Length > MaximumNameLength ? user.Name[..MaximumNameLength] : user.Name;
        var token = BrowserSessionCookie.NewToken();
        sessions.Create(BrowserSessionCookie.Hash(token), name, SignInMode.Oidc);
        BrowserSessionCookie.Write(HttpContext.Response, token);
        log.Information("{Username} signed in through single sign-on", ClientInput.ForLog(name));
        await Finish(oidc, attempt.ReturnTo, error: null);
    }

    private static string? NonEmpty(string? value) => string.IsNullOrEmpty(value) ? null : value;

    private async Task Finish(OidcSettings oidc, string? returnTo, string? error)
    {
        // Every outcome uses the attempt up, so the cookie has no further purpose.
        OidcAttemptCookie.Clear(HttpContext.Response, oidc);
        await Send.RedirectAsync(SignInPage(returnTo, error));
    }

    private static string SignInPage(string? returnTo, string? error)
    {
        var parameters = new List<KeyValuePair<string, string?>>();
        if (returnTo is not null)
        {
            parameters.Add(new("returnTo", returnTo));
        }

        if (error is not null)
        {
            parameters.Add(new("error", error));
        }

        return $"/sign-in{QueryString.Create(parameters)}";
    }
}

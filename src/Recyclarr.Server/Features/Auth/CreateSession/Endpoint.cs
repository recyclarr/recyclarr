using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using FastEndpoints;
using Recyclarr.Server.Api;
using Recyclarr.Server.Api.Auth;

namespace Recyclarr.Server.Features.Auth.CreateSession;

internal sealed class Endpoint(
    // Lazy: endpoints are constructed while routes are mapped, before startup validates settings.
    Lazy<SignInSettings> settings,
    FailedSignInLimit limit,
    IBrowserSessionStore sessions,
    ILogger log
) : Endpoint<CreateSessionRequest, SessionResponse>
{
    public override void Configure()
    {
        Post("/auth/session");

        // Anonymous: this is how a browser gets its session (ADR-027).
        AllowAnonymous();
        Description(b =>
            b.ClearDefaultProduces()
                .Produces<SessionResponse>()
                .ProducesProblems(400, 401, 403, 429)
                .WithTags("Auth")
        );
        Summary(s =>
        {
            s.Summary = "Sign in";
            s.Description =
                "Signs a browser in with the local user's username and password and sets the "
                + "`recyclarr_session` cookie. Other requests from that browser then authenticate "
                + "with the cookie. Needs no authentication.";
            s.Responses[200] = "Signed in; the response sets the session cookie.";
            s.Responses[400] = "The username or password is missing.";
            s.Responses[401] = "The username or password is wrong.";
            s.Responses[403] =
                "Local sign-in is not configured, or the request came from another site.";
            s.Responses[429] =
                "Too many failed sign-ins. `Retry-After` says how many seconds to wait.";
        });
    }

    public override async Task HandleAsync(CreateSessionRequest req, CancellationToken ct)
    {
        // A page on another site must not sign the browser in as someone else. Clients that are
        // not browsers send no such header.
        var fetchSite = HttpContext.Request.Headers[CrossSiteRequestGuard.FetchSiteHeader];
        if (
            fetchSite.Count > 0
            && !CrossSiteRequestGuard.IsSameOrigin(HttpContext.Request)
            && fetchSite != "none"
        )
        {
            await CrossSiteRequestGuard.Reject(HttpContext);
            return;
        }

        if (settings.Value.LocalUser is not { } user)
        {
            AddError(
                ProblemCodes.SignInNotConfigured.Failure(
                    "Local sign-in is not configured on the server."
                )
            );
            await Send.ErrorsAsync(403, ct);
            return;
        }

        if (limit.TryStartAttempt() is { } wait)
        {
            HttpContext.Response.Headers.RetryAfter = Math.Ceiling(wait.TotalSeconds)
                .ToString(CultureInfo.InvariantCulture);
            AddError(
                ProblemCodes.TooManySignIns.Failure(
                    "Too many failed sign-ins; wait, then try again."
                )
            );
            await Send.ErrorsAsync(429, ct);
            return;
        }

        var matches = Matches(user, req);
        limit.EndAttempt(failed: !matches);
        if (!matches)
        {
            log.Warning("Failed sign-in for username {Username}", ForLog(req.Username));
            AddError(ProblemCodes.WrongCredentials.Failure("The username or password is wrong."));
            await Send.ErrorsAsync(401, ct);
            return;
        }

        var token = BrowserSessionCookie.NewToken();
        sessions.Create(BrowserSessionCookie.Hash(token), user.Username);
        BrowserSessionCookie.Write(HttpContext.Response, token);
        log.Information("{Username} signed in", user.Username);
        await Send.ResponseAsync(new SessionResponse { Username = user.Username }, 200, ct);
    }

    // Both fields are compared every time, as fixed-length hashes, so response timing reveals
    // neither which field was wrong nor how much of it matched.
    private static bool Matches(LocalUser user, CreateSessionRequest req)
    {
        var username = Equal(user.Username, req.Username);
        var password = Equal(user.Password, req.Password);
        return username & password;
    }

    // Anyone can send any username. Control characters are escaped so a value cannot start a fake
    // log line, and the length is capped so failures cannot fill the disk.
    private static string ForLog(string username)
    {
        const int maxLength = 100;
        var value = new StringBuilder();
        foreach (var c in username.Take(maxLength))
        {
            if (char.IsControl(c))
            {
                value.Append(CultureInfo.InvariantCulture, $"\\u{(int)c:x4}");
            }
            else
            {
                value.Append(c);
            }
        }

        return username.Length > maxLength ? value.Append("...").ToString() : value.ToString();
    }

    private static bool Equal(string expected, string actual) =>
        CryptographicOperations.FixedTimeEquals(
            SHA256.HashData(Encoding.UTF8.GetBytes(expected)),
            SHA256.HashData(Encoding.UTF8.GetBytes(actual))
        );
}

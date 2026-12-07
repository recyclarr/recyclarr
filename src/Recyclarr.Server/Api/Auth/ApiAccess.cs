using Recyclarr.Server.Api.Auth.Oidc;

namespace Recyclarr.Server.Api.Auth;

/// <summary>
/// Who may call <c>/api</c>, chosen once at startup from <see cref="SignInSettings"/>: callers that
/// present credentials (ADR-027, ADR-040), or anyone in no-auth mode.
/// </summary>
/// <remarks>
/// The composition root picks the variant; code elsewhere never asks which mode is on. Resolving it
/// validates the settings the variant needs, so startup fails before any request is served.
/// </remarks>
internal closed class ApiAccess
{
    /// <summary>
    /// The authentication scheme that judges this request.
    /// </summary>
    public abstract string SelectScheme(HttpContext context);

    /// <summary>
    /// Logs what an operator must know about this access on every start, once the configured log
    /// outputs exist.
    /// </summary>
    public abstract void LogStartupWarnings();
}

/// <summary>
/// Every request presents the server API key or a browser session. A request with an
/// <c>Authorization</c> header is judged by the key alone, a request with only a session cookie by
/// the session.
/// </summary>
internal sealed class CredentialAccess(SignInSettings settings, ILogger log) : ApiAccess
{
    public override string SelectScheme(HttpContext context) =>
        context.Request.Headers.Authorization.Count == 0
        && BrowserSessionCookie.Read(context.Request) is not null
            ? SessionAuthenticationHandler.SchemeName
            : ApiKeyAuthenticationHandler.SchemeName;

    public override void LogStartupWarnings()
    {
        if (settings.Oidc is not { AllowedUser: null })
        {
            return;
        }

        log.Warning(
            "Neither {SubjectVariable} nor {EmailVariable} is set: every user your identity "
                + "provider accepts can sign in to the web UI and change your Sonarr and Radarr "
                + "instances",
            OidcSettings.AllowedSubjectVariable,
            OidcSettings.AllowedEmailVariable
        );
    }
}

/// <summary>
/// No-auth mode: every request is served without credentials; any key or session cookie it carries
/// is ignored. The operator's network decides who reaches the server (ADR-032).
/// </summary>
internal sealed class NoAuthAccess(ILogger log) : ApiAccess
{
    public override string SelectScheme(HttpContext context) =>
        NoAuthAuthenticationHandler.SchemeName;

    public override void LogStartupWarnings()
    {
        log.Warning(
            "{Variable} is on: the web UI asks for no sign-in and the API checks no API key, so "
                + "anyone who can reach the API port can change your Sonarr and Radarr instances",
            SignInSettings.DisabledVariable
        );
    }
}

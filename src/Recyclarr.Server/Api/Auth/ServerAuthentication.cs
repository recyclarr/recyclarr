using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace Recyclarr.Server.Api.Auth;

/// <summary>
/// Authentication for <c>/api</c>: a caller presents the server API key (ADR-027) or a browser
/// session cookie (ADR-040). The default scheme picks one per request: a request with an
/// <c>Authorization</c> header is judged by the key alone, a request with only a session cookie by
/// the session. Every challenge uses the key's 401 response.
/// </summary>
internal static class ServerAuthentication
{
    public const string SchemeName = "ApiKeyOrSession";

    extension(IServiceCollection services)
    {
        public void AddServerAuthentication()
        {
            // AddAuthentication() would also register ASP.NET data protection, which only
            // ASP.NET's cookie and remote sign-in schemes use. Its startup service creates a key
            // ring and, with no persistent key storage configured, warns on every start. Neither
            // scheme here encrypts anything: the key is compared and the session cookie is an
            // opaque token. They need only the authentication core, URL encoding, and a clock. A
            // dependency that later needs data protection fails to resolve its provider instead of
            // silently getting keys that a restart discards.
            services.AddAuthenticationCore(o => o.DefaultScheme = SchemeName);
            services.AddWebEncoders();
            services.TryAddSingleton(TimeProvider.System);

            var builder = new AuthenticationBuilder(services);
            builder.AddScheme<AuthenticationSchemeOptions, ApiKeyAuthenticationHandler>(
                ApiKeyAuthenticationHandler.SchemeName,
                configureOptions: null
            );
            builder.AddScheme<AuthenticationSchemeOptions, SessionAuthenticationHandler>(
                SessionAuthenticationHandler.SchemeName,
                configureOptions: null
            );
            builder.AddPolicyScheme(SchemeName, displayName: null, o =>
            {
                o.ForwardDefaultSelector = SelectScheme;
                o.ForwardChallenge = ApiKeyAuthenticationHandler.SchemeName;
            });
            services.AddAuthorization();
        }
    }

    private static string SelectScheme(HttpContext context) =>
        context.Request.Headers.Authorization.Count == 0
        && BrowserSessionCookie.Read(context.Request) is not null
            ? SessionAuthenticationHandler.SchemeName
            : ApiKeyAuthenticationHandler.SchemeName;
}

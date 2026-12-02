using Microsoft.AspNetCore.StaticFiles;
using Microsoft.Net.Http.Headers;
using Recyclarr.Server.Observability;

namespace Recyclarr.Server.WebUi;

/// <summary>
/// Serves the web UI on the API port, at the same origin as <c>/api</c> (ADR-039). UI files are
/// anonymous. A path outside <c>/api</c> that matches no file and has no file extension returns
/// <c>index.html</c>, so the UI's own page URLs load directly; paths under <c>/api</c> and the
/// management port's paths never do.
/// </summary>
/// <remarks>
/// Vite names every file under <c>assets/</c> after its content hash, so browsers may keep those
/// forever. <c>index.html</c> is revalidated on each load, so the next load after a server upgrade
/// gets the new UI.
/// </remarks>
internal static class WebUiHosting
{
    private const string NotApiConstraint = "notapi";

    extension(IServiceCollection services)
    {
        public void AddWebUi()
        {
            services.Configure<RouteOptions>(o =>
                o.SetParameterPolicy<NotApiRouteConstraint>(NotApiConstraint)
            );
        }
    }

    extension(WebApplication app)
    {
        public void UseWebUi()
        {
            var files = app.Services.GetRequiredService<WebUiFiles>();
            if (!files.HasIndex)
            {
                return;
            }

            var options = new StaticFileOptions
            {
                FileProvider = files.Provider,
                OnPrepareResponse = SetCacheControl,
            };

            app.UseStaticFiles(options);
            app.MapFallbackToFile(
                    $"{{*path:nonfile:{NotApiConstraint}}}",
                    WebUiFiles.IndexFile,
                    options
                )
                .WithMetadata(new HttpMethodMetadata([HttpMethods.Get, HttpMethods.Head]));
        }
    }

    private static void SetCacheControl(StaticFileResponseContext context)
    {
        context.Context.Response.Headers[HeaderNames.CacheControl] =
            context.Context.Request.Path.StartsWithSegments(
                "/assets",
                StringComparison.OrdinalIgnoreCase
            )
                ? "public, max-age=31536000, immutable"
                : "no-cache";
    }

    /// <summary>
    /// Keeps the UI fallback route from matching paths under <c>/api</c> and the management
    /// port's paths, so they keep their 404 on the API port.
    /// </summary>
    private sealed class NotApiRouteConstraint : IRouteConstraint
    {
        public bool Match(
            HttpContext? httpContext,
            IRouter? route,
            string routeKey,
            RouteValueDictionary values,
            RouteDirection routeDirection
        )
        {
            var path = values.TryGetValue(routeKey, out var value) ? value as string : null;
            return path is null
                || !(
                    path.Equals("api", StringComparison.OrdinalIgnoreCase)
                    || path.StartsWith("api/", StringComparison.OrdinalIgnoreCase)
                    || ManagementPipeline.Paths.Contains($"/{path}")
                );
        }
    }
}

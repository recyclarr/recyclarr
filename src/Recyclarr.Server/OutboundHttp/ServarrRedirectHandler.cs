using System.Net;
using Recyclarr.Logging;

namespace Recyclarr.Server.OutboundHttp;

/// <summary>
/// Follows a redirect from Sonarr or Radarr only when the same request can safely be sent again:
/// the target is on the same host, and the status (307 or 308) keeps the method and body.
/// </summary>
/// <remarks>
/// <para>
/// Sonarr and Radarr answer with such a redirect when <c>base_url</c> lacks their URL base, and
/// configurations have relied on that. Every other redirect is returned to the caller, where it
/// fails the instance.
/// </para>
/// <para>
/// The redirect handling built into .NET is not used because it sends the <c>X-Api-Key</c> header
/// to any host, such as a login provider, and turns a POST into a GET on 301 and 302, so a create
/// request would create nothing.
/// </para>
/// </remarks>
internal sealed class ServarrRedirectHandler(ILogger log) : DelegatingHandler
{
    // A reverse proxy and the service can each add one redirect; more than a few is a loop
    private const int MaxRedirects = 5;

    protected override async Task<HttpResponseMessage> SendAsync(
        HttpRequestMessage request,
        CancellationToken cancellationToken
    )
    {
        if (request.Content is { } content)
        {
            // The body must still be readable when the request is sent again
            await content.LoadIntoBufferAsync(cancellationToken);
        }

        for (var followed = 0; ; followed++)
        {
            var response = await base.SendAsync(request, cancellationToken);
            if ((int)response.StatusCode is < 300 or >= 400)
            {
                return response;
            }

            // non-null: HttpRequestMessage.RequestUri is always set by Refit/HttpClient
            var source = request.RequestUri!;
            var target = response.Headers.Location is { } location
                ? new Uri(source, location)
                : null;

            if (
                target is null
                || followed == MaxRedirects
                || !CanFollow(response.StatusCode, source, target)
            )
            {
                log.Warning(
                    "HTTP redirect received from {Url} to {Location} and not followed; "
                        + "this indicates a problem with your URL and/or reverse proxy",
                    Sanitize.Url(source),
                    target is null ? null : Sanitize.Url(target)
                );
                return response;
            }

            WarnFollowed(source, target);
            response.Dispose();
            request.RequestUri = target;
        }
    }

    private static bool CanFollow(HttpStatusCode status, Uri source, Uri target)
    {
        return status is HttpStatusCode.TemporaryRedirect or HttpStatusCode.PermanentRedirect
            && string.Equals(source.IdnHost, target.IdnHost, StringComparison.OrdinalIgnoreCase)
            && (
                target.Scheme == Uri.UriSchemeHttps
                || (target.Scheme == Uri.UriSchemeHttp && source.Scheme == Uri.UriSchemeHttp)
            )
            && !KeepsWrongPath(source, target);
    }

    /// <summary>
    /// Whether <c>base_url</c> has a path that is not the service's URL base. The service then puts
    /// its URL base in front of the wrong path, and the target answers with a web page, not JSON.
    /// </summary>
    private static bool KeepsWrongPath(Uri source, Uri target)
    {
        // Every Sonarr and Radarr API path starts with /api/, so anything before it is base_url's
        return AddedUrlBase(source, target) is not null
            && !source.AbsolutePath.StartsWith("/api/", StringComparison.Ordinal);
    }

    private static string? AddedUrlBase(Uri source, Uri target)
    {
        return
            target.AbsolutePath.Length > source.AbsolutePath.Length
            && target.AbsolutePath.EndsWith(source.AbsolutePath, StringComparison.Ordinal)
            ? target.AbsolutePath[..^source.AbsolutePath.Length]
            : null;
    }

    private void WarnFollowed(Uri source, Uri target)
    {
        if (AddedUrlBase(source, target) is { } urlBase)
        {
            log.Warning(
                "The service redirected a request because base_url is missing its URL base; "
                    + "add {UrlBase} to the end of base_url",
                urlBase
            );
            return;
        }

        log.Warning(
            "HTTP redirect followed from {Url} to {Location}; change base_url to the address the "
                + "service redirects to",
            Sanitize.Url(source),
            Sanitize.Url(target)
        );
    }
}

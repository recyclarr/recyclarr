using Microsoft.Net.Http.Headers;

namespace Recyclarr.Server.Hosting;

/// <summary>
/// Forbids browsers to show any response from the API port inside a frame on another page, so a
/// page cannot load the signed-in web UI in a hidden frame and trick the user into clicking it
/// (clickjacking).
/// </summary>
/// <remarks>
/// The session cookie's <c>SameSite=Lax</c> does not cover this: a page on a sibling subdomain is
/// the same site, so its frame gets the cookie, and in no-auth mode any page's frame needs no
/// cookie. <see cref="Api.Auth.CrossSiteRequestGuard"/> does not either, because requests from
/// inside the frame come from the UI's own origin. CSP <c>frame-ancestors 'none'</c> is the
/// current control; <c>X-Frame-Options: DENY</c> covers browsers that predate it. Every response
/// gets both, set as the response starts so error handling that clears headers keeps them. The
/// cost is that dashboards that embed apps in frames (Organizr, for example) cannot show the web UI.
/// </remarks>
internal static class FramingDenial
{
    extension(IApplicationBuilder app)
    {
        public void UseFramingDenial()
        {
            app.Use(
                (context, next) =>
                {
                    context.Response.OnStarting(() =>
                    {
                        var headers = context.Response.Headers;
                        headers[HeaderNames.ContentSecurityPolicy] = "frame-ancestors 'none'";
                        headers[HeaderNames.XFrameOptions] = "DENY";
                        return Task.CompletedTask;
                    });
                    return next(context);
                }
            );
        }
    }
}

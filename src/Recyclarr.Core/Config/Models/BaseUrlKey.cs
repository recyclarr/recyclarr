namespace Recyclarr.Config.Models;

/// <summary>
/// The form of a base URL used to find instances that point at the same Sonarr or Radarr server.
/// Two URLs that differ only in the case of the scheme or host, a default port, or a trailing
/// slash name the same server.
/// </summary>
public static class BaseUrlKey
{
    public static string Of(Uri baseUrl) =>
        baseUrl
            .GetComponents(UriComponents.SchemeAndServer | UriComponents.Path, UriFormat.UriEscaped)
            .TrimEnd('/');
}

using Recyclarr.Config.Models;

namespace Recyclarr.Core.TestLibrary;

public static class NewConfig
{
    public static RadarrConfiguration Radarr()
    {
        return new RadarrConfiguration { InstanceName = "", Source = new ApiInstanceSource() };
    }

    public static SonarrConfiguration Sonarr()
    {
        return new SonarrConfiguration { InstanceName = "", Source = new ApiInstanceSource() };
    }
}

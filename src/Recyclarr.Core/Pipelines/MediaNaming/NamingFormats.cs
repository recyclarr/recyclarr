using Recyclarr.Config.Models;
using Recyclarr.Pipelines.MediaNaming.Radarr;
using Recyclarr.Pipelines.MediaNaming.Sonarr;
using Recyclarr.ResourceProviders.Domain;

namespace Recyclarr.Pipelines.MediaNaming;

/// <summary>
/// The guide format a naming setting asks for. <see cref="Key"/> is the name the configuration
/// gives, null when it sets none. <see cref="Pattern"/> is null when the guide has no such format.
/// </summary>
internal sealed record NamingFormat(string? Key, string? Pattern)
{
    public bool IsMissingFromGuide => Key is not null && Pattern is null;
}

/// <summary>Finds the format each Sonarr naming setting asks for in the guide.</summary>
internal class SonarrNamingFormats(MediaNamingResourceQuery guide, SonarrConfiguration config)
{
    // Sonarr v4 and later use the guide's variants with this suffix where it has them.
    private const string KeySuffix = ":4";

    public NamingFormat Resolve(SonarrNamingFormatField field)
    {
        var formats = guide.GetSonarr();
        var naming = config.MediaNaming;

        return field switch
        {
            SonarrNamingFormatField.SeriesFolderFormat => Find(formats.Series, naming.Series),
            SonarrNamingFormatField.SeasonFolderFormat => Find(formats.Season, naming.Season),
            SonarrNamingFormatField.StandardEpisodeFormat => Find(
                formats.Episodes.Standard,
                naming.Episodes?.Standard,
                KeySuffix
            ),
            SonarrNamingFormatField.DailyEpisodeFormat => Find(
                formats.Episodes.Daily,
                naming.Episodes?.Daily,
                KeySuffix
            ),
            SonarrNamingFormatField.AnimeEpisodeFormat => Find(
                formats.Episodes.Anime,
                naming.Episodes?.Anime,
                KeySuffix
            ),
            _ => throw new ArgumentOutOfRangeException(nameof(field), field, null),
        };
    }

    private static NamingFormat Find(
        IReadOnlyDictionary<string, string> formats,
        string? key,
        string? suffix = null
    ) => new(key, NamingFormatLookup.ObtainFormat(formats, key, suffix));
}

/// <summary>Finds the format each Radarr naming setting asks for in the guide.</summary>
internal class RadarrNamingFormats(MediaNamingResourceQuery guide, RadarrConfiguration config)
{
    public NamingFormat Resolve(RadarrNamingFormatField field)
    {
        var formats = guide.GetRadarr();
        var naming = config.MediaNaming;

        return field switch
        {
            RadarrNamingFormatField.StandardMovieFormat => Find(
                formats.File,
                naming.Movie?.Standard
            ),
            RadarrNamingFormatField.MovieFolderFormat => Find(formats.Folder, naming.Folder),
            _ => throw new ArgumentOutOfRangeException(nameof(field), field, null),
        };
    }

    private static NamingFormat Find(IReadOnlyDictionary<string, string> formats, string? key) =>
        new(key, NamingFormatLookup.ObtainFormat(formats, key));
}

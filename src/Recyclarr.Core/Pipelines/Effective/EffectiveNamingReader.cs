using Recyclarr.Config.Models;
using Recyclarr.Pipelines.MediaNaming;
using Recyclarr.Pipelines.MediaNaming.Radarr;
using Recyclarr.Pipelines.MediaNaming.Sonarr;
using Recyclarr.Servarr.MediaNaming;

namespace Recyclarr.Pipelines.Effective;

/// <summary>
/// Lists every naming setting a service has, including the ones nothing sets, in the order its own
/// settings page shows them. DI selects the implementation by service.
/// </summary>
internal interface IEffectiveNamingReader
{
    IReadOnlyList<EffectiveNamingSetting> Read();
}

internal class SonarrEffectiveNamingReader(SonarrNamingFormats formats, SonarrConfiguration config)
    : IEffectiveNamingReader
{
    public IReadOnlyList<EffectiveNamingSetting> Read() =>
        [
            new EffectiveNamingToggle
            {
                Setting = nameof(SonarrNamingData.RenameEpisodes),
                Value = config.MediaNaming.Episodes?.Rename,
            },
            Format(SonarrNamingFormatField.StandardEpisodeFormat),
            Format(SonarrNamingFormatField.DailyEpisodeFormat),
            Format(SonarrNamingFormatField.AnimeEpisodeFormat),
            Format(SonarrNamingFormatField.SeriesFolderFormat),
            Format(SonarrNamingFormatField.SeasonFolderFormat),
        ];

    private EffectiveNamingFormat Format(SonarrNamingFormatField field) =>
        EffectiveNamingFormat.From(field.ToString(), formats.Resolve(field));
}

internal class RadarrEffectiveNamingReader(RadarrNamingFormats formats, RadarrConfiguration config)
    : IEffectiveNamingReader
{
    public IReadOnlyList<EffectiveNamingSetting> Read() =>
        [
            new EffectiveNamingToggle
            {
                Setting = nameof(RadarrNamingData.RenameMovies),
                Value = config.MediaNaming.Movie?.Rename,
            },
            Format(RadarrNamingFormatField.StandardMovieFormat),
            Format(RadarrNamingFormatField.MovieFolderFormat),
        ];

    private EffectiveNamingFormat Format(RadarrNamingFormatField field) =>
        EffectiveNamingFormat.From(field.ToString(), formats.Resolve(field));
}

using Recyclarr.Config.Models;
using Recyclarr.Pipelines.MediaNaming;
using Recyclarr.Pipelines.MediaNaming.Sonarr;
using Recyclarr.Servarr.MediaNaming;

namespace Recyclarr.Pipelines.Plan.Components;

internal class SonarrMediaNamingPlanner(SonarrNamingFormats formats, SonarrConfiguration config)
    : IMediaNamingPlanner
{
    public PlannedMediaNaming? Plan(PlanningContext context)
    {
        var mismatches = new List<SonarrNamingReferenceMismatchOutcome>();
        var data = BuildData(mismatches, context);

        if (!data.HasValues() && mismatches.Count == 0)
        {
            return null;
        }

        return new PlannedSonarrMediaNaming { Data = data, Mismatches = mismatches.AsReadOnly() };
    }

    private SonarrNamingData BuildData(
        List<SonarrNamingReferenceMismatchOutcome> mismatches,
        PlanningContext context
    )
    {
        string? Resolve(SonarrNamingFormatField field)
        {
            var format = formats.Resolve(field);
            if (format is { IsMissingFromGuide: true, Key: { } key })
            {
                mismatches.Add(new SonarrNamingReferenceMismatchOutcome(field, key));
                context.Add(new InvalidNamingFormatOutcome(DisplayName(field), key));
            }

            return format.Pattern;
        }

        return new SonarrNamingData
        {
            SeasonFolderFormat = Resolve(SonarrNamingFormatField.SeasonFolderFormat),
            SeriesFolderFormat = Resolve(SonarrNamingFormatField.SeriesFolderFormat),
            StandardEpisodeFormat = Resolve(SonarrNamingFormatField.StandardEpisodeFormat),
            DailyEpisodeFormat = Resolve(SonarrNamingFormatField.DailyEpisodeFormat),
            AnimeEpisodeFormat = Resolve(SonarrNamingFormatField.AnimeEpisodeFormat),
            RenameEpisodes = config.MediaNaming.Episodes?.Rename,
        };
    }

    private static string DisplayName(SonarrNamingFormatField field) =>
        field switch
        {
            SonarrNamingFormatField.SeriesFolderFormat => "Series Folder Format",
            SonarrNamingFormatField.SeasonFolderFormat => "Season Folder Format",
            SonarrNamingFormatField.StandardEpisodeFormat => "Standard Episode Format",
            SonarrNamingFormatField.DailyEpisodeFormat => "Daily Episode Format",
            SonarrNamingFormatField.AnimeEpisodeFormat => "Anime Episode Format",
            _ => throw new ArgumentOutOfRangeException(nameof(field), field, null),
        };
}

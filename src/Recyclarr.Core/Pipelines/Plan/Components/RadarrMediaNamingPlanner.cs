using Recyclarr.Config.Models;
using Recyclarr.Pipelines.MediaNaming;
using Recyclarr.Pipelines.MediaNaming.Radarr;
using Recyclarr.Servarr.MediaNaming;

namespace Recyclarr.Pipelines.Plan.Components;

internal class RadarrMediaNamingPlanner(RadarrNamingFormats formats, RadarrConfiguration config)
    : IMediaNamingPlanner
{
    public PlannedMediaNaming? Plan(PlanningContext context)
    {
        var mismatches = new List<RadarrNamingReferenceMismatchOutcome>();
        var data = BuildData(mismatches, context);

        if (!data.HasValues() && mismatches.Count == 0)
        {
            return null;
        }

        return new PlannedRadarrMediaNaming { Data = data, Mismatches = mismatches.AsReadOnly() };
    }

    private RadarrNamingData BuildData(
        List<RadarrNamingReferenceMismatchOutcome> mismatches,
        PlanningContext context
    )
    {
        string? Resolve(RadarrNamingFormatField field)
        {
            var format = formats.Resolve(field);
            if (format is { IsMissingFromGuide: true, Key: { } key })
            {
                mismatches.Add(new RadarrNamingReferenceMismatchOutcome(field, key));
                context.Add(new InvalidNamingFormatOutcome(DisplayName(field), key));
            }

            return format.Pattern;
        }

        return new RadarrNamingData
        {
            StandardMovieFormat = Resolve(RadarrNamingFormatField.StandardMovieFormat),
            MovieFolderFormat = Resolve(RadarrNamingFormatField.MovieFolderFormat),
            RenameMovies = config.MediaNaming.Movie?.Rename,
        };
    }

    private static string DisplayName(RadarrNamingFormatField field) =>
        field switch
        {
            RadarrNamingFormatField.StandardMovieFormat => "Standard Movie Format",
            RadarrNamingFormatField.MovieFolderFormat => "Movie Folder Format",
            _ => throw new ArgumentOutOfRangeException(nameof(field), field, null),
        };
}

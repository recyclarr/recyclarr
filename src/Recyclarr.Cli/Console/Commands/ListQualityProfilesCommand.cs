using System.ComponentModel;
using System.Diagnostics.CodeAnalysis;
using Recyclarr.Cli.Console.Helpers;
using Recyclarr.Cli.Server;
using Recyclarr.Client.V1;
using Recyclarr.Platform;
using Spectre.Console;
using Spectre.Console.Cli;
using Spectre.Console.Rendering;

namespace Recyclarr.Cli.Console.Commands;

[Description("List quality profiles in the guide for a particular service.")]
internal class ListQualityProfilesCommand(
    ILogger log,
    IAnsiConsole console,
    StandardStreams streams,
    ServerConnectionFactory connections
) : AsyncCommand<ListQualityProfilesCommand.CliSettings>
{
    [SuppressMessage("Design", "CA1034:Nested types should not be visible")]
    internal class CliSettings : ListCommandSettings
    {
        [CommandArgument(0, "<service_type>")]
        [EnumDescription<SupportedServices>("The service type to obtain information about.")]
        public SupportedServices Service { get; init; }

        [CommandOption("--filter")]
        [Description("Filter profiles by name (case-insensitive substring match)")]
        public string? Filter { get; init; }

        [CommandOption("--details")]
        [Description("Show custom formats included in each quality profile")]
        public bool Details { get; init; }
    }

    public override async Task<int> ExecuteAsync(
        CommandContext context,
        CliSettings settings,
        CancellationToken ct
    )
    {
        await using var connection = await connections.ConnectAsync(ct);
        var response = await connection.Guide.QualityProfiles(settings.Service, ct);
        var profiles = response.ContentOrThrow().Items.OrderBy(p => p.Name).ToList();

        if (settings.Filter is not null)
        {
            profiles = profiles
                .Where(p => p.Name.Contains(settings.Filter, StringComparison.OrdinalIgnoreCase))
                .ToList();
        }

        log.Debug("Found {Count} quality profiles for {Service}", profiles.Count, settings.Service);
        log.Information("Quality profiles: {@QualityProfiles}", profiles.Select(p => p.TrashId));

        if (settings.IsTsv)
        {
            OutputTsv(profiles);
        }
        else
        {
            OutputTable(profiles, settings);
        }

        return (int)ExitStatus.Succeeded;
    }

    private void OutputTsv(IReadOnlyCollection<GuideQualityProfileSummaryResponse> profiles)
    {
        foreach (var profile in profiles)
        {
            streams.Out.WriteLine($"{profile.TrashId}\t{profile.Name}\t{profile.TrashUrl}");
        }
    }

    private void OutputTable(
        IReadOnlyCollection<GuideQualityProfileSummaryResponse> profiles,
        CliSettings settings
    )
    {
        console.WriteLine();
        console.MarkupLine(
            $"[orange3]Quality Profiles in the TRaSH Guides ({settings.Service})[/]"
        );
        console.MarkupLine("[dim]Tip: Click profile names to open the guide page.[/]");
        console.WriteLine();

        var table = new Table().RoundedBorder().ShowRowSeparators();

        table.AddColumn("Profile");
        table.AddColumn("Trash ID");

        foreach (var profile in profiles)
        {
            AddProfileRow(table, profile, settings.Details);
        }

        console.Write(table);
        console.WriteLine();
        console.WriteLine(
            "Copy the Trash ID to use with `trash_id:` under `quality_profiles:` in your config."
        );
    }

    private static void AddProfileRow(
        Table table,
        GuideQualityProfileSummaryResponse profile,
        bool showDetails
    )
    {
        var nameMarkup = string.IsNullOrEmpty(profile.TrashUrl)
            ? Markup.Escape(profile.Name)
            : $"[link={profile.TrashUrl}]{Markup.Escape(profile.Name)}[/]";

        var rows = new List<IRenderable> { new Markup($"[bold blue]{nameMarkup}[/]") };

        if (showDetails)
        {
            rows.Add(new Markup("\n[underline]Qualities[/]"));
        }

        foreach (var quality in profile.AllowedQualities)
        {
            rows.Add(FormatQualityRow(quality));
        }

        if (showDetails && profile.CustomFormats.Count > 0)
        {
            var scoreSetLabel = profile.ScoreSet ?? "default";

            rows.Add(
                new Markup($"\n[underline]Custom Formats[/] [dim](score set: {scoreSetLabel})[/]")
            );

            foreach (var name in profile.CustomFormats)
            {
                rows.Add(FormatCustomFormatRow(name));
            }
        }

        table.AddRow(new Rows(rows), new Markup($"[dim]{profile.TrashId}[/]"));
    }

    private static Grid FormatQualityRow(GuideProfileQualityResponse quality)
    {
        var name = Markup.Escape(quality.Name);
        var qualityText =
            quality.Items.Count == 0
                ? name
                : $"{name} [dim][[{string.Join(", ", quality.Items.Select(Markup.Escape))}]][/]";

        var grid = new Grid();
        grid.AddColumn(new GridColumn().Width(2).NoWrap().PadLeft(2).PadRight(1));
        grid.AddColumn(new GridColumn().PadLeft(0));
        grid.AddRow(new Markup("[green]:check_mark:[/]"), new Markup(qualityText));

        return grid;
    }

    private static Grid FormatCustomFormatRow(string name)
    {
        var grid = new Grid();
        grid.AddColumn(new GridColumn().Width(2).NoWrap().PadLeft(2).PadRight(1));
        grid.AddColumn(new GridColumn().PadLeft(0));
        grid.AddRow(new Markup("[dim]•[/]"), new Markup(Markup.Escape(name)));

        return grid;
    }
}

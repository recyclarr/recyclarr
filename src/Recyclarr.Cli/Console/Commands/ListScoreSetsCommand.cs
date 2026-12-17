using System.ComponentModel;
using System.Diagnostics.CodeAnalysis;
using Recyclarr.Cli.Console.Helpers;
using Recyclarr.Cli.Server;
using Recyclarr.Client.V1;
using Recyclarr.Platform;
using Spectre.Console;
using Spectre.Console.Cli;

namespace Recyclarr.Cli.Console.Commands;

[Description("List score sets available for custom formats.")]
internal class ListScoreSetsCommand(
    ILogger log,
    IAnsiConsole console,
    StandardStreams streams,
    ServerConnectionFactory connections
) : AsyncCommand<ListScoreSetsCommand.CliSettings>
{
    [SuppressMessage("Design", "CA1034:Nested types should not be visible")]
    internal class CliSettings : ListCommandSettings
    {
        [CommandArgument(0, "<service_type>")]
        [EnumDescription<SupportedServices>("The service type to obtain information about.")]
        public SupportedServices Service { get; init; }
    }

    public override async Task<int> ExecuteAsync(
        CommandContext context,
        CliSettings settings,
        CancellationToken ct
    )
    {
        await using var connection = await connections.ConnectAsync(ct);
        var response = await connection.Guide.ScoreSets(settings.Service, ct);
        var scoreSets = response.ContentOrThrow().Items.Select(x => x.Name).ToList();

        log.Debug("Found {Count} score sets for {Service}", scoreSets.Count, settings.Service);
        log.Information("Score sets: {@ScoreSets}", scoreSets);

        if (settings.IsTsv)
        {
            OutputTsv(scoreSets);
        }
        else
        {
            OutputTable(scoreSets);
        }

        return (int)ExitStatus.Succeeded;
    }

    private void OutputTsv(IReadOnlyCollection<string> scoreSets)
    {
        foreach (var set in scoreSets)
        {
            streams.Out.WriteLine(set);
        }
    }

    private void OutputTable(IReadOnlyCollection<string> scoreSets)
    {
        var table = new Table().AddColumn("Score Set Name");
        var alternatingColors = new[] { "white", "paleturquoise4" };
        var colorIndex = 0;

        foreach (var set in scoreSets)
        {
            var color = alternatingColors[colorIndex];
            table.AddRow($"[{color}]{Markup.Escape(set)}[/]");
            colorIndex = 1 - colorIndex;
        }

        console.WriteLine();
        console.MarkupLine("[orange3]Available Score Sets[/]");
        console.WriteLine();
        console.Write(table);
        console.WriteLine();
        console.WriteLine(
            "Use these with the `score_set` property in any quality profile defined under "
                + "the top-level `quality_profiles` list."
        );
    }
}

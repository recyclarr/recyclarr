using System.ComponentModel;
using System.Diagnostics.CodeAnalysis;
using Recyclarr.Cli.Console.Helpers;
using Recyclarr.Cli.Server;
using Recyclarr.Client.V1;
using Recyclarr.Platform;
using Spectre.Console;
using Spectre.Console.Cli;

namespace Recyclarr.Cli.Console.Commands;

[Description("List custom formats in the guide for a particular service.")]
internal class ListCustomFormatsCommand(
    ILogger log,
    IAnsiConsole console,
    StandardStreams streams,
    ServerConnectionFactory connections
) : AsyncCommand<ListCustomFormatsCommand.CliSettings>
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
        var response = await connection.Guide.CustomFormats(settings.Service, ct);
        ListCustomFormats(settings, response.ContentOrThrow().Items);
        return (int)ExitStatus.Succeeded;
    }

    private void ListCustomFormats(
        CliSettings settings,
        IEnumerable<GuideCustomFormatSummaryResponse> customFormats
    )
    {
        var items = customFormats
            .Where(x => !string.IsNullOrWhiteSpace(x.TrashId))
            .OrderBy(x => x.Category)
            .ThenBy(x => x.Name)
            .ToList();

        log.Debug("Found {Count} custom formats for {Service}", items.Count, settings.Service);
        log.Information("Custom formats: {@CustomFormats}", items.Select(cf => cf.TrashId));

        if (settings.IsTsv)
        {
            OutputCustomFormatsTsv(items);
        }
        else if (items.Count == 0)
        {
            const string message = "No custom formats found in the guide.";
            console.WriteLine(message);
            log.Information(message);
        }
        else
        {
            OutputCustomFormatsTable(items);
        }
    }

    private void OutputCustomFormatsTsv(IReadOnlyCollection<GuideCustomFormatSummaryResponse> items)
    {
        foreach (var cf in items)
        {
            var category = cf.Category ?? "";
            streams.Out.WriteLine($"{cf.TrashId}\t{cf.Name}\t{category}");
        }
    }

    private void OutputCustomFormatsTable(
        IReadOnlyCollection<GuideCustomFormatSummaryResponse> items
    )
    {
        var byCategory = items.GroupBy(cf => cf.Category ?? "[No Category]").OrderBy(g => g.Key);

        console.WriteLine();

        var maxNameLen = items.Max(cf => cf.Name.Length);

        foreach (var group in byCategory)
        {
            var table = new Table()
                .AddColumn(new TableColumn("Name").Width(maxNameLen))
                .AddColumn("Trash ID")
                .HideHeaders()
                .Border(TableBorder.None);

            var rowIndex = 0;
            foreach (var cf in group)
            {
                var color = rowIndex++ % 2 == 0 ? "white" : "grey";
                table.AddRow($"[{color}]{cf.Name.EscapeMarkup()}[/]", $"[{color}]{cf.TrashId}[/]");
            }

            var panel = new Panel(table)
                .Header($"[orange3]{group.Key.EscapeMarkup()}[/]")
                .BorderColor(Color.Grey);

            console.Write(panel);
        }

        console.WriteLine();
        console.WriteLine(
            "Copy the Trash ID values to use with the `trash_ids:` property in your config."
        );
    }
}

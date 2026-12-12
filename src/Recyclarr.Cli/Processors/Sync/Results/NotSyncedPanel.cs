using Spectre.Console;
using Spectre.Console.Rendering;

namespace Recyclarr.Cli.Processors.Sync.Results;

/// <summary>
/// Builds the "Not Synced" panel: per instance, one row per pipeline with items that did not sync.
/// Names start in one column for every row, and a long list wraps between names, never inside one,
/// so a list of twenty reads as easily as a list of one.
/// </summary>
internal static class NotSyncedPanel
{
    // Panel border and padding on each side
    private const int PanelChrome = 4;
    private const string Indent = "  ";
    private const string Gap = "  ";
    private const string Separator = ", ";

    public static IRenderable? Build(
        IReadOnlyList<NotSyncedInstance> instances,
        InstanceColors colors,
        int consoleWidth,
        bool isPreview
    )
    {
        if (instances.Count == 0)
        {
            return null;
        }

        var labelColumn = instances
            .SelectMany(x => x.Rows)
            .Select(x => x.Label.Length)
            .DefaultIfEmpty()
            .Max();

        // One column stays free for the comma that ends a wrapped line
        var textWidth = Math.Max(
            consoleWidth - PanelChrome - Indent.Length - labelColumn - Gap.Length - 1,
            20
        );

        var lines = new List<IRenderable>();
        foreach (var instance in instances)
        {
            if (lines.Count > 0)
            {
                lines.Add(new Text(""));
            }

            var color = colors.Of(instance.Instance);
            lines.Add(new Markup($"[{color}]{instance.Instance.EscapeMarkup()}[/]"));

            foreach (var row in instance.Rows)
            {
                var wrapped = row.Note is null
                    ? Pack(row.Names, textWidth)
                    : [row.SeeErrors ? WithErrorsPointer(row.Note) : row.Note];
                var label = row.Label.PadRight(labelColumn);
                foreach (var (text, i) in wrapped.Select((x, i) => (x, i)))
                {
                    var prefix = i == 0 ? label : new string(' ', labelColumn);
                    lines.Add(
                        new Markup(
                            $"{Indent}[grey]{prefix.EscapeMarkup()}[/]{Gap}{text.EscapeMarkup()}"
                        )
                    );
                }
            }

            if (instance.Note is { } note)
            {
                lines.Add(new Markup($"{Indent}{WithErrorsPointer(note).EscapeMarkup()}"));
            }
        }

        return new Panel(new Rows(lines))
            .Header(isPreview ? "[bold]Would Not Sync[/]" : "[bold]Not Synced[/]")
            .Border(BoxBorder.Rounded)
            .Expand();
    }

    // The diagnostics panel below this one has the Errors section
    private static string WithErrorsPointer(string note) => $"{note} (see Errors)";

    /// <summary>
    /// Joins names into lines no wider than <paramref name="width"/> plus the comma that ends a
    /// wrapped line, breaking only between names. A name wider than a line gets a line of its own.
    /// </summary>
    private static List<string> Pack(IEnumerable<string> names, int width)
    {
        var lines = new List<string>();
        var line = "";
        foreach (var name in names)
        {
            if (line.Length == 0)
            {
                line = name;
                continue;
            }

            // The separator's trailing space is dropped at a line break
            if (line.Length + Separator.Length + name.Length > width)
            {
                lines.Add(line + Separator.TrimEnd());
                line = name;
                continue;
            }

            line += Separator + name;
        }

        lines.Add(line);
        return lines;
    }
}

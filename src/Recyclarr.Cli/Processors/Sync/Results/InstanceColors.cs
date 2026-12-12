namespace Recyclarr.Cli.Processors.Sync.Results;

/// <summary>
/// One color per instance, shared by every panel after the results table so a reader can follow
/// an instance from the list of items that did not sync to the diagnostics that explain them.
/// </summary>
internal sealed class InstanceColors(IEnumerable<string> instances)
{
    private static readonly string[] Palette = ["cyan", "magenta", "blue", "green", "yellow"];

    private readonly Dictionary<string, string> _colors = instances
        .Distinct(StringComparer.Ordinal)
        .Select((instance, i) => (instance, Palette[i % Palette.Length]))
        .ToDictionary(x => x.instance, x => x.Item2, StringComparer.Ordinal);

    public string Of(string instance) => _colors.GetValueOrDefault(instance, Palette[0]);
}

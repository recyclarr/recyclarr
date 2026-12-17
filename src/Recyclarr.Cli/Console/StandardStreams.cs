namespace Recyclarr.Cli.Console;

/// <summary>
/// The process's standard output and standard error. Machine-readable output (<c>--format</c>)
/// writes its data to <see cref="Out"/> directly rather than through <c>IAnsiConsole</c>, whose
/// rendering folds long lines at the console width and would split records. In that mode the
/// console's own messages (errors, warnings) are moved to <see cref="Error"/>, so stdout carries
/// only data.
/// </summary>
internal sealed class StandardStreams(TextWriter output, TextWriter error)
{
    public TextWriter Out { get; } = output;
    public TextWriter Error { get; } = error;
}

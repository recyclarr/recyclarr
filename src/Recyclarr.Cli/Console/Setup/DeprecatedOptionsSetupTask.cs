using Recyclarr.Cli.Console.Commands;
using Spectre.Console;

namespace Recyclarr.Cli.Console.Setup;

/// <summary>
/// Warns about deprecated options on the command line, so users can update their scripts before
/// the options are removed. Runs after console and logger setup, so the warning goes wherever the
/// command's messages go.
/// </summary>
internal class DeprecatedOptionsSetupTask(IAnsiConsole console, ILogger log) : IGlobalSetupTask
{
    public void OnStart(BaseCommandSettings cmd)
    {
        foreach (var message in cmd.Deprecations)
        {
            console.MarkupLineInterpolated($"[yellow]Warning:[/] {message}");
            log.Warning("{Message:l}", message);
        }
    }

    public void OnFinish() { }
}

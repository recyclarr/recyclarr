using Recyclarr.Cli.Console.Commands;
using Spectre.Console;

namespace Recyclarr.Cli.Console.Setup;

internal class ConsoleSetupTask(IAnsiConsole console, StandardStreams streams) : IGlobalSetupTask
{
    public void OnStart(BaseCommandSettings cmd)
    {
        // Log mode: redirect console output to null (Serilog takes over). Live-display cursor
        // operations bypass that writer and can fail on a redirected stream, so also disable them.
        if (cmd.IsLogMode)
        {
            console.Profile.Out = new AnsiConsoleOutput(TextWriter.Null);
            console.Profile.Capabilities.Interactive = false;
        }

        // Machine output: the command writes its data to stdout itself, so the console's messages
        // (errors, warnings) move to stderr where they cannot corrupt that data.
        if (cmd.IsMachineOutput)
        {
            console.Profile.Out = new AnsiConsoleOutput(streams.Error);
            console.Profile.Capabilities.Interactive = false;
        }
    }

    public void OnFinish() { }
}

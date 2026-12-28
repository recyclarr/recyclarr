using System.Globalization;
using System.Text.Json;
using CliWrap;
using Recyclarr.TestLibrary;

namespace Recyclarr.EndToEndTests;

/// <summary>
/// A running published <c>recyclarr-server</c> process. The server loads configuration once at
/// startup (ADR-019), so a test that needs different configuration stops this process and starts
/// a new one. Server output goes to the console as it arrives; TUnit attributes it to the test
/// that started the process.
/// </summary>
internal sealed class RecyclarrServerProcess : IAsyncDisposable
{
    private const string ListeningTemplate = "\"message_template\":\"API listening on {Address}\"";
    private const string DataReadyTemplate = "\"message_template\":\"Provider data is ready\"";

    private readonly CancellationTokenSource _forcefulStop;
    private readonly CancellationTokenSource _gracefulStop;
    private readonly Task<CommandResult> _execution;

    public Uri BaseAddress { get; }

    private RecyclarrServerProcess(
        CancellationTokenSource forcefulStop,
        CancellationTokenSource gracefulStop,
        Task<CommandResult> execution,
        Uri baseAddress
    )
    {
        _forcefulStop = forcefulStop;
        _gracefulStop = gracefulStop;
        _execution = execution;
        BaseAddress = baseAddress;
    }

    /// <summary>
    /// Starts the server and waits until it listens and its provider data is ready. The server runs
    /// with only the environment a test chooses. Of the test run's own environment, the server sees
    /// only what it needs to run (<see cref="IsInherited"/>); every other variable is removed,
    /// because the server reads all of them as configuration and a developer's shell may export
    /// Recyclarr or ASP.NET Core settings. The server's config, data, and home directories are
    /// <paramref name="dataDirectory"/>, so user-level files such as a global Git config stay out
    /// too. <paramref name="variables"/> are set last; a null value removes a variable.
    /// </summary>
    public static async Task<RecyclarrServerProcess> StartAsync(
        string binaryPath,
        string dataDirectory,
        IReadOnlyDictionary<string, string?> variables,
        CancellationToken ct
    )
    {
        var environment = Environment
            .GetEnvironmentVariables()
            .Keys.Cast<string>()
            .Where(x => !IsInherited(x))
            .ToDictionary(x => x, string? (_) => null);
        environment["HOME"] = dataDirectory;
        environment["USERPROFILE"] = dataDirectory;
        environment["RECYCLARR_CONFIG_DIR"] = dataDirectory;
        environment["RECYCLARR_DATA_DIR"] = dataDirectory;
        environment["RECYCLARR_APP_DATA"] = "";
        // The default management port belongs to a developer's running server
        environment["ASPNETCORE_MANAGEMENTPORT"] = TestPort
            .Next()
            .ToString(CultureInfo.InvariantCulture);
        // Makes Git refuse every download, so a test that needs GitHub fails at once
        environment["GIT_ALLOW_PROTOCOL"] = "file";
        foreach (var (name, value) in variables)
        {
            environment[name] = value;
        }

        var forcefulStop = new CancellationTokenSource();
        var gracefulStop = new CancellationTokenSource();
        var listeningPort = new TaskCompletionSource<int>(
            TaskCreationOptions.RunContinuationsAsynchronously
        );
        var dataReady = new TaskCompletionSource(
            TaskCreationOptions.RunContinuationsAsynchronously
        );

        var execution = Cli.Wrap(binaryPath)
            // Port 0 lets the OS pick a free port; the API address log line reports the one bound.
            .WithArguments(["--urls=http://127.0.0.1:0"])
            .WithEnvironmentVariables(environment)
            .WithStandardOutputPipe(
                PipeTarget.ToDelegate(line => OnOutput(line, listeningPort, dataReady))
            )
            .WithStandardErrorPipe(PipeTarget.ToDelegate(OnErrorOutput))
            .WithValidation(CommandResultValidation.None)
            .ExecuteAsync(forcefulStop.Token, gracefulStop.Token)
            .Task;

        var ready = Task.WhenAll(listeningPort.Task, dataReady.Task).WaitAsync(ct);
        var first = await Task.WhenAny(ready, execution);
        if (first != ready)
        {
            var result = await execution;
            forcefulStop.Dispose();
            gracefulStop.Dispose();
            throw new InvalidOperationException(
                $"recyclarr-server exited with code {result.ExitCode} before it was ready; "
                    + "see the server output above."
            );
        }

        await ready;
        var port = await listeningPort.Task;
        return new RecyclarrServerProcess(
            forcefulStop,
            gracefulStop,
            execution,
            new Uri($"http://127.0.0.1:{port}")
        );
    }

    // The runtime's location plus system and temp directories. The server reaches only local
    // containers, so proxy and certificate settings stay out.
    private static readonly string[] InheritedVariables =
    [
        "PATH",
        "TMPDIR",
        "TMP",
        "TEMP",
        "SystemRoot",
        "SystemDrive",
        "windir",
    ];

    private static bool IsInherited(string name)
    {
        return name.StartsWith("DOTNET_ROOT", StringComparison.OrdinalIgnoreCase)
            || InheritedVariables.Contains(name, StringComparer.OrdinalIgnoreCase);
    }

    // Redirected stdout makes the server log JSON lines. The two it waits for come in either order.
    private static void OnOutput(
        string line,
        TaskCompletionSource<int> listeningPort,
        TaskCompletionSource dataReady
    )
    {
        Console.Out.WriteLine($"[server] {line}");
        if (line.Contains(DataReadyTemplate, StringComparison.Ordinal))
        {
            dataReady.TrySetResult();
            return;
        }

        if (!line.Contains(ListeningTemplate, StringComparison.Ordinal))
        {
            return;
        }

        using var json = JsonDocument.Parse(line);
        var address = json.RootElement.GetProperty("Address").GetString() ?? "";
        listeningPort.TrySetResult(new Uri(address).Port);
    }

    private static void OnErrorOutput(string line)
    {
        Console.Error.WriteLine($"[server:stderr] {line}");
    }

    /// <summary>
    /// Sends SIGINT so the server shuts down cleanly, and kills it if it has not exited within a
    /// few seconds.
    /// </summary>
    public async ValueTask DisposeAsync()
    {
        _forcefulStop.CancelAfter(TimeSpan.FromSeconds(10));
        await _gracefulStop.CancelAsync();

        try
        {
            await _execution;
        }
        catch (OperationCanceledException)
        {
            // Expected: CliWrap reports a requested stop as cancellation.
        }
        finally
        {
            _forcefulStop.Dispose();
            _gracefulStop.Dispose();
        }
    }
}

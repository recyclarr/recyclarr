using System.Diagnostics;
using System.Globalization;
using System.IO.Abstractions;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using Autofac;
using AwesomeAssertions.Execution;
using Microsoft.Data.Sqlite;
using Recyclarr.Server.Hosting;
using Recyclarr.Server.Persistence;
using Recyclarr.Server.TestLibrary;
using Recyclarr.TestLibrary;
using TUnit.Core.Enums;

namespace Recyclarr.Server.Tests;

/// <summary>
/// Runs the built <c>recyclarr-server</c> binary as a real child process, because its launch
/// contract (command-line flags, stdin lifeline, stdout and stderr) only exists at the process
/// boundary. Local, empty resource providers replace the defaults so startup never clones.
/// </summary>
internal sealed class ServerProcessTest
{
    private const string ApiKey = "test-server-api-key-0123456789abcdef";

    private static readonly TimeSpan ExitTimeout = TimeSpan.FromSeconds(30);

    private IDirectoryInfo _root = null!;
    private int _managementPort;
    private IDirectoryInfo ConfigDirectory => _root.SubDirectory("config");

    [Before(Test)]
    public void CreateRoot()
    {
        // A fixed management port would collide with parallel tests and a developer's server.
        _managementPort = TestPort.Next();
        _root = new FileSystem().Directory.CreateTempSubdirectory("recyclarr-server-process-");
        var guides = _root.SubDirectory("guides");
        var templates = _root.SubDirectory("templates");
        guides.Create();
        templates.Create();
        ConfigDirectory.Create();

        guides
            .File("metadata.json")
            .WriteAllText(
                """
                {
                  "json_paths": {
                    "radarr": { "custom_formats": [], "qualities": [], "naming": [],
                      "custom_format_groups": [], "quality_profiles": [] },
                    "sonarr": { "custom_formats": [], "qualities": [], "naming": [],
                      "custom_format_groups": [], "quality_profiles": [] }
                  }
                }
                """
            );

        ConfigDirectory
            .File("settings.yml")
            .WriteAllText(
                $"""
                resource_providers:
                  - name: guides
                    type: trash-guides
                    path: {guides.FullName}
                    replace_default: true
                  - name: templates
                    type: config-templates
                    path: {templates.FullName}
                    replace_default: true
                """
            );
    }

    [After(Test)]
    public void DeleteRoot()
    {
        _root.Delete(recursive: true);
    }

    /// <summary>
    /// `recyclarr serve` launches a persistent server that must still stop with the CLI.
    /// </summary>
    [Test]
    public async Task A_persistent_server_with_a_parent_stops_when_its_lifeline_closes()
    {
        using var server = Start($"--parent-pid={Environment.ProcessId}");
        await WaitForListeningAsync(server);

        server.StandardInput.Close();
        await WaitForExitAsync(server);

        server.ExitCode.Should().Be(0);
        StateDatabase.Exists.Should().BeTrue();
    }

    /// <summary>
    /// Ctrl+C reaches the server directly while its lifeline is still open (the CLI outlives the
    /// server to report its exit code). The server must not wait out the host shutdown timeout.
    /// </summary>
    [Test]
    [ExcludeOn(OS.Windows)] // Sends SIGINT with the kill command
    public async Task A_server_with_an_open_lifeline_stops_promptly_on_interrupt()
    {
        using var server = Start($"--parent-pid={Environment.ProcessId}");
        await WaitForListeningAsync(server);

        using (
            var kill = Process.Start(
                "kill",
                ["-INT", server.Id.ToString(CultureInfo.InvariantCulture)]
            )
        )
        {
            await kill.WaitForExitAsync();
        }

        await WaitForExitAsync(server, TimeSpan.FromSeconds(10));
        server.ExitCode.Should().Be(0);
    }

    [Test]
    public async Task A_server_listens_and_stops_promptly_while_its_first_download_is_stalled()
    {
        using var guides = new TcpListener(IPAddress.Loopback, port: 0);
        guides.Start();
        ConfigDirectory
            .File("settings.yml")
            .WriteAllText(
                $"""
                resource_providers:
                  - name: guides
                    type: trash-guides
                    clone_url: http://{guides.LocalEndpoint}/guides.git
                    replace_default: true
                """
            );

        using var server = Start($"--parent-pid={Environment.ProcessId}");
        var apiPort = await WaitForListeningAsync(server);
        using var download = await guides.AcceptTcpClientAsync().WaitAsync(ExitTimeout);
        using var http = new HttpClient();
        http.DefaultRequestHeaders.Authorization = new("Bearer", ApiKey);
        var status = await ProviderDataAsync(http, apiPort);

        server.StandardInput.Close();
        await WaitForExitAsync(server, TimeSpan.FromSeconds(10));

        status.Should().Contain("loading");
        server.ExitCode.Should().Be(0);
    }

    [Test]
    public async Task An_ephemeral_server_keeps_no_database_and_writes_only_readiness_to_stdout()
    {
        using var server = Start($"--parent-pid={Environment.ProcessId}", "--ephemeral=true");
        var errors = server.StandardError.ReadToEndAsync();
        await WaitForReadyAsync(server);

        server.StandardInput.Close();
        var remainingOutput = await server.StandardOutput.ReadToEndAsync();
        await WaitForExitAsync(server);

        remainingOutput.Should().BeEmpty();
        (await errors).Should().BeEmpty();
        StateDatabase.Exists.Should().BeFalse();
    }

    /// <summary>
    /// Bug reports attach the debug log, and reporters often misstate the version they run.
    /// </summary>
    [Test]
    public async Task The_debug_log_starts_with_the_server_version()
    {
        using var server = Start($"--parent-pid={Environment.ProcessId}", "--ephemeral=true");
        await WaitForReadyAsync(server);
        server.StandardInput.Close();
        await WaitForExitAsync(server);

        var debugLog = ConfigDirectory
            .SubDirectory("logs", "server")
            .GetFiles("recyclarr-debug-*.log")
            .Should()
            .ContainSingle()
            .Which;
        using var reader = debugLog.OpenText();
        (await reader.ReadLineAsync()).Should().Contain(ServerVersion.Informational);
    }

    [Test]
    public async Task An_ephemeral_server_with_an_invalid_instance_starts_and_reports_it_on_stderr()
    {
        ConfigDirectory
            .File("recyclarr.yml")
            .WriteAllText(
                """
                radarr:
                  movies:
                    base_url: not a url
                    api_key: abc
                """
            );

        using var server = Start($"--parent-pid={Environment.ProcessId}", "--ephemeral=true");
        var ready = await server.StandardOutput.ReadLineAsync();

        // The server reads its configuration after it reports ready.
        using var timeout = new CancellationTokenSource(ExitTimeout);
        var error = await server.StandardError.ReadLineAsync(timeout.Token);
        server.StandardInput.Close();
        await WaitForExitAsync(server);

        ready.Should().StartWith("READY:");
        error.Should().Contain("base_url must be an http or https URL");
    }

    [Test]
    public async Task An_ephemeral_server_without_an_api_key_explains_why_on_stderr()
    {
        using var server = Start(
            new ServerLaunch { ApiKey = null },
            $"--parent-pid={Environment.ProcessId}",
            "--ephemeral=true"
        );
        var output = server.StandardOutput.ReadToEndAsync();
        var errors = server.StandardError.ReadToEndAsync();
        await WaitForExitAsync(server);

        server.ExitCode.Should().NotBe(0);
        (await output).Should().NotContain("READY:");
        (await errors).Should().Contain("RECYCLARR_API_KEY");
    }

    /// <summary>
    /// The CLI launches an ephemeral server for each command, which would otherwise race a running
    /// server on the resource cache, state files, and log files.
    /// </summary>
    [Test]
    public async Task A_second_server_on_the_same_data_directory_stops_startup()
    {
        using var first = Start($"--parent-pid={Environment.ProcessId}");
        await WaitForListeningAsync(first);

        using var second = Start($"--parent-pid={Environment.ProcessId}", "--ephemeral=true");
        var output = second.StandardOutput.ReadToEndAsync();
        var errors = second.StandardError.ReadToEndAsync();
        await WaitForExitAsync(second);

        second.ExitCode.Should().Be(1);
        (await output).Should().NotContain("READY:");
        (await errors).Should().Contain("Another Recyclarr server").And.Contain("cli.yml");
        first.StandardInput.Close();
        await WaitForExitAsync(first);
    }

    [Test]
    public async Task A_second_server_sharing_only_the_state_directory_stops_startup()
    {
        using var first = Start($"--parent-pid={Environment.ProcessId}");
        await WaitForListeningAsync(first);

        using var second = Start(
            new ServerLaunch { DataDirectory = _root.SubDirectory("other-data").FullName },
            $"--parent-pid={Environment.ProcessId}"
        );
        var output = second.StandardOutput.ReadToEndAsync();
        var errors = second.StandardError.ReadToEndAsync();
        await WaitForExitAsync(second);

        second.ExitCode.Should().Be(1);
        (await output).Should().NotContain("READY:");
        (await errors).Should().Contain("Another Recyclarr server").And.Contain("state");
        first.StandardInput.Close();
        await WaitForExitAsync(first);
    }

    [Test]
    public async Task A_server_that_crashed_does_not_block_the_next_start()
    {
        using (var crashed = Start($"--parent-pid={Environment.ProcessId}"))
        {
            await WaitForListeningAsync(crashed);
            crashed.Kill(entireProcessTree: true);
            await WaitForExitAsync(crashed);
        }

        using var next = Start($"--parent-pid={Environment.ProcessId}");
        await WaitForListeningAsync(next);
        next.StandardInput.Close();
        await WaitForExitAsync(next);

        next.ExitCode.Should().Be(0);
    }

    /// <summary>
    /// Probes and metrics are anonymous, so they are served only on the management port, and the
    /// API only on its own port (ADR-029).
    /// </summary>
    [Test]
    [Arguments("/livez", true)]
    [Arguments("/readyz", true)]
    [Arguments("/metrics", true)]
    [Arguments("/openapi/v1.json", false)]
    public async Task Each_route_is_served_only_on_its_own_port(string path, bool management)
    {
        using var server = Start($"--parent-pid={Environment.ProcessId}");
        var apiPort = await WaitForListeningAsync(server);
        using var http = new HttpClient();

        var onManagement = await http.GetAsync(LocalUri(_managementPort, path));
        var onApi = await http.GetAsync(LocalUri(apiPort, path));

        var (servedBy, refusedBy) = management ? (onManagement, onApi) : (onApi, onManagement);
        servedBy.StatusCode.Should().Be(HttpStatusCode.OK);
        refusedBy.StatusCode.Should().Be(HttpStatusCode.NotFound);
        server.StandardInput.Close();
        await WaitForExitAsync(server);
    }

    /// <summary>
    /// Orchestrators probe every few seconds for months, each time on a new connection, so even
    /// one line per probe fills the data volume.
    /// </summary>
    [Test]
    public async Task Probes_and_scrapes_do_not_grow_the_log_files()
    {
        // More than the lines a start and stop write, so one route logging one line per request
        // is enough to exceed it.
        const int rounds = 200;
        string[] paths = ["/livez", "/readyz", "/metrics"];
        using var server = Start($"--parent-pid={Environment.ProcessId}");
        await WaitForListeningAsync(server);
        using var http = new HttpClient();
        http.DefaultRequestHeaders.ConnectionClose = true;

        for (var i = 0; i < rounds; i++)
        {
            foreach (var path in paths)
            {
                using var response = await http.GetAsync(LocalUri(_managementPort, path));
                response.StatusCode.Should().Be(HttpStatusCode.OK);
            }
        }

        server.StandardInput.Close();
        await WaitForExitAsync(server);

        ConfigDirectory
            .SubDirectory("logs", "server")
            .GetFiles()
            .Sum(file => file.ReadAllLines().Length)
            .Should()
            .BeLessThan(rounds);
    }

    [Test]
    public async Task Management_settings_choose_the_port_and_can_turn_metrics_off()
    {
        ConfigDirectory
            .File("settings.yml")
            .AppendAllText(
                $"\nserver:\n  management:\n    port: {_managementPort}\n    metrics: false\n"
            );

        using var server = Start(
            new ServerLaunch { ManagementPortFromEnvironment = false },
            $"--parent-pid={Environment.ProcessId}"
        );
        await WaitForListeningAsync(server);
        using var http = new HttpClient();

        var probe = await http.GetAsync(LocalUri(_managementPort, "/livez"));
        var metrics = await http.GetAsync(LocalUri(_managementPort, "/metrics"));

        probe.StatusCode.Should().Be(HttpStatusCode.OK);
        metrics.StatusCode.Should().Be(HttpStatusCode.NotFound);
        server.StandardInput.Close();
        await WaitForExitAsync(server);
    }

    /// <summary>
    /// A warning on every start teaches operators to ignore warnings, and a line that is not JSON
    /// has no level for a log pipeline to read. The API URL and management port come from the
    /// environment, the way the Docker image sets them. A fresh home directory matches a container,
    /// which starts with no state from earlier runs.
    /// </summary>
    [Test]
    public async Task A_persistent_server_starts_with_only_json_log_lines_and_no_warnings()
    {
        using var server = Start(
            new ServerLaunch
            {
                ApiUrlFromEnvironment = true,
                Home = _root.SubDirectory("home").FullName,
            },
            $"--parent-pid={Environment.ProcessId}"
        );
        var startupLines = new List<string>();
        await WaitForListeningAsync(server, startupLines.Add);

        server.StandardInput.Close();
        var remainingOutput = await server.StandardOutput.ReadToEndAsync();
        await WaitForExitAsync(server);
        startupLines.AddRange(remainingOutput.Split('\n', StringSplitOptions.RemoveEmptyEntries));

        startupLines.Should().AllSatisfy(line => line.Should().StartWith("{\"timestamp\":"));
        startupLines
            .Should()
            .NotContain(line => line.Contains("\"level\":\"warn\"", StringComparison.Ordinal));
    }

    [Test]
    public async Task An_ephemeral_server_opens_no_management_port()
    {
        using var server = Start($"--parent-pid={Environment.ProcessId}", "--ephemeral=true");
        await WaitForReadyAsync(server);
        using var http = new HttpClient();

        var probe = () => http.GetAsync(LocalUri(_managementPort, "/livez"));

        await probe.Should().ThrowAsync<HttpRequestException>();
        server.StandardInput.Close();
        await WaitForExitAsync(server);
    }

    [Test]
    public async Task A_management_port_equal_to_the_api_port_stops_startup()
    {
        using var server = Start(
            new ServerLaunch { ApiUrl = $"http://127.0.0.1:{_managementPort}" },
            $"--parent-pid={Environment.ProcessId}"
        );
        var output = server.StandardOutput.ReadToEndAsync();
        var errors = server.StandardError.ReadToEndAsync();
        await WaitForExitAsync(server);

        // Startup fails before settings configure logging, so the reason is on stderr.
        server.ExitCode.Should().NotBe(0);
        (await output).Should().NotContain("READY:");
        (await errors).Should().Contain("management port");
    }

    [Test]
    public async Task An_out_of_range_api_port_stops_startup()
    {
        ConfigDirectory.File("settings.yml").AppendAllText("\nserver:\n  port: 70000\n");

        using var server = Start(
            new ServerLaunch { ApiUrl = null },
            $"--parent-pid={Environment.ProcessId}"
        );
        var output = server.StandardOutput.ReadToEndAsync();
        var errors = server.StandardError.ReadToEndAsync();
        await WaitForExitAsync(server);

        server.ExitCode.Should().NotBe(0);
        (await output).Should().NotContain("READY:");
        (await errors).Should().Contain("change server.port in settings.yml");
    }

    [Test]
    public async Task Invalid_settings_stop_startup_and_explain_why_on_stderr()
    {
        ConfigDirectory.File("settings.yml").AppendAllText("\nserver:\n  prot: 9000\n");

        using var server = Start($"--parent-pid={Environment.ProcessId}");
        var output = server.StandardOutput.ReadToEndAsync();
        var errors = server.StandardError.ReadToEndAsync();
        await WaitForExitAsync(server);

        server.ExitCode.Should().Be(1);
        (await output).Should().NotContain("READY:");
        (await errors).Should().Contain("unknown setting 'server.prot'");
    }

    [Test]
    public async Task Retired_app_data_variable_stops_startup_and_explains_why_on_stderr()
    {
        using var server = Start(
            new ServerLaunch { RetiredAppData = _root.SubDirectory("old").FullName },
            $"--parent-pid={Environment.ProcessId}"
        );
        var output = server.StandardOutput.ReadToEndAsync();
        var errors = server.StandardError.ReadToEndAsync();
        await WaitForExitAsync(server);

        server.ExitCode.Should().Be(1);
        (await output).Should().NotContain("READY:");
        (await errors).Should().Contain("RECYCLARR_APP_DATA is no longer supported");
    }

    /// <summary>
    /// The command line carries only launch options; directories and the API key come from the
    /// environment (ADR-036, ADR-037).
    /// </summary>
    [Test]
    [Arguments("--RECYCLARR_CONFIG_DIR=elsewhere")]
    [Arguments("--RECYCLARR_API_KEY")]
    [Arguments("serve")]
    [Arguments("-e=1")]
    public async Task An_unknown_argument_stops_startup_and_explains_why_on_stderr(string argument)
    {
        using var server = Start($"--parent-pid={Environment.ProcessId}", argument);
        var output = server.StandardOutput.ReadToEndAsync();
        var errors = server.StandardError.ReadToEndAsync();
        await WaitForExitAsync(server);

        server.ExitCode.Should().Be(1);
        (await output).Should().NotContain("READY:");
        (await errors).Should().Contain($"'{argument}'");
    }

    [Test]
    public async Task A_response_file_is_rejected_instead_of_read()
    {
        var responseFile = _root.File("launch.rsp");
        responseFile.WriteAllText("--log-level Debug");

        using var server = Start($"--parent-pid={Environment.ProcessId}", $"@{responseFile}");
        var output = server.StandardOutput.ReadToEndAsync();
        var errors = server.StandardError.ReadToEndAsync();
        await WaitForExitAsync(server);

        server.ExitCode.Should().Be(1);
        (await output).Should().NotContain("READY:");
        (await errors).Should().Contain($"'@{responseFile}'");
    }

    [Test]
    [Arguments(0)]
    [Arguments(70000)]
    public async Task An_out_of_range_management_port_stops_startup(int port)
    {
        using var server = Start(
            new ServerLaunch { ManagementPort = port },
            $"--parent-pid={Environment.ProcessId}"
        );
        var output = server.StandardOutput.ReadToEndAsync();
        var errors = server.StandardError.ReadToEndAsync();
        await WaitForExitAsync(server);

        server.ExitCode.Should().Be(1);
        (await output).Should().NotContain("READY:");
        (await errors).Should().Contain("between 1 and 65535");
    }

    /// <summary>
    /// Log correlation needs a current activity, which exists only while a tracer listens, so the
    /// server must trace even when no exporter is configured.
    /// </summary>
    [Test]
    public async Task Sync_job_log_lines_carry_a_trace_id_without_an_exporter()
    {
        ConfigDirectory
            .File("recyclarr.yml")
            .WriteAllText(
                """
                radarr:
                  movies:
                    base_url: http://127.0.0.1:1
                    api_key: abc
                """
            );

        using var server = Start($"--parent-pid={Environment.ProcessId}");
        var apiPort = await WaitForProviderDataAsync(server);
        using var http = new HttpClient();
        http.DefaultRequestHeaders.Authorization = new("Bearer", ApiKey);

        using var body = new StringContent("{}", Encoding.UTF8, "application/json");
        using var created = await http.PostAsync(LocalUri(apiPort, "/api/v1/sync/jobs"), body);
        created.StatusCode.Should().Be(HttpStatusCode.Accepted);

        var jobLine = await ReadLineAsync(server, line =>
            line.Contains("\"Sync job ", StringComparison.Ordinal)
        );
        jobLine.Should().Contain("\"trace_id\":");
        server.StandardInput.Close();
        await WaitForExitAsync(server);
    }

    /// <summary>
    /// API instances live only in a persistent server's database (ADR-041), so an ephemeral
    /// server on the same configuration directory uses only YAML instances. An in-process server
    /// stores the API instance, which keeps this to one real process.
    /// </summary>
    /// <remarks>
    /// The stored instance has the name of a YAML instance, so reading it would report a clash on
    /// stderr. The invalid YAML instance is always reported, in the same step, which shows that the
    /// server has read its configuration.
    /// </remarks>
    [Test]
    public async Task An_ephemeral_server_uses_only_yaml_instances()
    {
        ConfigDirectory
            .File("recyclarr.yml")
            .WriteAllText(
                """
                radarr:
                  movies:
                    base_url: http://127.0.0.1:1
                    api_key: abc
                  broken:
                    base_url: not a url
                    api_key: abc
                """
            );
        await StoreApiInstance("movies");

        using var server = Start($"--parent-pid={Environment.ProcessId}", "--ephemeral=true");
        await WaitForReadyAsync(server);
        using var timeout = new CancellationTokenSource(ExitTimeout);
        var firstError = await server.StandardError.ReadLineAsync(timeout.Token);
        server.StandardInput.Close();
        var otherErrors = await server.StandardError.ReadToEndAsync(timeout.Token);
        await WaitForExitAsync(server);

        firstError.Should().Contain("broken");
        $"{firstError}{otherErrors}".Should().NotContain("movies");
    }

    // Stores an API instance in this test's state database, as a persistent server would.
    private async Task StoreApiInstance(string name)
    {
        StateDatabase.Directory!.Create();
        await using (var persistent = new InProcessServer())
        {
            persistent.Configure(b =>
                b.Register(_ => ServerDatabase.File(StateDatabase)).SingleInstance()
            );
            using var client = persistent.CreateClient();
            using var created = await client.PostAsJsonAsync(
                "/api/v1/instances",
                new
                {
                    name,
                    service = "radarr",
                    baseUrl = "http://127.0.0.1:2",
                    apiKey = "key",
                }
            );
            created.StatusCode.Should().Be(HttpStatusCode.Created);
        }

        SqliteConnection.ClearAllPools();
    }

    private static Uri LocalUri(int port, string path) => new($"http://127.0.0.1:{port}{path}");

    private static async Task<string> ProviderDataAsync(HttpClient http, int apiPort) =>
        await http.GetStringAsync(LocalUri(apiPort, "/api/v1/provider-data"));

    /// <summary>
    /// Waits for a persistent server to listen and to log that its provider data is ready, in
    /// either order. Returns the API port.
    /// </summary>
    private static async Task<int> WaitForProviderDataAsync(Process server)
    {
        static bool IsReady(string line) =>
            line.Contains("Provider data is ready", StringComparison.Ordinal);

        var ready = false;
        var apiPort = await WaitForListeningAsync(server, line => ready |= IsReady(line));
        if (!ready)
        {
            await ReadLineAsync(server, IsReady);
        }

        return apiPort;
    }

    private static async Task<string> ReadLineAsync(Process server, Func<string, bool> match)
    {
        using var timeout = new CancellationTokenSource(ExitTimeout);
        while (await server.StandardOutput.ReadLineAsync(timeout.Token) is { } line)
        {
            if (match(line))
            {
                return line;
            }
        }

        var errors = await server.StandardError.ReadToEndAsync(timeout.Token);
        AssertionChain
            .GetOrCreate()
            .FailWith("The server exited before writing the expected line; stderr: {0}", errors);
        return "";
    }

    private IFileInfo StateDatabase => ConfigDirectory.SubDirectory("state").File("server.db");

    private Process Start(params string[] arguments) => Start(new ServerLaunch(), arguments);

    private Process Start(ServerLaunch launch, params string[] arguments)
    {
        var binaryName = OperatingSystem.IsWindows() ? "recyclarr-server.exe" : "recyclarr-server";
        var binary = _root.FileSystem.DirectoryInfo.New(AppContext.BaseDirectory).File(binaryName);
        var startInfo = new ProcessStartInfo(binary.FullName)
        {
            UseShellExecute = false,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
        };

        // The developer's shell may export the dev stack's settings (sign-in modes, URLs); each
        // test sets only the ones it means to, so none of them leak into the server.
        var inherited = startInfo
            .Environment.Keys.Where(x =>
                x.StartsWith("RECYCLARR_", StringComparison.OrdinalIgnoreCase)
                || x.StartsWith("ASPNETCORE_", StringComparison.OrdinalIgnoreCase)
            )
            .ToList();
        foreach (var name in inherited)
        {
            startInfo.Environment.Remove(name);
        }

        startInfo.Environment["RECYCLARR_CONFIG_DIR"] = ConfigDirectory.FullName;
        startInfo.Environment["RECYCLARR_API_KEY"] = launch.ApiKey;
        startInfo.Environment["RECYCLARR_DATA_DIR"] = launch.DataDirectory;
        startInfo.Environment["RECYCLARR_APP_DATA"] = launch.RetiredAppData;

        if (launch.ManagementPortFromEnvironment)
        {
            var port = launch.ManagementPort ?? _managementPort;
            startInfo.Environment["ASPNETCORE_MANAGEMENTPORT"] = port.ToString(
                CultureInfo.InvariantCulture
            );
        }

        if (launch.Home is not null)
        {
            startInfo.Environment["HOME"] = launch.Home;
        }

        if (launch.ApiUrlFromEnvironment)
        {
            startInfo.Environment["ASPNETCORE_URLS"] = launch.ApiUrl;
        }
        else if (launch.ApiUrl is not null)
        {
            startInfo.ArgumentList.Add($"--urls={launch.ApiUrl}");
        }

        foreach (var argument in arguments)
        {
            startInfo.ArgumentList.Add(argument);
        }

        // non-null: Start returns null only when reusing a shell-executed process
        return Process.Start(startInfo)!;
    }

    /// <summary>
    /// Waits for an ephemeral server's READY line, its only stdout output.
    /// </summary>
    private static async Task WaitForReadyAsync(Process server)
    {
        var line = await ReadLineAsync(server, _ => true);
        line.Should().StartWith("READY:");
    }

    /// <summary>
    /// Waits for a persistent server to log its API address. Earlier log lines go to
    /// <paramref name="skippedLine"/>. Returns the API port.
    /// </summary>
    private static async Task<int> WaitForListeningAsync(
        Process server,
        Action<string>? skippedLine = null
    )
    {
        var line = await ReadLineAsync(server, line =>
        {
            if (
                line.Contains(
                    "\"message_template\":\"API listening on {Address}\"",
                    StringComparison.Ordinal
                )
            )
            {
                return true;
            }

            skippedLine?.Invoke(line);
            return false;
        });

        skippedLine?.Invoke(line);
        using var json = JsonDocument.Parse(line);
        return new Uri(json.RootElement.GetProperty("Address").GetString() ?? "").Port;
    }

    private static async Task WaitForExitAsync(Process server, TimeSpan? limit = null)
    {
        using var timeout = new CancellationTokenSource(limit ?? ExitTimeout);
        try
        {
            await server.WaitForExitAsync(timeout.Token);
        }
        catch (OperationCanceledException)
        {
            server.Kill(entireProcessTree: true);
            AssertionChain.GetOrCreate().FailWith("The server did not exit");
        }
    }

    /// <summary>
    /// How a test launches the server. The defaults launch a server that starts normally.
    /// </summary>
    private sealed record ServerLaunch
    {
        public string? ApiKey { get; init; } = ServerProcessTest.ApiKey;

        /// <summary>
        /// Null leaves the API endpoint to server.port in settings.yml.
        /// </summary>
        public string? ApiUrl { get; init; } = "http://127.0.0.1:0";

        /// <summary>
        /// Passes the API URL through ASPNETCORE_URLS, the way the Docker image does, instead of
        /// the --urls argument.
        /// </summary>
        public bool ApiUrlFromEnvironment { get; init; }

        public string? DataDirectory { get; init; }
        public string? RetiredAppData { get; init; }

        /// <summary>
        /// Null uses the test's free port.
        /// </summary>
        public int? ManagementPort { get; init; }

        public bool ManagementPortFromEnvironment { get; init; } = true;
        public string? Home { get; init; }
    }
}

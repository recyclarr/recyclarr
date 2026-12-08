using Recyclarr.Cli.Tests.Reusable;

namespace Recyclarr.Cli.Tests.Settings;

/// <summary>
/// The CLI sends the server API key from cli.yml, or from RECYCLARR_API_KEY or
/// RECYCLARR_API_KEY_FILE when one is set, so a container can share one secret between the server
/// and the CLI (ADR-027).
/// </summary>
internal sealed class ServerApiKeyHttpTest : CliServerHttpFixture
{
    private const string EnvVar = "RECYCLARR_API_KEY";
    private const string FileEnvVar = "RECYCLARR_API_KEY_FILE";

    private void WriteKey(string? key)
    {
        var keyLine = key is null ? "" : $"\n  api_key: {key}";
        WriteCliSettings($"server:\n  base_url: http://localhost{keyLine}\n");
    }

    [Test]
    public async Task Key_from_cli_yml_is_accepted()
    {
        WriteKey(ApiKey);

        var exitCode = await RunCliAsync("list", "qualities", "radarr");

        exitCode.Should().Be(0);
    }

    [Test]
    public async Task Variable_overrides_cli_yml_key()
    {
        WriteKey("wrong-key");
        SetCliEnvironmentVariable(EnvVar, ApiKey);

        var exitCode = await RunCliAsync("list", "qualities", "radarr");

        exitCode.Should().Be(0);
    }

    [Test]
    public async Task Empty_variable_falls_back_to_cli_yml_key()
    {
        WriteKey(ApiKey);
        SetCliEnvironmentVariable(EnvVar, "");

        var exitCode = await RunCliAsync("list", "qualities", "radarr");

        exitCode.Should().Be(0);
    }

    [Test]
    public async Task Key_file_variable_overrides_cli_yml_key()
    {
        WriteKey("wrong-key");
        SetCliEnvironmentVariable(FileEnvVar, AddCliFile("api-key", ApiKey + "\n"));

        var exitCode = await RunCliAsync("list", "qualities", "radarr");

        exitCode.Should().Be(0);
    }

    [Test]
    public async Task Variable_and_key_file_together_fail_the_command()
    {
        WriteKey(ApiKey);
        SetCliEnvironmentVariable(EnvVar, ApiKey);
        SetCliEnvironmentVariable(FileEnvVar, AddCliFile("api-key", ApiKey));

        var exitCode = await RunCliAsync("list", "qualities", "radarr");

        exitCode.Should().Be(1);
        LogOutput.Should().Contain(EnvVar).And.Contain(FileEnvVar).And.Contain("both set");
    }

    [Test]
    [Arguments(null, DisplayName = "Missing key fails the command and names where to set it")]
    [Arguments("wrong-key", DisplayName = "Wrong key fails the command and names where to set it")]
    public async Task Rejected_key_names_where_to_set_it(string? key)
    {
        WriteKey(key);

        var exitCode = await RunCliAsync("list", "qualities", "radarr");

        exitCode.Should().Be(1);
        LogOutput.Should().Contain("cli.yml").And.Contain(EnvVar);
    }

    [Test]
    public async Task No_key_is_needed_when_the_server_runs_without_authentication()
    {
        Env.Set("RECYCLARR_AUTH_DISABLED", "true");
        Env.Set(EnvVar, null);
        WriteKey(null);

        var exitCode = await RunCliAsync("list", "qualities", "radarr");

        exitCode.Should().Be(0);
    }

    [Test]
    public async Task Rejected_key_on_sync_names_where_to_set_it()
    {
        WriteKey("wrong-key");
        AddInstanceConfig("movies");

        var exitCode = await RunCliAsync("sync");

        exitCode.Should().Be(1);
        LogOutput.Should().Contain("cli.yml").And.Contain(EnvVar);
    }

    [Test]
    public async Task Malformed_key_names_the_yaml_location()
    {
        WriteCliSettings("server: {base_url: http://localhost, api_key: [a]}");

        var exitCode = await RunCliAsync("list", "qualities", "radarr");

        exitCode.Should().Be(1);
        LogOutput.Should().Contain("cli.yml").And.Contain("'server.api_key'");
    }
}

using System.Diagnostics.CodeAnalysis;
using System.IO.Abstractions;
using System.Net;
using Autofac;
using NSubstitute.ExceptionExtensions;
using Recyclarr.Cli.Tests.Reusable;
using Recyclarr.ResourceProviders.Domain;
using Recyclarr.Servarr.CustomFormat;
using Recyclarr.Server.TestLibrary;
using Refit;
using Serilog.Events;

namespace Recyclarr.Cli.Tests.Console.Commands;

/// <summary>
/// Runs list and delete command lines against the in-process server, so parsing, the generated
/// client, server responses, rendering, and exit codes are all exercised together.
/// </summary>
internal sealed class ServerBackedCommandsHttpTest : CliServerHttpFixture
{
    private readonly ICustomFormatService _customFormats = Substitute.For<ICustomFormatService>();

    protected override void RegisterStubsAndMocks(ContainerBuilder builder)
    {
        builder.RegisterInstance(_customFormats).As<ICustomFormatService>();
        builder.RegisterRadarrDetection();
    }

    private void AddGuide()
    {
        var root = Fs.CurrentDirectory().SubDirectory("guide");
        Fs.AddFile(
            root.File("metadata.json"),
            new MockFileData(
                """
                {
                  "json_paths": {
                    "radarr": {
                      "custom_formats": ["cf"], "qualities": ["quality-size"],
                      "naming": ["naming"], "quality_profiles": ["qp"], "custom_format_groups": []
                    },
                    "sonarr": {
                      "custom_formats": [], "qualities": [], "naming": [],
                      "quality_profiles": [], "custom_format_groups": []
                    }
                  }
                }
                """
            )
        );
        Fs.AddFile(
            root.SubDirectory("cf").File("hdr.json"),
            new MockFileData("""{ "trash_id": "cf-hdr", "name": "HDR", "specifications": [] }""")
        );
        Fs.AddFile(
            root.SubDirectory("naming").File("radarr-naming.json"),
            new MockFileData("""{ "folder": { "plex:4": "{Movie Title}" }, "file": {} }""")
        );
        Fs.AddFile(
            root.SubDirectory("quality-size").File("movie.json"),
            new MockFileData("""{ "type": "movie", "qualities": [] }""")
        );
        Fs.AddFile(
            root.SubDirectory("qp").File("hd-bluray-web.json"),
            new MockFileData(
                """{ "trash_id": "qp-hd", "name": "HD Bluray + WEB", "items": [], "formatItems": {} }"""
            )
        );
        Fs.AddFile(
            Paths.ConfigDirectory.File("settings.yml"),
            new MockFileData(
                $"""
                resource_providers:
                  - name: local-guide
                    type: trash-guides
                    path: {root.FullName}
                """
            )
        );
    }

    [Test]
    public async Task List_custom_formats_prints_guide_data_from_the_server()
    {
        AddGuide();

        var exitCode = await RunCliAsync("list", "custom-formats", "radarr", "--format", "tsv");

        exitCode.Should().Be(0);
        StandardOutput.Should().Be("cf-hdr\tHDR\tHDR Formats" + Environment.NewLine);
    }

    /// <summary>
    /// The console folds lines at its width; TSV rows must stay one line each whatever their
    /// length.
    /// </summary>
    [Test]
    public async Task Tsv_rows_longer_than_the_console_stay_on_one_line()
    {
        AddGuide();
        var longName = new string('x', 300);
        Fs.AddFile(
            Fs.CurrentDirectory().SubDirectory("guide", "cf").File("long.json"),
            new MockFileData(
                $$"""{ "trash_id": "cf-long", "name": "{{longName}}", "specifications": [] }"""
            )
        );

        var exitCode = await RunCliAsync("list", "custom-formats", "radarr", "--format", "tsv");

        exitCode.Should().Be(0);
        StandardOutput.Should().Contain($"cf-long\t{longName}\t");
    }

    [Test]
    public async Task Raw_prints_the_same_data_as_tsv_and_warns_on_stderr_that_it_is_deprecated()
    {
        AddGuide();

        var exitCode = await RunCliAsync("list", "custom-formats", "radarr", "--raw");

        exitCode.Should().Be(0);
        StandardOutput.Should().Be("cf-hdr\tHDR\tHDR Formats" + Environment.NewLine);
        StandardError.Should().Contain("--raw is deprecated").And.Contain("--format tsv");
    }

    [Test]
    public async Task An_error_with_tsv_output_goes_to_stderr_and_leaves_stdout_empty()
    {
        AddGuide();
        WriteCliSettings("server:\n  base_url: http://localhost\n  api_key: wrong-key\n");

        var exitCode = await RunCliAsync("list", "custom-formats", "radarr", "--format", "tsv");

        exitCode.Should().Be(1);
        StandardOutput.Should().BeEmpty();
        StandardError.Should().Contain("wrong API key");
    }

    [Test]
    public async Task An_unsupported_format_names_the_formats_the_command_accepts()
    {
        AddGuide();

        var exitCode = await RunCliAsync("list", "custom-formats", "radarr", "--format", "json");

        exitCode.Should().Be(1);
        StandardOutput.Should().BeEmpty();
        LogOutput.Should().Contain("'json' is not a format").And.Contain("Valid values: tsv");
    }

    [Test]
    [Arguments("--format", "json")]
    [Arguments("--format", "tsv", "--log")]
    [Arguments("--raw", "--log")]
    [Arguments("--raw", "--format", "tsv")]
    public async Task Unsupported_or_conflicting_output_options_fail_without_output(
        params string[] options
    )
    {
        AddGuide();

        var exitCode = await RunCliAsync(["list", "custom-formats", "radarr", .. options]);

        exitCode.Should().Be(1);
        StandardOutput.Should().BeEmpty();
    }

    [Test]
    public async Task List_custom_formats_for_an_empty_guide_reports_none()
    {
        AddGuide();

        var exitCode = await RunCliAsync("list", "custom-formats", "sonarr");

        exitCode.Should().Be(0);
        LogOutput.Should().Contain("No custom formats found");
    }

    [Test]
    public async Task List_naming_tsv_output_has_separate_key_and_version_columns()
    {
        AddGuide();

        var exitCode = await RunCliAsync("list", "naming", "radarr", "--format", "tsv");

        exitCode.Should().Be(0);
        StandardOutput.Should().Contain("movie_folder\tplex\tv4\t{Movie Title}");
    }

    /// <summary>
    /// With <c>--log</c> the console is hidden, so the log must name what a list command found.
    /// </summary>
    [Test]
    [Arguments("cf-hdr", "list", "custom-formats", "radarr")]
    [Arguments("qp-hd", "list", "quality-profiles", "radarr")]
    [Arguments("movie", "list", "qualities", "radarr")]
    [Arguments("plex", "list", "naming", "radarr")]
    [Arguments("hd-bluray-web", "config", "list", "templates")]
    public async Task List_commands_log_the_items_they_found(
        string expectedItem,
        params string[] command
    )
    {
        AddGuide();

        var exitCode = await RunCliAsync([.. command, "--log"]);

        exitCode.Should().Be(0);
        LogEntries
            .Should()
            .Contain(e => e.Level == LogEventLevel.Information && e.Message.Contains(expectedItem));
    }

    [Test]
    public async Task Delete_removes_named_custom_formats_through_the_server()
    {
        AddInstanceConfig("movies");
        _customFormats
            .GetCustomFormats(default)
            .ReturnsForAnyArgs([
                new CustomFormatResource { Id = 1, Name = "HDR" },
                new CustomFormatResource { Id = 2, Name = "Keep" },
            ]);

        var exitCode = await RunCliAsync("delete", "custom-formats", "movies", "hdr", "--force");

        exitCode.Should().Be(0);
        await _customFormats.Received().DeleteCustomFormat(1, Arg.Any<CancellationToken>());
        await _customFormats.DidNotReceive().DeleteCustomFormat(2, Arg.Any<CancellationToken>());
        LogOutput.Should().Contain("Deleted 1 custom formats");
    }

    [Test]
    public async Task Delete_fails_when_any_custom_format_fails_to_delete()
    {
        AddInstanceConfig("movies");
        _customFormats
            .GetCustomFormats(default)
            .ReturnsForAnyArgs([
                new CustomFormatResource { Id = 1, Name = "HDR" },
                new CustomFormatResource { Id = 2, Name = "Keep" },
            ]);
        _customFormats
            .DeleteCustomFormat(2, Arg.Any<CancellationToken>())
            .ThrowsAsync(await CreateApiException(HttpStatusCode.InternalServerError));

        var exitCode = await RunCliAsync("delete", "custom-formats", "movies", "--all", "--force");

        exitCode.Should().Be(1);
        await _customFormats.Received().DeleteCustomFormat(1, Arg.Any<CancellationToken>());
        LogOutput.Should().Contain("Failed to delete custom formats");
    }

    [Test]
    public async Task Delete_for_an_unknown_instance_fails_with_the_server_reason()
    {
        AddInstanceConfig("movies");

        var exitCode = await RunCliAsync("delete", "custom-formats", "nope", "--all", "--force");

        exitCode.Should().Be(1);
        LogOutput.Should().Contain("Instance is not configured");
    }

    [Test]
    public async Task Service_failure_is_reported_by_category()
    {
        AddInstanceConfig("movies");
        _customFormats
            .GetCustomFormats(default)
            .ThrowsAsyncForAnyArgs(await CreateApiException(HttpStatusCode.Unauthorized));

        var exitCode = await RunCliAsync("delete", "custom-formats", "movies", "--all", "--force");

        exitCode.Should().Be(1);
        LogOutput.Should().Contain("rejected the API key");
    }

    [SuppressMessage(
        "Reliability",
        "CA2000:Dispose objects before losing scope",
        Justification = "ApiException.Create takes ownership of request and response"
    )]
    private static Task<ApiException> CreateApiException(HttpStatusCode statusCode)
    {
        var request = new HttpRequestMessage(HttpMethod.Get, "http://localhost:7878/api/v3/cf");
        var response = new HttpResponseMessage(statusCode);
        return ApiException.Create(request, HttpMethod.Get, response, new RefitSettings());
    }
}

using System.IO.Abstractions;
using System.Text.Json;
using Autofac;
using NSubstitute.ExceptionExtensions;
using Recyclarr.Cli.Processors.Sync;
using Recyclarr.Cli.Tests.Reusable;
using Recyclarr.Client.V1;
using Recyclarr.Config.Models;
using Recyclarr.Core.TestLibrary;
using Recyclarr.Pipelines.CustomFormat;
using Recyclarr.Pipelines.MediaManagement;
using Recyclarr.Pipelines.MediaNaming.Radarr;
using Recyclarr.Pipelines.QualityProfile;
using Recyclarr.Pipelines.QualitySize;
using Recyclarr.Platform;
using Recyclarr.Sync;
using Recyclarr.Sync.Results;
using Serilog.Events;
using QualityProfileScoreReason = Recyclarr.Pipelines.QualityProfile.QualityProfileScoreReason;
using SupportedServices = Recyclarr.TrashGuide.SupportedServices;

namespace Recyclarr.Cli.Tests.Processors.Sync;

/// <summary>
/// Drives the real command handler against a real in-process server over HTTP. Everything the CLI
/// observes here (job creation, polling, terminal status) travels the same wire it does in
/// production; only the sync engine behind the server is stubbed.
/// </summary>
internal sealed class SyncCommandHandlerHttpTest : CliServerHttpFixture
{
    private const string InstanceName = "real-instance";

    /// <summary>
    /// The ANSI "erase line" control sequence; the live display emits it to redraw its table.
    /// </summary>
    private const string EraseLine = "\u001b[2K";

    private static readonly SyncInstanceResult Succeeded = new(
        InstanceName,
        SupportedServices.Radarr,
        []
    );

    private static readonly SyncInstanceResult Failed = new(
        "other-instance",
        SupportedServices.Radarr,
        [],
        failure: new ServiceUnavailableFailure()
    );

    private readonly ISyncOrchestrator _orchestrator = Substitute.For<ISyncOrchestrator>();

    protected override void RegisterStubsAndMocks(ContainerBuilder builder)
    {
        builder.RegisterInstance(_orchestrator);
    }

    [Before(Test)]
    public void SyncSucceedsByDefault()
    {
        SyncReturns(new SyncRunResult([Succeeded]));
    }

    /// <summary>
    /// Decides how the stubbed sync "went"; call before the test triggers a job.
    /// </summary>
    private void SyncReturns(SyncRunResult result)
    {
        _orchestrator.RunAsync(default!, default!, default!, default).ReturnsForAnyArgs(result);
    }

    [Test]
    public async Task A_sync_that_succeeded_exits_successfully()
    {
        AddInstanceConfig(InstanceName);

        var result = await RunSync();

        result.Should().Be(ExitStatus.Succeeded);
        (await TerminalStatusOfTheOnlyJob()).Should().Be("Succeeded");
    }

    [Test]
    public async Task Server_diagnostics_are_reported_with_the_sync_results()
    {
        Env.Set("CRON_SCHEDULE", "0 4 * * *");
        AddInstanceConfig(InstanceName);

        var result = await RunSync();

        result.Should().Be(ExitStatus.Succeeded);
        LogEntries
            .Should()
            .Contain(x =>
                x.Level == LogEventLevel.Warning
                && x.Message.Contains("CRON_SCHEDULE is no longer used", StringComparison.Ordinal)
            );
    }

    [Test]
    public async Task Server_diagnostic_documentation_links_show_their_full_address()
    {
        const string url = "https://recyclarr.dev/guide/upgrade-guide/v9.0/#cron-schedule";
        Env.Set("CRON_SCHEDULE", "0 4 * * *");
        AddInstanceConfig(InstanceName);

        await RunSync();

        ConsoleOutput.Should().Contain("v9.0 upgrade guide").And.Contain(url);
        LogEntries
            .Should()
            .Contain(x =>
                x.Message.EndsWith($"See v9.0 upgrade guide: {url}", StringComparison.Ordinal)
            );
    }

    [Test]
    [Arguments(false, ExitStatus.Succeeded)]
    [Arguments(true, ExitStatus.Failed)]
    public async Task Unavailable_server_diagnostics_leave_results_and_exit_status_unchanged(
        bool syncFails,
        ExitStatus expected
    )
    {
        AddInstanceConfig(InstanceName);
        if (syncFails)
        {
            SyncReturns(
                new SyncRunResult([
                    new SyncInstanceResult(
                        InstanceName,
                        SupportedServices.Radarr,
                        [],
                        failure: new ServiceUnavailableFailure()
                    ),
                ])
            );
        }

        var diagnostics = Substitute.For<IDiagnosticsApi>();
        diagnostics
            .Diagnostics()
            .ThrowsAsyncForAnyArgs(new HttpRequestException("diagnostics unavailable"));

        var result = await RunSync(diagnostics: diagnostics);

        result.Should().Be(expected);
        LogEntries
            .Should()
            .Contain(x =>
                x.Level == LogEventLevel.Information
                && x.Message.Contains("finished with status", StringComparison.Ordinal)
            );
    }

    /// <summary>
    /// A partial sync applied everything it could, which the CLI has always reported as success.
    /// </summary>
    [Test]
    public async Task A_sync_that_was_only_partial_still_exits_successfully()
    {
        AddInstanceConfig(InstanceName);
        SyncReturns(new SyncRunResult([Succeeded, Failed]));

        var result = await RunSync();

        result.Should().Be(ExitStatus.Succeeded);
        (await TerminalStatusOfTheOnlyJob()).Should().Be("Partial");
    }

    [Test]
    public async Task A_sync_that_failed_exits_with_failure()
    {
        AddInstanceConfig(InstanceName);
        SyncReturns(new SyncRunResult([Failed]));

        var result = await RunSync();

        result.Should().Be(ExitStatus.Failed);
        (await TerminalStatusOfTheOnlyJob()).Should().Be("Failed");
    }

    [Test]
    public async Task An_interactive_terminal_shows_live_instance_progress()
    {
        AddInstanceConfig(InstanceName);
        CliConsole.Profile.Capabilities.Interactive = true;
        CliConsole.EmitAnsiSequences = true;

        var result = await RunSync();

        result.Should().Be(ExitStatus.Succeeded);
        ConsoleOutput.Should().Contain("Legend:").And.Contain(EraseLine);
    }

    /// <summary>
    /// Live-display cursor operations can fail on a redirected stream (notably on Windows), so a
    /// non-interactive console must reach the results without them. The results table uses the
    /// same status symbols, so the legend still explains them.
    /// </summary>
    [Test]
    public async Task A_non_interactive_console_shows_the_legend_and_results_without_live_progress()
    {
        AddInstanceConfig(InstanceName);
        CliConsole.EmitAnsiSequences = true;

        var result = await RunSync();

        result.Should().Be(ExitStatus.Succeeded);
        ConsoleOutput
            .Should()
            .Contain("Legend:")
            .And.NotContain(EraseLine)
            .And.Contain(InstanceName);
    }

    /// <summary>
    /// Log mode discards console output, but live-display
    /// cursor operations bypass that writer, so the console must stop claiming to be interactive.
    /// </summary>
    [Test]
    public async Task Log_mode_syncs_without_an_interactive_console()
    {
        AddInstanceConfig(InstanceName);
        CliConsole.Profile.Capabilities.Interactive = true;

        var exitCode = await RunCliAsync("sync", "--log");

        exitCode.Should().Be((int)ExitStatus.Succeeded);
        CliConsole.Profile.Capabilities.Interactive.Should().BeFalse();
        LogOutput.Should().Contain("Instance real-instance finished with status Succeeded");
    }

    /// <summary>
    /// Scripts pipe <c>sync --format json</c> to tools like jq, so stdout must hold exactly the
    /// API's results document and nothing of the human interface.
    /// </summary>
    [Test]
    public async Task Json_format_prints_only_the_results_document_the_api_returns()
    {
        AddInstanceConfig(InstanceName);

        var exitCode = await RunCliAsync("sync", "--format", "json");

        exitCode.Should().Be((int)ExitStatus.Succeeded);
        var jobId = (await ListJobs()).Should().ContainSingle().Subject.Id;
        using var response = await Connection.SyncResultsDocument.Results(jobId, Ct);
        StandardOutput.Should().Be(response.Content + Environment.NewLine);
        (ConsoleOutput + StandardError).Should().NotContain("Legend:");
    }

    [Test]
    public async Task Json_format_prints_the_results_of_a_failed_sync_and_exits_with_failure()
    {
        AddInstanceConfig(InstanceName);
        SyncReturns(new SyncRunResult([Failed]));

        var exitCode = await RunCliAsync("sync", "--format", "json");

        exitCode.Should().Be((int)ExitStatus.Failed);
        using var document = JsonDocument.Parse(StandardOutput);
        document.RootElement.GetProperty("status").GetString().Should().Be("failed");
    }

    [Test]
    public async Task Json_format_with_preview_prints_the_results_of_a_preview_job()
    {
        AddInstanceConfig(InstanceName);

        var exitCode = await RunCliAsync("sync", "--preview", "--format", "json");

        exitCode.Should().Be((int)ExitStatus.Succeeded);
        var jobId = (await ListJobs()).Should().ContainSingle().Subject.Id;
        using var job = await Api.JobsGet(jobId, Ct);
        job.Content.Should().NotBeNull();
        job.Content.Preview.Should().BeTrue();
        using var document = JsonDocument.Parse(StandardOutput);
        document.RootElement.GetProperty("id").GetGuid().Should().Be(jobId);
    }

    [Test]
    public async Task Json_format_reports_a_refused_request_on_stderr_and_prints_no_data()
    {
        AddInstanceConfig(InstanceName);

        var exitCode = await RunCliAsync("sync", "-i", "no-such-instance", "--format", "json");

        exitCode.Should().Be((int)ExitStatus.Failed);
        StandardOutput.Should().BeEmpty();
        StandardError.Should().Contain("no-such-instance");
    }

    [Test]
    [Arguments("--format", "tsv")]
    [Arguments("--format", "json", "--log")]
    public async Task Unsupported_or_conflicting_output_options_fail_without_a_sync(
        params string[] options
    )
    {
        AddInstanceConfig(InstanceName);

        var exitCode = await RunCliAsync(["sync", .. options]);

        exitCode.Should().Be((int)ExitStatus.Failed);
        StandardOutput.Should().BeEmpty();
        (await ListJobs()).Should().BeEmpty();
    }

    /// <summary>
    /// The server refuses a request naming an unconfigured instance and never creates a job.
    /// </summary>
    [Test]
    public async Task A_refused_request_fails_the_command_and_leaves_no_job_to_poll()
    {
        AddInstanceConfig(InstanceName);

        var result = await RunSync(new CreateSyncJobRequest { Instances = ["no-such-instance"] });

        result.Should().Be(ExitStatus.Failed);
        (await ListJobs()).Should().BeEmpty();
    }

    [Test]
    public async Task A_request_for_an_invalid_instance_reports_its_errors()
    {
        Fs.AddFile(
            Paths.ConfigDirectory.File("recyclarr.yml"),
            new MockFileData("radarr:\n  broken:\n    base_url: http://localhost:7878\n")
        );

        var result = await RunSync(new CreateSyncJobRequest { Instances = ["broken"] });

        result.Should().Be(ExitStatus.Failed);
        LogEntries
            .Should()
            .Contain(x =>
                x.Level == LogEventLevel.Error
                && x.Message.Contains("broken", StringComparison.Ordinal)
                && x.Message.Contains("api_key must be set", StringComparison.Ordinal)
            );
    }

    [Test]
    public async Task Outcomes_appear_in_the_diagnostics_panel_and_the_log_with_their_instance()
    {
        AddInstanceConfig(InstanceName, Failed.InstanceName);
        var identity = new CustomFormatIdentity("cf-x264", "x264");
        SyncReturns(
            new SyncRunResult(
                [
                    new SyncInstanceResult(
                        InstanceName,
                        SupportedServices.Radarr,
                        [
                            NewPipelineResult.CustomFormats(
                                [
                                    new CustomFormatAmbiguousMatchOutcome(
                                        identity,
                                        [new("x264", 1), new("x264 copy", 2)]
                                    ),
                                    new CustomFormatAdoptedOutcome(identity, 7),
                                    new CustomFormatDuplicateNameOutcome(
                                        "Shared",
                                        ["cf-a", "cf-b"]
                                    ),
                                ],
                                [],
                                failed: 1
                            ),
                        ],
                        fault: new SyncFault("instance-ref")
                    ),
                    Failed,
                ],
                new SyncFault("run-ref")
            )
        );

        var result = await RunSync();

        const string ambiguous =
            "[real-instance] Custom Format 'x264' (cf-x264) cannot sync because multiple service "
            + "formats match its name: 'x264' (ID 1), 'x264 copy' (ID 2)";
        const string adopted =
            "[real-instance] Custom Format 'x264' (cf-x264) already existed in the service (ID 7)";
        const string duplicateName =
            "[real-instance] Custom Format name 'Shared' is used by multiple trash IDs (cf-a, "
            + "cf-b), so none of them sync";
        const string unreachable =
            "[other-instance] The service could not be reached. Check base_url and that the "
            + "service is up.";

        result.Should().Be(ExitStatus.Failed);
        ConsoleOutput
            .Should()
            .Contain("Sync Diagnostics")
            .And.Contain(ambiguous)
            .And.Contain(adopted)
            .And.Contain(duplicateName)
            .And.Contain(unreachable)
            .And.Contain("[real-instance] Unexpected sync fault. Reference: instance-ref")
            .And.Contain("• Unexpected sync fault. Reference: run-ref")
            .And.MatchRegex(@"✗\s+other-instance\s+--\s+--\s+--\s+--\s+--");
        LogOutput
            .Should()
            .Contain(ambiguous)
            .And.Contain(adopted)
            .And.Contain(unreachable)
            .And.Contain("Unexpected sync fault. Reference: run-ref");
    }

    [Test]
    public async Task A_sync_without_outcomes_shows_no_diagnostics_or_not_synced_panel()
    {
        AddInstanceConfig(InstanceName);

        await RunSync();

        ConsoleOutput.Should().NotContain("Sync Diagnostics").And.NotContain("Not Synced");
    }

    [Test]
    public async Task Instances_a_faulted_run_never_reached_are_listed_as_not_synced()
    {
        AddInstanceConfig(InstanceName, "unreached");
        SyncReturns(new SyncRunResult([Succeeded], new SyncFault("run-ref")));

        await RunSync();

        ConsoleOutput
            .Should()
            .MatchRegex(@"unreached\s+│\s*\n│\s+Not run; the sync stopped early \(see Errors\)");
        LogEntries
            .Should()
            .Contain(
                (LogEventLevel.Warning, "[unreached] Not synced: Not run; the sync stopped early")
            );
    }

    [Test]
    public async Task Instances_left_out_of_syncs_are_listed_as_not_synced()
    {
        AddConfigWithLeftOutInstance();

        await RunSync();

        ConsoleOutput
            .Should()
            .MatchRegex(@"✗\s+broken(\s+--){5}")
            .And.MatchRegex(
                @"broken\s+│\s*\n│\s+Left out; its configuration has errors \(see Errors\)"
            );
        LogEntries
            .Should()
            .Contain(
                (
                    LogEventLevel.Warning,
                    "[broken] Not synced: Left out; its configuration has errors"
                )
            );
    }

    [Test]
    [Arguments(Recyclarr.Client.V1.SupportedServices.Radarr, true, true)]
    [Arguments(Recyclarr.Client.V1.SupportedServices.Sonarr, true, false)]
    [Arguments(null, false, false)]
    public async Task Left_out_instances_are_listed_only_when_the_sync_would_include_them(
        Recyclarr.Client.V1.SupportedServices? service,
        bool enabled,
        bool listed
    )
    {
        AddConfigWithLeftOutInstance(enabled);

        var result = await RunSync(new CreateSyncJobRequest { Service = service });

        result.Should().Be(ExitStatus.Succeeded);
        if (listed)
        {
            ConsoleOutput.Should().MatchRegex(@"✗\s+broken").And.Contain("Left out");
        }
        else
        {
            ConsoleOutput.Should().NotMatchRegex(@"✗\s+broken").And.NotContain("Left out");
        }
    }

    [Test]
    public async Task A_long_list_of_items_that_did_not_sync_wraps_between_names()
    {
        AddInstanceConfig(InstanceName);
        var names = Enumerable.Range(1, 20).Select(i => $"Long Custom Format Name {i:D2}").ToList();
        SyncReturns(
            new SyncRunResult([
                new SyncInstanceResult(
                    InstanceName,
                    SupportedServices.Radarr,
                    [
                        NewPipelineResult.CustomFormats(
                            [
                                .. names.Select(x => new CustomFormatCreateRejectedOutcome(
                                    new CustomFormatIdentity($"cf-{x}", x)
                                )),
                            ],
                            [],
                            failed: names.Count
                        ),
                    ]
                ),
            ])
        );

        await RunSync();

        ConsoleOutput.Should().Contain("Custom Formats (20)");
        foreach (var name in names)
        {
            ConsoleOutput.Should().MatchRegex($@"[│ ,]{name}(,|\s)");
        }
    }

    [Test]
    public async Task Items_that_did_not_sync_are_listed_by_instance_and_pipeline()
    {
        AddInstanceConfig(InstanceName, Failed.InstanceName);
        SyncReturns(
            new SyncRunResult([
                new SyncInstanceResult(
                    InstanceName,
                    SupportedServices.Radarr,
                    [
                        NewPipelineResult.Blocked(
                            NewPipelineResult.CustomFormats([], []),
                            PipelineType.QualityProfile
                        ),
                        NewPipelineResult.QualityProfiles(
                            [
                                new QualityProfileDuplicateNameOutcome("HD"),
                                new QualityProfileResetScoreReferenceMismatchOutcome(
                                    new UserDefinedQualityProfileIdentity("UHD"),
                                    ["Personal LQ"],
                                    []
                                ),
                                new QualityProfileAdoptedOutcome(
                                    new UserDefinedQualityProfileIdentity("SD"),
                                    3
                                ),
                            ],
                            [NewProfile("SD")],
                            failed: 2
                        ),
                        NewPipelineResult.QualitySizes(
                            [
                                new QualitySizePreferredGreaterThanMaximumOutcome(
                                    "WEB",
                                    new QualitySizeValue.Numeric(90),
                                    new QualitySizeValue.Numeric(80)
                                ),
                            ],
                            [],
                            failed: 1
                        ),
                        NewPipelineResult.RadarrNaming(
                            null,
                            [
                                new RadarrNamingReferenceMismatchOutcome(
                                    RadarrNamingFormatField.StandardMovieFormat,
                                    "bogus"
                                ),
                            ]
                        ),
                    ]
                ),
                Failed,
            ])
        );

        await RunSync();

        ConsoleOutput
            .Should()
            .Contain("Not Synced")
            .And.MatchRegex(@"Custom Formats\s+All; blocked by Quality Profiles")
            .And.MatchRegex(@"Quality Profiles \(2\)\s+HD, UHD")
            .And.MatchRegex(@"Quality Sizes \(1\)\s+WEB")
            .And.MatchRegex(@"Media Naming \(1\)\s+standardMovieFormat")
            .And.Contain("Nothing synced (see Errors)")
            .And.NotMatchRegex(@"Quality Profiles \(\d\)\s+.*SD");
        ConsoleOutput
            .IndexOf("Not Synced", StringComparison.Ordinal)
            .Should()
            .BeLessThan(ConsoleOutput.IndexOf("Sync Diagnostics", StringComparison.Ordinal));
        LogEntries
            .Should()
            .Contain(
                (LogEventLevel.Warning, "[real-instance] Not synced: Quality Profiles (2): HD, UHD")
            )
            .And.Contain(
                (
                    LogEventLevel.Warning,
                    "[real-instance] Not synced: Custom Formats: All; blocked by Quality Profiles"
                )
            )
            .And.Contain((LogEventLevel.Warning, "[other-instance] Not synced: Nothing synced"));
    }

    [Test]
    public async Task The_final_table_counts_changes_and_marks_blocked_pipelines_as_not_run()
    {
        AddInstanceConfig(InstanceName);
        SyncReturns(
            new SyncRunResult([
                new SyncInstanceResult(
                    InstanceName,
                    SupportedServices.Radarr,
                    [
                        NewPipelineResult.CustomFormats(
                            [],
                            [Create("cf1", "One"), Create("cf2", "Two")]
                        ),
                        NewPipelineResult.Blocked(
                            NewPipelineResult.QualityProfiles([], []),
                            PipelineType.CustomFormat
                        ),
                    ]
                ),
            ])
        );

        await RunSync();

        ConsoleOutput.Should().MatchRegex(@"real-instance\s+2\s+--");
    }

    [Test]
    public async Task Preview_shows_each_change_with_its_current_and_desired_value()
    {
        AddInstanceConfig(InstanceName);
        SyncReturns(
            new SyncRunResult([
                new SyncInstanceResult(
                    InstanceName,
                    SupportedServices.Radarr,
                    [
                        NewPipelineResult.CustomFormats([], [Create("cf1", "Bad Dual Groups")]),
                        NewPipelineResult.QualitySizes(
                            [],
                            [
                                Size(
                                    "Bluray-1080p",
                                    new QualitySizeValue.Numeric(50),
                                    new QualitySizeValue.Numeric(50.4m)
                                ),
                            ]
                        ),
                        NewPipelineResult.RadarrNaming(
                            new PlannedRadarrNamingResource
                            {
                                Action = PlannedAction.Update,
                                StandardMovieFormat = PlannedValue.Compared<string?>(
                                    "{Movie}",
                                    "{Title}"
                                ),
                            }
                        ),
                    ]
                ),
            ])
        );

        await RunSync(new CreateSyncJobRequest { Preview = true });

        ConsoleOutput
            .Should()
            .MatchRegex(@"real-instance preview\s+\+1\s+~2")
            .And.MatchRegex(@"\+ Bad Dual Groups\s+from custom_formats")
            .And.MatchRegex(@"~ Bluray-1080p\s+│\s+└── Min\s+50 → 50\.4")
            .And.MatchRegex(@"Movie\s+\{Movie\} → \{Title\}")
            .And.Contain("1 to create, 2 to update, 0 to delete across 1 instance.");
    }

    [Test]
    public async Task A_normal_run_shows_no_change_sections()
    {
        AddInstanceConfig(InstanceName);
        SyncReturns(
            new SyncRunResult([
                new SyncInstanceResult(
                    InstanceName,
                    SupportedServices.Radarr,
                    [NewPipelineResult.CustomFormats([], [Create("cf1", "Bad Dual Groups")])]
                ),
            ])
        );

        await RunSync();

        ConsoleOutput.Should().NotContain("Bad Dual Groups").And.NotContain("Nothing was changed");
    }

    [Test]
    public async Task The_final_table_marks_each_pipeline_status_and_counts_its_changes()
    {
        AddInstanceConfig(InstanceName);
        SyncReturns(
            new SyncRunResult([
                new SyncInstanceResult(
                    InstanceName,
                    SupportedServices.Radarr,
                    [
                        NewPipelineResult.CustomFormats([], []),
                        NewPipelineResult.QualityProfiles(
                            [new QualityProfileDuplicateNameOutcome("HD")],
                            [NewProfile("HD")],
                            failed: 1
                        ),
                        NewPipelineResult.QualitySizes([], [], failed: 1),
                        NewPipelineResult.RadarrNaming(
                            new PlannedRadarrNamingResource
                            {
                                Action = PlannedAction.Update,
                                RenameMovies = PlannedValue.Compared<bool?>(false, true),
                                StandardMovieFormat = PlannedValue.Compared<string?>("a", "b"),
                                MovieFolderFormat = PlannedValue.Compared<string?>("c", "c"),
                            }
                        ),
                        NewPipelineResult.MediaManagement(PropersAndRepacks(PlannedAction.Update)),
                    ]
                ),
            ])
        );

        await RunSync();

        ConsoleOutput.Should().MatchRegex(@"~\s+real-instance\s+✓\s+~\s+✗\s+2\s+1");
    }

    [Test]
    public async Task An_instance_without_results_keeps_its_progress_status_in_the_final_table()
    {
        Fs.AddFile(
            Paths.ConfigDirectory.File("recyclarr.yml"),
            new MockFileData(
                $"""
                radarr:
                  {InstanceName}:
                    base_url: http://localhost:7878
                    api_key: asdf
                  second-instance:
                    base_url: http://localhost:7879
                    api_key: asdf
                """
            )
        );

        await RunSync();

        ConsoleOutput.Should().MatchRegex(@"--\s+second-instance\s+--\s+--\s+--\s+--\s+--");
    }

    [Test]
    public async Task Preview_renders_every_pipeline_section()
    {
        AddInstanceConfig(InstanceName);
        var groupSource = new CustomFormatSourceInfo(
            CfSource.CfGroupImplicit,
            "Golden Rule",
            CfInclusionReason.Required,
            ["HD Bluray"]
        );

        SyncReturns(
            new SyncRunResult([
                new SyncInstanceResult(
                    InstanceName,
                    SupportedServices.Radarr,
                    [
                        NewPipelineResult.CustomFormats(
                            [],
                            [Cf(PlannedAction.Create, "cf-x265", "x265 (HD)", groupSource)]
                        ),
                        NewPipelineResult.QualityProfiles([], [NewProfile("HD Bluray")]),
                        NewPipelineResult.QualitySizes(
                            [],
                            [
                                Size(
                                    "Bluray-2160p",
                                    new QualitySizeValue.Numeric(1),
                                    new QualitySizeValue.Numeric(1),
                                    new QualitySizeValue.Numeric(400),
                                    new QualitySizeValue.Unlimited()
                                ),
                            ]
                        ),
                        NewPipelineResult.RadarrNaming(null),
                        NewPipelineResult.Blocked(
                            NewPipelineResult.MediaManagement(null),
                            PipelineType.CustomFormat
                        ),
                    ]
                ),
            ])
        );

        await RunSync(new CreateSyncJobRequest { Preview = true });

        ConsoleOutput
            .Should()
            .Contain("+ x265 (HD)  from group Golden Rule, required (via profile HD Bluray)")
            .And.Contain("+ HD Bluray")
            .And.MatchRegex(@"Upgrade Until Quality\s+Bluray-1080p")
            .And.Contain("✓ Bluray-1080p")
            .And.MatchRegex(@"x264\s+50")
            .And.NotContain("UNSET →")
            .And.NotContain("Schema Default")
            .And.MatchRegex(@"Max\s+400 → Unlimited")
            .And.Contain("Media Naming  no changes")
            .And.Contain("Media Management  not run (blocked by Custom Formats)");
    }

    [Test]
    public async Task Preview_describes_moved_qualities_by_the_neighbor_they_crossed()
    {
        AddInstanceConfig(InstanceName);
        var profile = NewProfileUpdate("HD", PlannedAction.Unchanged) with
        {
            Action = PlannedAction.Update,
            Qualities = Set(
                PlannedValue.Compared<IReadOnlyList<QualityProfileQualityLayoutItem>>(
                    [Quality("Bluray-1080p"), Quality("WEB-1080p"), Quality("HDTV-1080p")],
                    [Quality("HDTV-1080p"), Quality("Bluray-1080p"), Quality("WEB-1080p")],
                    true
                )
            ),
        };

        SyncReturns(
            new SyncRunResult([
                new SyncInstanceResult(
                    InstanceName,
                    SupportedServices.Radarr,
                    [NewPipelineResult.QualityProfiles([], [profile])]
                ),
            ])
        );

        await RunSync(new CreateSyncJobRequest { Preview = true });

        ConsoleOutput
            .Should()
            .MatchRegex(@"✓ HDTV-1080p ↑\s+was below WEB-1080p")
            .And.NotMatchRegex(@"Bluray-1080p [↑↓]")
            .And.NotMatchRegex(@"WEB-1080p [↑↓]");

        static QualityProfileQuality Quality(string name) => new() { Name = name, Allowed = true };
    }

    [Test]
    public async Task Diagnostics_list_by_severity_and_explain_pipelines_without_outcomes()
    {
        AddInstanceConfig(InstanceName);
        SyncReturns(
            new SyncRunResult([
                new SyncInstanceResult(
                    InstanceName,
                    SupportedServices.Radarr,
                    [
                        NewPipelineResult.CustomFormats(
                            [new CustomFormatAdoptedOutcome(new("cf-x264", "x264"), 7)],
                            []
                        ),
                        NewPipelineResult.Blocked(
                            NewPipelineResult.QualityProfiles([], []),
                            PipelineType.CustomFormat
                        ),
                        NewPipelineResult.QualitySizes([], [], failed: 1),
                    ],
                    planningOutcomes:
                    [
                        new CustomFormatGroupReferenceMismatchPlanningOutcome("missing-group"),
                        new CustomFormatGroupRequiredItemExcludedPlanningOutcome("group", "cf"),
                    ]
                ),
            ])
        );

        await RunSync();

        const string blockingPlan =
            "[real-instance] Custom Format group 'missing-group' does not exist in the guide";
        const string blocked = "[real-instance] Quality Profiles blocked by Custom Formats";
        const string failedStatus = "[real-instance] Quality Sizes completed with status Failed";
        const string advisoryPlan =
            "[real-instance] Excluding required Custom Format 'cf' from group 'group' has no "
            + "effect (required formats are always included)";
        const string adopted =
            "[real-instance] Custom Format 'x264' (cf-x264) already existed in the service (ID "
            + "7); Recyclarr now manages it";

        var errors = ConsoleOutput.IndexOf("Errors", StringComparison.Ordinal);
        var warnings = ConsoleOutput.IndexOf("Warnings", StringComparison.Ordinal);
        var information = ConsoleOutput.IndexOf("Information", StringComparison.Ordinal);
        new[] { errors, warnings, information }.Should().BeInAscendingOrder();
        foreach (var error in new[] { blockingPlan, blocked, failedStatus })
        {
            ConsoleOutput
                .IndexOf(error, StringComparison.Ordinal)
                .Should()
                .BeInRange(errors, warnings);
        }

        ConsoleOutput
            .IndexOf(advisoryPlan, StringComparison.Ordinal)
            .Should()
            .BeInRange(warnings, information);
        ConsoleOutput
            .IndexOf(adopted, StringComparison.Ordinal)
            .Should()
            .BeGreaterThan(information);

        LogEntries
            .Should()
            .Contain((LogEventLevel.Error, blockingPlan))
            .And.Contain((LogEventLevel.Error, blocked))
            .And.Contain((LogEventLevel.Warning, advisoryPlan))
            .And.Contain((LogEventLevel.Information, adopted));
    }

    [Test]
    public async Task Each_instance_logs_a_summary_of_its_changes()
    {
        AddInstanceConfig(InstanceName);
        SyncReturns(
            new SyncRunResult([
                new SyncInstanceResult(
                    InstanceName,
                    SupportedServices.Radarr,
                    [
                        NewPipelineResult.CustomFormats(
                            [],
                            [Create("cf1", "One"), Create("cf2", "Two")]
                        ),
                    ]
                ),
            ])
        );

        await RunSync();

        LogEntries
            .Should()
            .Contain(
                (
                    LogEventLevel.Information,
                    "Instance real-instance finished with status Succeeded; changes: "
                        + "Custom Formats 2"
                )
            );
    }

    [Test]
    public async Task The_final_table_counts_every_kind_of_change_but_not_unchanged_items()
    {
        AddInstanceConfig(InstanceName);
        var one = new QualitySizeValue.Numeric(1);
        var two = new QualitySizeValue.Numeric(2);
        var source = new CustomFormatSourceInfo(
            CfSource.FlatConfig,
            null,
            CfInclusionReason.None,
            []
        );
        SyncReturns(
            new SyncRunResult([
                new SyncInstanceResult(
                    InstanceName,
                    SupportedServices.Radarr,
                    [
                        NewPipelineResult.CustomFormats(
                            [],
                            [
                                Create("cf1", "One"),
                                Cf(PlannedAction.Update, "cf2", "Two", source),
                                Cf(PlannedAction.Unchanged, "cf4", "Four", source),
                            ],
                            [new CustomFormatIdentity("cf3", "Three")]
                        ),
                        NewPipelineResult.QualityProfiles(
                            [],
                            [
                                NewProfile("HD"),
                                NewProfileUpdate("UHD"),
                                NewProfileUpdate("SD", PlannedAction.Unchanged),
                            ]
                        ),
                        NewPipelineResult.QualitySizes(
                            [],
                            [
                                Size("Bluray-1080p", one, two),
                                Size("WEB", one, two),
                                Size("HDTV", one, one),
                            ]
                        ),
                    ]
                ),
            ])
        );

        await RunSync();

        ConsoleOutput.Should().MatchRegex(@"✓\s+real-instance\s+3\s+2\s+2\s+--\s+--");
    }

    [Test]
    public async Task Preview_shows_changed_profiles_and_media_management_as_current_and_new()
    {
        AddInstanceConfig(InstanceName);
        SyncReturns(
            new SyncRunResult([
                new SyncInstanceResult(
                    InstanceName,
                    SupportedServices.Radarr,
                    [
                        NewPipelineResult.QualityProfiles(
                            [],
                            [
                                NewProfileUpdate("UHD"),
                                NewProfileUpdate("SD", PlannedAction.Unchanged),
                            ]
                        ),
                        NewPipelineResult.MediaManagement(PropersAndRepacks(PlannedAction.Update)),
                    ]
                ),
            ])
        );

        await RunSync(new CreateSyncJobRequest { Preview = true });

        ConsoleOutput
            .Should()
            .Contain("~ UHD")
            .And.MatchRegex(@"Minimum Format Score\s+0 → 10")
            .And.MatchRegex(@"Language\s+English → French")
            .And.MatchRegex(@"✗ Remux-2160p\s+now denied")
            .And.MatchRegex(@"x265 \(HD\)\s+0 → -10000")
            .And.MatchRegex(@"Download Propers and Repacks\s+PreferAndUpgrade → DoNotPrefer");
        ConsoleOutput
            .Should()
            .NotContain("~ SD")
            .And.NotContain("Kept Score")
            .And.NotContain("Upgrade Until Score");
    }

    private static PlannedMediaManagementResource PropersAndRepacks(PlannedAction action) =>
        new()
        {
            Action = action,
            PropersAndRepacks = PlannedValue.Compared<PropersAndRepacksMode?>(
                action == PlannedAction.Update
                    ? PropersAndRepacksMode.PreferAndUpgrade
                    : PropersAndRepacksMode.DoNotPrefer,
                PropersAndRepacksMode.DoNotPrefer
            ),
        };

    [Test]
    public async Task Diagnostics_are_sorted_by_instance_then_message()
    {
        AddInstanceConfig("zeta", "alpha");
        SyncReturns(
            new SyncRunResult([
                new SyncInstanceResult(
                    "zeta",
                    SupportedServices.Radarr,
                    [
                        NewPipelineResult.QualitySizes(
                            [new QualitySizeServiceQualityNotFoundOutcome("B")],
                            []
                        ),
                    ]
                ),
                new SyncInstanceResult(
                    "alpha",
                    SupportedServices.Radarr,
                    [
                        NewPipelineResult.QualitySizes(
                            [
                                new QualitySizeServiceQualityNotFoundOutcome("B"),
                                new QualitySizeServiceQualityNotFoundOutcome("A"),
                            ],
                            []
                        ),
                    ]
                ),
            ])
        );

        await RunSync();

        string[] expectedOrder =
        [
            "[alpha] The service has no quality 'A'",
            "[alpha] The service has no quality 'B'",
            "[zeta] The service has no quality 'B'",
        ];

        expectedOrder
            .Select(x => ConsoleOutput.IndexOf(x, StringComparison.Ordinal))
            .Should()
            .BeInAscendingOrder()
            .And.NotContain(-1);
    }

    [Test]
    public async Task Profile_size_and_naming_outcomes_use_their_own_wording()
    {
        AddInstanceConfig(InstanceName);
        SyncReturns(
            new SyncRunResult([
                new SyncInstanceResult(
                    InstanceName,
                    SupportedServices.Radarr,
                    [
                        NewPipelineResult.QualityProfiles(
                            [
                                new QualityProfileRenameBlockedOutcome(
                                    new UserDefinedQualityProfileIdentity("HD"),
                                    new QualityProfileServiceMatch("HD Old", 4)
                                ),
                            ],
                            [],
                            failed: 1
                        ),
                        NewPipelineResult.QualitySizes(
                            [
                                new QualitySizePreferredGreaterThanMaximumOutcome(
                                    "WEB",
                                    new QualitySizeValue.Numeric(90),
                                    new QualitySizeValue.Numeric(80)
                                ),
                            ],
                            [],
                            failed: 1
                        ),
                        NewPipelineResult.RadarrNaming(
                            null,
                            [
                                new RadarrNamingReferenceMismatchOutcome(
                                    RadarrNamingFormatField.StandardMovieFormat,
                                    "bogus"
                                ),
                            ]
                        ),
                    ]
                ),
            ])
        );

        await RunSync();

        ConsoleOutput
            .Should()
            .Contain(
                "[real-instance] Quality profile 'HD' cannot be renamed to 'HD Old' because a "
                    + "profile with that name already exists (ID 4)"
            )
            .And.Contain(
                "[real-instance] Quality 'WEB': preferred (90) cannot be greater than max (80)"
            )
            .And.Contain(
                "[real-instance] Media naming `standardMovieFormat` references unknown format "
                    + "'bogus'"
            );
    }

    [Test]
    public async Task Sonarr_v5_profile_sizes_render_in_preview_and_diagnostics()
    {
        AddInstanceConfig(InstanceName);
        var identity = new UserDefinedQualityProfileIdentity("Series");
        SyncReturns(
            new SyncRunResult([
                new SyncInstanceResult(
                    InstanceName,
                    SupportedServices.Sonarr,
                    [
                        NewPipelineResult.QualityProfiles(
                            [
                                new QualityProfileQualitySizeOutcome(
                                    identity,
                                    new QualitySizeGuideReferenceMismatchOutcome("guide", "qs-x")
                                ),
                                new QualityProfileQualityDefinitionUnusedOutcome(),
                            ],
                            [
                                new SonarrPlannedQualityProfileResource(
                                    NewProfileUpdate("Series", PlannedAction.Unchanged) with
                                    {
                                        Action = PlannedAction.Update,
                                        Identity = identity,
                                    },
                                    [
                                        Size(
                                            "HDTV-1080p",
                                            new QualitySizeValue.Numeric(1),
                                            new QualitySizeValue.Numeric(5)
                                        ),
                                        Size(
                                            "WEB-1080p",
                                            new QualitySizeValue.Numeric(1),
                                            new QualitySizeValue.Numeric(1)
                                        ),
                                    ],
                                    QualitySizeSource.Instance
                                ),
                            ],
                            failed: 1
                        ),
                    ]
                ),
            ])
        );

        await RunSync(new CreateSyncJobRequest { Preview = true });

        ConsoleOutput
            .Should()
            .MatchRegex(
                @"Quality Sizes  from instance quality_definition\s+└── HDTV-1080p Min\s+1 → 5"
            )
            .And.NotContain("WEB-1080p")
            .And.Contain(
                "[real-instance] Quality profile 'Series': The guide profile references a quality "
                    + "definition that does not exist: guide (qs-x)"
            )
            .And.Contain("`quality_definition` only applies to profiles listed under");
    }

    // Every caller syncs a Radarr instance, so profiles carry Radarr's language.
    private static RadarrPlannedQualityProfileResource NewProfileUpdate(
        string name,
        PlannedAction action = PlannedAction.Update
    )
    {
        var changed = action == PlannedAction.Update;
        return new RadarrPlannedQualityProfileResource(
            new PlannedQualityProfileResource
            {
                Action = action,
                Identity = new UserDefinedQualityProfileIdentity(name),
                Name = PlannedValue.Compared(name, name),
                UpgradeAllowed = Set(PlannedValue.Compared<bool?>(true, true)),
                UpgradeUntilQuality = Set(
                    PlannedValue.Compared<string?>("Remux-2160p", "Remux-2160p")
                ),
                UpgradeUntilScore = Set(PlannedValue.Compared<int?>(100, 100)),
                MinimumFormatScore = Set(PlannedValue.Compared<int?>(changed ? 0 : 10, 10)),
                MinimumUpgradeFormatScore = Set(PlannedValue.Compared<int?>(1, 1)),
                Qualities = Set(
                    PlannedValue.Compared<IReadOnlyList<QualityProfileQualityLayoutItem>>(
                        [new QualityProfileQuality { Name = "Remux-2160p", Allowed = true }],
                        [new QualityProfileQuality { Name = "Remux-2160p", Allowed = !changed }],
                        changed
                    )
                ),
                CustomFormatScores =
                [
                    new(
                        "x265 (HD)",
                        "cf-x265",
                        PlannedValue.Compared(changed ? 0 : -10000, -10000),
                        QualityProfileScoreReason.Set
                    ),
                    new(
                        "Kept Score",
                        null,
                        PlannedValue.Compared(5, 5),
                        QualityProfileScoreReason.Unmanaged
                    ),
                ],
            },
            Set(PlannedValue.Compared<string?>(changed ? "English" : "French", "French"))
        );
    }

    private static QualityProfileField<T> Set<T>(PlannedValue<T> value) =>
        QualityProfileField.Of(managed: true, value);

    private static RadarrPlannedQualityProfileResource NewProfile(string name) =>
        new(
            new PlannedQualityProfileResource
            {
                Action = PlannedAction.Create,
                Identity = new UserDefinedQualityProfileIdentity(name),
                Name = PlannedValue.Created(name),
                UpgradeAllowed = Set(PlannedValue.Created<bool?>(true)),
                UpgradeUntilQuality = Set(PlannedValue.Created<string?>("Bluray-1080p")),
                UpgradeUntilScore = Set(PlannedValue.Created<int?>(10000)),
                MinimumFormatScore = Set(PlannedValue.Created<int?>(0)),
                MinimumUpgradeFormatScore = Set(PlannedValue.Created<int?>(1)),
                Qualities = Set(
                    PlannedValue.Created<IReadOnlyList<QualityProfileQualityLayoutItem>>([
                        new QualityProfileQuality { Name = "Bluray-1080p", Allowed = true },
                    ])
                ),
                CustomFormatScores =
                [
                    new("x264", "cf-x264", PlannedValue.Created(50), QualityProfileScoreReason.Set),
                    new(
                        "Schema Default",
                        null,
                        PlannedValue.Created(0),
                        QualityProfileScoreReason.Unmanaged
                    ),
                ],
            },
            QualityProfileField.Of(managed: false, PlannedValue.Created<string?>(null))
        );

    private static PlannedCustomFormatResource Create(string trashId, string name) =>
        Cf(PlannedAction.Create, trashId, name);

    private static PlannedCustomFormatResource Cf(
        PlannedAction action,
        string trashId,
        string name,
        CustomFormatSourceInfo? source = null
    ) =>
        new()
        {
            Action = action,
            Identity = new CustomFormatIdentity(trashId, name),
            SelectionProvenance = source
                ?? new CustomFormatSourceInfo(
                    CfSource.FlatConfig,
                    null,
                    CfInclusionReason.None,
                    []
                ),
            Name =
                action == PlannedAction.Create
                    ? PlannedValue.Created(name)
                    : PlannedValue.Compared(name, name, action == PlannedAction.Update),
            IncludeWhenRenaming = PlannedValue.Compared(false, false),
            Specifications = [],
        };

    private static PlannedQualitySizeResource Size(
        string quality,
        QualitySizeValue currentMinimum,
        QualitySizeValue desiredMinimum,
        QualitySizeValue? currentMaximum = null,
        QualitySizeValue? desiredMaximum = null
    )
    {
        QualitySizeValue unlimited = new QualitySizeValue.Unlimited();
        return PlannedQualitySizeResource.Compared(
            quality,
            (currentMinimum, desiredMinimum),
            (unlimited, unlimited),
            (currentMaximum ?? unlimited, desiredMaximum ?? unlimited)
        );
    }

    private async Task<ExitStatus> RunSync(
        CreateSyncJobRequest? request = null,
        IDiagnosticsApi? diagnostics = null
    )
    {
        return await ResolveCli<SyncCommandHandler>()
            .RunAsync(
                Api,
                diagnostics ?? Connection.Diagnostics,
                Connection.Instances,
                request ?? new CreateSyncJobRequest(),
                Ct
            );
    }

    // An instance without an API key never passes validation, so the server leaves it out
    private void AddConfigWithLeftOutInstance(bool enabled = true)
    {
        Fs.AddFile(
            Paths.ConfigDirectory.File("recyclarr.yml"),
            new MockFileData(
                $"""
                radarr:
                  {InstanceName}:
                    base_url: http://localhost:7878
                    api_key: asdf
                  broken:
                    base_url: http://localhost:7879
                    enabled: {(enabled ? "true" : "false")}
                sonarr:
                  series:
                    base_url: http://localhost:8989
                    api_key: asdf
                """
            )
        );
    }

    private async Task<string> TerminalStatusOfTheOnlyJob()
    {
        var jobs = await ListJobs();
        return jobs.Should().ContainSingle().Subject.Status;
    }

    private async Task<IReadOnlyList<SyncJobSummaryResponse>> ListJobs()
    {
        using var response = await Api.JobsGet(status: null, trigger: null, Ct);

        response.IsSuccessful.Should().BeTrue();

        // non-null: a successful response always carries the job list
        return response.Content!.Jobs;
    }
}

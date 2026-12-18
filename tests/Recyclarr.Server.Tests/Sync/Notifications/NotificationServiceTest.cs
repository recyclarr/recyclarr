using Recyclarr.Pipelines.CustomFormat;
using Recyclarr.Pipelines.QualityProfile;
using Recyclarr.Server.Api;
using Recyclarr.Server.Diagnostics;
using Recyclarr.Server.Sync.Notifications;
using Recyclarr.Server.Sync.Notifications.Apprise;
using Recyclarr.Server.Sync.Notifications.Apprise.Dto;
using Recyclarr.Settings.Models;
using Recyclarr.Sync;
using Recyclarr.Sync.Results;
using Recyclarr.TestLibrary;
using Recyclarr.TrashGuide;

namespace Recyclarr.Server.Tests.Sync.Notifications;

internal sealed class NotificationServiceTest
{
    private IAppriseNotificationApiService _api = null!;
    private AppriseNotification? _capturedNotification;
    private readonly ServerDiagnostics _serverDiagnostics = new();

    private NotificationService CreateSut(VerbosityOptions verbosity)
    {
        _api = Substitute.For<IAppriseNotificationApiService>();

        _api.Notify(default!).ReturnsForAnyArgs(Task.CompletedTask);
        _api.When(x => x.Notify(Arg.Any<Func<AppriseNotification, AppriseNotification>>()))
            .Do(x =>
            {
                var builder = x.Arg<Func<AppriseNotification, AppriseNotification>>();
                builder.Should().NotBeNull();
                _capturedNotification = builder(new AppriseNotification());
            });

        return new NotificationService(new TestableLogger(), _api, _serverDiagnostics, verbosity);
    }

    [Test]
    public async Task Successful_result_without_reportable_content_suppresses_notification()
    {
        var sut = CreateSut(VerbosityOptions.From(NotificationVerbosity.Normal));

        await sut.SendNotification(new SyncRunResult([]));

        await _api.DidNotReceiveWithAnyArgs().Notify(default!);
    }

    [Test]
    public async Task Server_diagnostics_repeat_in_every_notification_while_they_last()
    {
        var sut = CreateSut(VerbosityOptions.From(NotificationVerbosity.Minimal));
        _serverDiagnostics.Replace(
            "test",
            [
                DiagnosticCodes.EnvironmentVariableRemoved.Create(
                    "CRON_SCHEDULE",
                    "CRON_SCHEDULE is no longer used",
                    new EnvironmentVariableDiagnosticData("CRON_SCHEDULE")
                ),
            ]
        );

        var bodies = new List<string?>();
        for (var i = 0; i < 2; i++)
        {
            await sut.SendNotification(new SyncRunResult([]));
            bodies.Add(_capturedNotification?.Body);
        }

        bodies
            .Should()
            .HaveCount(2)
            .And.AllSatisfy(x =>
                x.Should().Contain("### Server").And.Contain("- CRON_SCHEDULE is no longer used")
            );
    }

    [Test]
    public async Task Server_diagnostic_shows_the_full_address_of_each_documentation_link()
    {
        var sut = CreateSut(VerbosityOptions.From(NotificationVerbosity.Minimal));
        _serverDiagnostics.Replace(
            "test",
            [
                DiagnosticCodes.EnvironmentVariableRemoved.Create(
                    "CRON_SCHEDULE",
                    "CRON_SCHEDULE is no longer used.",
                    new EnvironmentVariableDiagnosticData("CRON_SCHEDULE"),
                    [
                        new DocumentationLinkResponse
                        {
                            Title = "v9.0 upgrade guide",
                            Url = new Uri("https://recyclarr.dev/guide/upgrade-guide/v9.0/#x"),
                        },
                    ]
                ),
            ]
        );

        await sut.SendNotification(new SyncRunResult([]));

        _capturedNotification.Should().NotBeNull();
        _capturedNotification
            .Body.Should()
            .Contain(
                "- CRON_SCHEDULE is no longer used. See v9.0 upgrade guide: "
                    + "https://recyclarr.dev/guide/upgrade-guide/v9.0/#x"
            );
    }

    [Test]
    public async Task Detailed_verbosity_sends_even_when_result_has_no_reportable_content()
    {
        var sut = CreateSut(VerbosityOptions.From(NotificationVerbosity.Detailed));

        await sut.SendNotification(new SyncRunResult([]));

        await _api.ReceivedWithAnyArgs(1).Notify(default!);
        _capturedNotification.Should().NotBeNull();
        _capturedNotification.Title.Should().Be("Recyclarr Sync Completed");
        _capturedNotification.Type.Should().Be(AppriseMessageType.Success);
    }

    [Test]
    public async Task Result_status_and_semantic_context_determine_failure_notification()
    {
        var sut = CreateSut(VerbosityOptions.From(NotificationVerbosity.Minimal));
        var result = new SyncRunResult(
            [
                new SyncInstanceResult(
                    "movies",
                    SupportedServices.Radarr,
                    [
                        new CustomFormatPipelineResult(
                            completedResources: 0,
                            incompleteResources: 1,
                            [new EmptyCustomFormatGroupOutcome("Empty", "missing-group")],
                            [],
                            []
                        ),
                    ],
                    planningOutcomes:
                    [
                        new CustomFormatReferenceMismatchPlanningOutcome("missing-cf"),
                        new CustomFormatGroupSelectReferenceMismatchPlanningOutcome(
                            "group-id",
                            "selected-cf"
                        ),
                        new CustomFormatGroupRequiredItemSelectedPlanningOutcome(
                            "group-id",
                            "required-cf"
                        ),
                    ]
                ),
                new SyncInstanceResult(
                    "offline",
                    SupportedServices.Sonarr,
                    [],
                    new ServiceUnavailableFailure(),
                    fault: new SyncFault("instance-fault")
                ),
            ],
            new SyncFault("fault-reference")
        );

        await sut.SendNotification(result);

        await _api.ReceivedWithAnyArgs(1).Notify(default!);
        _capturedNotification.Should().NotBeNull();
        _capturedNotification.Title.Should().Be("Recyclarr Sync Failed");
        _capturedNotification.Type.Should().Be(AppriseMessageType.Failure);
        _capturedNotification
            .Body.Should()
            .ContainAll(
                "fault-reference",
                "instance-fault",
                "movies",
                "group-id",
                "selected-cf",
                "missing-cf",
                "missing-group",
                "offline",
                "service is unavailable"
            );

        // Selecting a required format is info, which minimal verbosity leaves out
        _capturedNotification.Body.Should().NotContain("required-cf");
    }

    [Test]
    public async Task Normal_verbosity_reports_changed_resource_counts_without_item_details()
    {
        var sut = CreateSut(VerbosityOptions.From(NotificationVerbosity.Normal));
        var result = CreateCustomFormatResult();

        await sut.SendNotification(result);

        await _api.ReceivedWithAnyArgs(1).Notify(default!);
        _capturedNotification.Should().NotBeNull();
        _capturedNotification.Body.Should().Contain("Custom Formats Changed: 3");
        _capturedNotification.Body.Should().NotContain("- Created:");
        _capturedNotification.Body.Should().NotContain("- Updated:");
        _capturedNotification.Body.Should().NotContain("- Deleted:");
    }

    [Test]
    public async Task Blocked_pipeline_identifies_its_dependency()
    {
        var sut = CreateSut(VerbosityOptions.From(NotificationVerbosity.Minimal));
        var blocked = new QualityProfilePipelineResult(0, 0, [], []).WithStatus(
            SyncResultStatus.Blocked,
            PipelineType.CustomFormat
        );
        var result = new SyncRunResult([
            new SyncInstanceResult("movies", SupportedServices.Radarr, [blocked]),
        ]);

        await sut.SendNotification(result);

        _capturedNotification.Should().NotBeNull();
        _capturedNotification.Body.Should().Contain("Quality Profiles blocked by Custom Formats");
    }

    [Test]
    public async Task Verbose_verbosity_includes_bounded_resource_details()
    {
        var sut = CreateSut(VerbosityOptions.From(NotificationVerbosity.Verbose));
        var result = CreateCustomFormatResult([
            .. Enumerable
                .Range(1, 25)
                .Select(i => CustomFormat(PlannedAction.Update, $"id-{i}", $"CF{i:D2}")),
        ]);

        await sut.SendNotification(result);

        await _api.ReceivedWithAnyArgs(1).Notify(default!);
        _capturedNotification.Should().NotBeNull();
        _capturedNotification.Body.Should().Contain("- Updated: CF01, CF02, CF03");
        _capturedNotification.Body.Should().Contain("(and 5 more)");
        _capturedNotification.Body.Should().NotContain("CF21");
    }

    private static SyncRunResult CreateCustomFormatResult(
        IReadOnlyList<PlannedCustomFormatResource>? resources = null
    )
    {
        IReadOnlyList<CustomFormatIdentity> deletes = [];
        if (resources is null)
        {
            resources =
            [
                CustomFormat(PlannedAction.Create, "created", "NewCF"),
                CustomFormat(PlannedAction.Update, "updated", "UpdatedCF"),
                CustomFormat(PlannedAction.Unchanged, "unchanged", "UnchangedCF"),
            ];
            deletes = [new CustomFormatIdentity("deleted", "DeletedCF")];
        }

        return new SyncRunResult([
            new SyncInstanceResult(
                "movies",
                SupportedServices.Radarr,
                [new CustomFormatPipelineResult(resources.Count, 0, [], resources, deletes)]
            ),
        ]);
    }

    private static PlannedCustomFormatResource CustomFormat(
        PlannedAction action,
        string trashId,
        string name
    ) =>
        new()
        {
            Action = action,
            Identity = new CustomFormatIdentity(trashId, name),
            SelectionProvenance = new CustomFormatSourceInfo(
                CfSource.CfGroupExplicit,
                "Group",
                CfInclusionReason.Selected,
                []
            ),
            Name = PlannedValue.Compared(name, name, action != PlannedAction.Unchanged),
            IncludeWhenRenaming = PlannedValue.Compared(false, false),
            Specifications = [],
        };
}

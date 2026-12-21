using System.IO.Abstractions;
using System.Net;
using System.Text.Json;
using System.Text.Json.Serialization;
using FastEndpoints;
using Microsoft.Extensions.DependencyInjection;
using Recyclarr.Pipelines.CustomFormat;
using Recyclarr.Pipelines.MediaManagement;
using Recyclarr.Server.Features.Diagnostics.List;
using Recyclarr.Server.Features.Instances.List;
using Recyclarr.Server.Features.Sync.CreateJob;
using Recyclarr.Server.Sync;
using Recyclarr.Server.TestLibrary;
using Recyclarr.Server.Tests.Reusable;
using Recyclarr.Sync.Results;
using Recyclarr.TrashGuide;
using Refit;
using CreateJobEndpoint = Recyclarr.Server.Features.Sync.CreateJob.Endpoint;
using GeneratedCompletion = Recyclarr.Client.V1.SyncCompletionStatus;
using GeneratedJobSummary = Recyclarr.Client.V1.SyncJobSummaryResponse;
using GeneratedOutcomeCounts = Recyclarr.Client.V1.OutcomeCountsResponse;
using GeneratedProgressStatus = Recyclarr.Client.V1.InstanceProgressStatusResponse;
using GeneratedRadarrResults = Recyclarr.Client.V1.SyncInstanceResultsResponseRadarr;
using ISyncApi = Recyclarr.Client.V1.ISyncApi;

namespace Recyclarr.Server.Tests.Http;

// Exercises sync jobs through the real ASP.NET Core pipeline (routing, api/v version prefix,
// FastEndpoints middleware, Problem Details, wire JSON) rather than calling HandleAsync()
// directly.
internal sealed class SyncJobsHttpTest : ServerHttpFixture
{
    private static readonly JsonSerializerOptions ApiJson = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase) },
    };

    [Test]
    public async Task Created_job_is_retrievable_from_its_location_header()
    {
        Fs.AddFile(
            Paths.ConfigDirectory.File("recyclarr.yml"),
            new MockFileData(
                """
                radarr:
                  real-instance:
                    base_url: http://localhost:7878
                    api_key: asdf
                """
            )
        );

        using var client = CreateClient();

        var (createResponse, created) = await client.POSTAsync<
            CreateJobEndpoint,
            CreateSyncJobRequest,
            CreateSyncJobResponse
        >(new CreateSyncJobRequest { Instances = ["real-instance"] });

        createResponse.StatusCode.Should().Be(HttpStatusCode.Accepted);
        var location = createResponse.Headers.Location;
        location.Should().NotBeNull();
        location.OriginalString.Should().Be($"/api/v1/sync/jobs/{created.Id}");

        var getResponse = await RestService.For<ISyncApi>(client).JobsGet(created.Id);
        var job = getResponse.Content;

        getResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        job.Should().NotBeNull();
        job.Id.Should().Be(created.Id);
        job.Instances.Should().Equal("real-instance");
        job.Preview.Should().BeFalse();
    }

    [Test]
    public async Task Generated_client_reads_cumulative_instance_only_progress()
    {
        var store = Services.GetRequiredService<ISyncJobStore>();
        var job = store.CreateManualJob(["completed", "running", "pending", "partial", "failed"]);
        var completed = new SyncInstanceResult("completed", SupportedServices.Radarr, []);
        var partial = new SyncInstanceResult(
            "partial",
            SupportedServices.Radarr,
            [new MediaManagementPipelineResult(SyncResultStatus.Succeeded, settings: null)],
            fault: new SyncFault("partial-fault")
        );
        var failed = new SyncInstanceResult(
            "failed",
            SupportedServices.Radarr,
            [],
            fault: new SyncFault("failed-fault")
        );
        store.Update(job.Id, current =>
        {
            current.Status = SyncJobStatus.Running;
            current.Progress = current.Progress.Start("completed").Complete((completed));
            current.Progress = current.Progress.Start("running");
            current.Progress = current.Progress.Start("partial").Complete((partial));
            current.Progress = current.Progress.Start("failed").Complete((failed));
        });

        using var client = CreateClient();
        var response = await RestService.For<ISyncApi>(client).JobsGet(job.Id.Value);

        response.Content.Should().NotBeNull();
        response
            .Content.Progress.Select(instance => (instance.Name, instance.Status))
            .Should()
            .Equal(
                ("completed", GeneratedProgressStatus.Succeeded),
                ("running", GeneratedProgressStatus.Running),
                ("pending", GeneratedProgressStatus.Pending),
                ("partial", GeneratedProgressStatus.Partial),
                ("failed", GeneratedProgressStatus.Failed)
            );

        var raw = await client.GetStringAsync(
            new Uri($"/api/v1/sync/jobs/{job.Id.Value}", UriKind.Relative)
        );
        using var document = JsonDocument.Parse(raw);
        document
            .RootElement.GetProperty("progress")[0]
            .EnumerateObject()
            .Select(property => property.Name)
            .Should()
            .Equal("name", "status");
    }

    [Test]
    public async Task Skipped_occurrence_reports_its_schedule_and_the_blocking_job()
    {
        var store = Services.GetRequiredService<ISyncJobStore>();
        var settings = new ServerSyncSettings(null, [], Preview: false);
        var active = store.CreateManualJob([], settings);
        var occurrence = new DateTimeOffset(2026, 10, 5, 0, 0, 0, TimeSpan.Zero);
        var skipped = store.CreateScheduled(settings, [], occurrence);

        using var client = CreateClient();
        var response = await RestService.For<ISyncApi>(client).JobsGet(skipped.Id.Value);

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        response.Content?.Status.Should().Be(nameof(SyncJobStatus.Skipped));
        response.Content?.Trigger.Should().Be(nameof(SyncJobTrigger.Scheduled));
        response.Content?.ScheduledFor.Should().Be(occurrence);
        response.Content?.SkippedBecause?.JobId.Should().Be(active.Id.Value);
    }

    [Test]
    [Arguments("status=5")]
    [Arguments("trigger=5")]
    [Arguments("trigger=bogus")]
    public async Task Job_list_filters_accept_only_names(string query)
    {
        using var client = CreateClient();

        var response = await client.GetAsync(
            new Uri($"/api/v1/sync/jobs?{query}", UriKind.Relative)
        );

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [Test]
    public async Task Job_list_reports_the_result_each_job_reached()
    {
        var store = Services.GetRequiredService<ISyncJobStore>();
        var pending = store.CreateManualJob(["waiting"]);
        var skipped = store.CreateScheduled(
            new ServerSyncSettings(null, [], Preview: false),
            ["waiting"],
            new DateTimeOffset(2026, 10, 5, 0, 0, 0, TimeSpan.Zero)
        );
        var running = RunJob(store, ["running"], completed: []);
        var succeeded = RunJob(store, ["a"], [Completed("a")], SyncJobStatus.Succeeded);
        var partial = RunJob(store, ["b"], [PartlyCompleted("b")], SyncJobStatus.Partial);
        var failed = RunJob(store, ["c"], [FailedToComplete("c")], SyncJobStatus.Failed);
        var stoppedAfterWork = RunJob(
            store,
            ["d", "e"],
            [Completed("d")],
            SyncJobStatus.Interrupted
        );
        var stoppedBeforeWork = RunJob(store, ["f"], completed: [], SyncJobStatus.Interrupted);

        var jobs = await ListJobs();

        jobs.Select(job => (job.Id, job.Result))
            .Should()
            .BeEquivalentTo([
                (pending.Id.Value, (GeneratedCompletion?)null),
                (skipped.Id.Value, null),
                (running.Id.Value, null),
                (succeeded.Id.Value, GeneratedCompletion.Succeeded),
                (partial.Id.Value, GeneratedCompletion.Partial),
                (failed.Id.Value, GeneratedCompletion.Failed),
                (stoppedAfterWork.Id.Value, GeneratedCompletion.Partial),
                (stoppedBeforeWork.Id.Value, GeneratedCompletion.Failed),
            ]);
    }

    [Test]
    public async Task Job_list_reports_each_instance_result_as_the_job_results_do()
    {
        var store = Services.GetRequiredService<ISyncJobStore>();
        var job = RunJob(
            store,
            ["finished", "partial", "failed", "stopped", "never-reached"],
            [Completed("finished"), PartlyCompleted("partial"), FailedToComplete("failed")],
            SyncJobStatus.Interrupted
        );
        using var client = CreateClient();

        var listed = (await ListJobs()).Should().ContainSingle().Which;
        var results = (await RestService.For<ISyncApi>(client).Results(job.Id.Value)).Content;

        listed
            .InstanceResults.Select(instance => (instance.Name, instance.Result))
            .Should()
            .Equal(
                ("finished", GeneratedCompletion.Succeeded),
                ("partial", GeneratedCompletion.Partial),
                ("failed", GeneratedCompletion.Failed),
                ("stopped", null),
                ("never-reached", null)
            );
        results.Should().NotBeNull();
        listed.Result.Should().Be(results.Status);
        listed
            .InstanceResults.Where(instance => instance.Result is not null)
            .Select(instance => (instance.Name, instance.Result))
            .Should()
            .Equal(
                results
                    .Instances.Cast<GeneratedRadarrResults>()
                    .Select(instance => (instance.Name, (GeneratedCompletion?)instance.Status))
            );
    }

    [Test]
    public async Task Job_list_reports_no_instance_result_until_the_instance_finishes()
    {
        var store = Services.GetRequiredService<ISyncJobStore>();
        RunJob(store, ["failed", "running", "pending"], [FailedToComplete("failed")]);

        var listed = (await ListJobs()).Should().ContainSingle().Which;

        listed
            .InstanceResults.Select(instance => (instance.Name, instance.Result))
            .Should()
            .Equal(("failed", GeneratedCompletion.Failed), ("running", null), ("pending", null));
    }

    [Test]
    public async Task Job_list_counts_each_outcome_of_each_finished_instance()
    {
        var store = Services.GetRequiredService<ISyncJobStore>();
        var finished = new SyncInstanceResult(
            "finished",
            SupportedServices.Radarr,
            [
                new CustomFormatPipelineResult(
                    completedResources: 2,
                    incompleteResources: 1,
                    [
                        new CustomFormatDuplicateNameOutcome("Dupe", ["dupe-1", "dupe-2"]),
                        new EmptyCustomFormatGroupOutcome("Empty", "empty-group"),
                        new CustomFormatAdoptedOutcome(new CustomFormatIdentity("cf-1", "One"), 1),
                        new CustomFormatAdoptedOutcome(new CustomFormatIdentity("cf-2", "Two"), 2),
                    ],
                    [],
                    []
                ),
            ],
            planningOutcomes:
            [
                new CustomFormatGroupRequiredItemSelectedPlanningOutcome("group", "required-cf"),
            ]
        );
        RunJob(store, ["finished", "running"], [finished]);

        var listed = (await ListJobs()).Should().ContainSingle().Which;

        listed
            .InstanceResults.Select(instance => (instance.Name, instance.OutcomeCounts))
            .Should()
            .BeEquivalentTo([
                (
                    "finished",
                    new GeneratedOutcomeCounts
                    {
                        Error = 1,
                        Warning = 1,
                        Info = 3,
                    }
                ),
                ("running", null),
            ]);
    }

    [Test]
    public async Task Job_list_marks_preview_jobs()
    {
        var store = Services.GetRequiredService<ISyncJobStore>();
        var preview = store.CreateManualJob([], new ServerSyncSettings(null, [], Preview: true));
        var applied = store.CreateManualJob([]);

        var jobs = await ListJobs();

        jobs.Select(job => (job.Id, job.Preview))
            .Should()
            .Equal((preview.Id.Value, true), (applied.Id.Value, false));
    }

    private async Task<IReadOnlyList<GeneratedJobSummary>> ListJobs()
    {
        using var client = CreateClient();
        var response = await RestService.For<ISyncApi>(client).JobsGet(status: null, trigger: null);
        response.Content.Should().NotBeNull();
        return response.Content.Jobs;
    }

    // Runs a job of `names`, finishes the `completed` instances in order, starts the next one, and
    // ends with `final` when given; an interrupted job stops its remaining instances.
    private static SyncJob RunJob(
        ISyncJobStore store,
        IReadOnlyList<string> names,
        IReadOnlyList<SyncInstanceResult> completed,
        SyncJobStatus? final = null
    )
    {
        var job = store.CreateManualJob(names);
        store.Update(job.Id, current => current.Status = SyncJobStatus.Running);
        store.Update(job.Id, current =>
        {
            foreach (var result in completed)
            {
                current.Progress = current.Progress.Start(result.InstanceName).Complete(result);
            }

            if (names.Count > completed.Count)
            {
                current.Progress = current.Progress.Start(names[completed.Count]);
            }

            if (final is not { } status)
            {
                return;
            }

            if (status == SyncJobStatus.Interrupted)
            {
                current.Progress = current.Progress.Stop();
            }

            current.Status = status;
        });
        return job;
    }

    private static SyncInstanceResult Completed(string name) =>
        new(name, SupportedServices.Radarr, []);

    private static SyncInstanceResult PartlyCompleted(string name) =>
        new(
            name,
            SupportedServices.Radarr,
            [new MediaManagementPipelineResult(SyncResultStatus.Succeeded, settings: null)],
            fault: new SyncFault($"{name}-fault")
        );

    private static SyncInstanceResult FailedToComplete(string name) =>
        new(name, SupportedServices.Radarr, [], fault: new SyncFault($"{name}-fault"));

    [Test]
    [Arguments(SyncJobStatus.Pending)]
    [Arguments(SyncJobStatus.Running)]
    public async Task Active_job_answers_ok_with_its_status_and_retry_after(SyncJobStatus status)
    {
        var store = Services.GetRequiredService<ISyncJobStore>();
        var job = store.CreateManualJob(["active"]);
        store.Update(job.Id, current => current.Status = status);

        using var client = CreateClient();
        var response = await RestService.For<ISyncApi>(client).JobsGet(job.Id.Value);

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        response.Headers.Should().NotBeNull();
        response.Headers.RetryAfter.Should().NotBeNull();
        response.Headers.RetryAfter.Delta.Should().Be(TimeSpan.FromSeconds(1));
        response.Content.Should().NotBeNull();
        response.Content.Status.Should().Be(status.ToString());
    }

    [Test]
    public async Task Slow_poll_observes_completed_and_stopped_instance_states()
    {
        var store = Services.GetRequiredService<ISyncJobStore>();
        var job = store.CreateManualJob(["completed", "interrupted", "not-run"]);
        var completed = new SyncInstanceResult("completed", SupportedServices.Sonarr, []);
        store.Update(job.Id, current => current.Status = SyncJobStatus.Running);
        store.Update(job.Id, current =>
        {
            current.Progress = current.Progress.Start("completed").Complete((completed));
            current.Progress = current.Progress.Start("interrupted").Stop();
            current.FaultReference = "run-fault";
            current.Status = SyncJobStatus.Partial;
        });

        using var client = CreateClient();
        var response = await RestService.For<ISyncApi>(client).JobsGet(job.Id.Value);

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        response.Content.Should().NotBeNull();
        response
            .Content.Progress.Select(instance => instance.Status)
            .Should()
            .Equal(
                GeneratedProgressStatus.Succeeded,
                GeneratedProgressStatus.Interrupted,
                GeneratedProgressStatus.NotRun
            );
    }

    [Test]
    public async Task Unknown_job_id_yields_problem_details()
    {
        using var client = CreateClient();

        var response = await client.GetAsync(
            new Uri($"/api/v1/sync/jobs/{Guid.NewGuid()}", UriKind.Relative)
        );

        response.StatusCode.Should().Be(HttpStatusCode.NotFound);
        response.Content.Headers.ContentType?.MediaType.Should().Be("application/problem+json");
    }

    [Test]
    public async Task Unknown_instances_are_rejected_with_unknown_and_available_names()
    {
        var config = Paths.YamlConfigDirectory.File("selection.yml");
        Fs.AddFile(
            config,
            new MockFileData(
                """
                radarr:
                  available-instance:
                    base_url: http://localhost:7878
                    api_key: asdf
                """
            )
        );

        using var client = CreateClient();
        var (response, problem) = await client.POSTAsync<
            CreateJobEndpoint,
            CreateSyncJobRequest,
            CreateSyncJobProblemDetails
        >(new CreateSyncJobRequest { Instances = ["available-instance", "unknown-instance"] });

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        response.Content.Headers.ContentType?.MediaType.Should().Be("application/problem+json");
        problem.UnknownInstances.Should().Equal("unknown-instance");
        problem.AvailableInstances.Should().Equal("available-instance");
        var unknownInstance = problem.Problems.Should().ContainSingle().Which;
        unknownInstance
            .Should()
            .BeEquivalentTo(new { Field = "instances", Code = "unknownInstance" });
        unknownInstance
            .Data.Should()
            .BeOfType<JsonElement>()
            .Which.GetProperty("instance")
            .GetString()
            .Should()
            .Be("unknown-instance");
        Services.GetRequiredService<ISyncJobStore>().GetAll(null, null).Should().BeEmpty();
    }

    [Test]
    public async Task Instance_added_to_yaml_before_the_request_can_be_named()
    {
        var config = Paths.ConfigDirectory.File("recyclarr.yml");
        Fs.AddFile(
            config,
            new MockFileData(
                """
                radarr:
                  startup-instance:
                    base_url: http://localhost:7878
                    api_key: asdf
                """
            )
        );
        using var client = CreateClient();
        Fs.AddFile(
            config,
            new MockFileData(
                """
                radarr:
                  edited-instance:
                    base_url: http://localhost:7878
                    api_key: asdf
                """
            )
        );

        var (response, created) = await client.POSTAsync<
            CreateJobEndpoint,
            CreateSyncJobRequest,
            CreateSyncJobResponse
        >(new CreateSyncJobRequest { Instances = ["edited-instance"] });

        response.StatusCode.Should().Be(HttpStatusCode.Accepted);
        var job = (await RestService.For<ISyncApi>(client).JobsGet(created.Id)).Content;
        job.Should().NotBeNull();
        job.Instances.Should().Equal("edited-instance");
    }

    [Test]
    public async Task Invalid_edit_before_the_request_keeps_the_last_good_settings()
    {
        var config = Paths.ConfigDirectory.File("recyclarr.yml");
        Fs.AddFile(
            config,
            new MockFileData(
                """
                radarr:
                  movies:
                    base_url: http://localhost:7878
                    api_key: asdf
                """
            )
        );
        using var client = CreateClient();
        Fs.AddFile(
            config,
            new MockFileData(
                """
                radarr:
                  movies:
                    base_url: http://localhost:7878
                    api_key: ''
                """
            )
        );

        var response = await client.PostAsJsonAsync(
            new Uri("/api/v1/sync/jobs", UriKind.Relative),
            new CreateSyncJobRequest { Instances = ["movies"] }
        );

        response.StatusCode.Should().Be(HttpStatusCode.Accepted);
        var instances = await client.GetFromJsonAsync<ListInstancesResponse>(
            new Uri("/api/v1/instances", UriKind.Relative),
            ApiJson
        );
        instances!.Instances.Should().ContainSingle().Which.Status.Should().Be("changeRejected");
        var diagnostics = await client.GetFromJsonAsync<ListDiagnosticsResponse>(
            new Uri("/api/v1/diagnostics", UriKind.Relative),
            ApiJson
        );
        diagnostics!
            .Diagnostics.Should()
            .ContainSingle()
            .Which.Id.Should()
            .Be("instanceChangeRejected:movies");
    }

    [Test]
    public async Task Empty_service_selection_returns_bad_request()
    {
        Fs.AddFile(
            Paths.ConfigDirectory.File("recyclarr.yml"),
            new MockFileData(
                """
                radarr:
                  radarr-only:
                    base_url: http://localhost:7878
                    api_key: asdf
                """
            )
        );
        using var client = CreateClient();

        var response = await client.PostAsJsonAsync(
            new Uri("/api/v1/sync/jobs", UriKind.Relative),
            new CreateSyncJobRequest { Service = SupportedServices.Sonarr }
        );

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    private void AddEnabledAndDisabledInstances() =>
        Fs.AddFile(
            Paths.ConfigDirectory.File("recyclarr.yml"),
            new MockFileData(
                """
                radarr:
                  enabled-instance:
                    base_url: http://localhost:7878
                    api_key: asdf
                  disabled-instance:
                    base_url: http://localhost:7879
                    api_key: asdf
                    enabled: false
                """
            )
        );

    [Test]
    public async Task Sync_without_instance_names_skips_disabled_instances()
    {
        AddEnabledAndDisabledInstances();
        using var client = CreateClient();

        var (response, created) = await client.POSTAsync<
            CreateJobEndpoint,
            CreateSyncJobRequest,
            CreateSyncJobResponse
        >(new CreateSyncJobRequest());

        response.StatusCode.Should().Be(HttpStatusCode.Accepted);
        var job = (await RestService.For<ISyncApi>(client).JobsGet(created.Id)).Content;
        job.Should().NotBeNull();
        job.Progress.Select(x => x.Name).Should().Equal("enabled-instance");
    }

    [Test]
    public async Task Sync_that_names_a_disabled_instance_runs_it()
    {
        AddEnabledAndDisabledInstances();
        using var client = CreateClient();

        var (response, created) = await client.POSTAsync<
            CreateJobEndpoint,
            CreateSyncJobRequest,
            CreateSyncJobResponse
        >(new CreateSyncJobRequest { Instances = ["disabled-instance"] });

        response.StatusCode.Should().Be(HttpStatusCode.Accepted);
        var job = (await RestService.For<ISyncApi>(client).JobsGet(created.Id)).Content;
        job.Should().NotBeNull();
        job.Progress.Select(x => x.Name).Should().Equal("disabled-instance");
    }

    [Test]
    public async Task Sync_without_instance_names_is_rejected_when_every_instance_is_disabled()
    {
        Fs.AddFile(
            Paths.ConfigDirectory.File("recyclarr.yml"),
            new MockFileData(
                """
                radarr:
                  disabled-instance:
                    base_url: http://localhost:7878
                    api_key: asdf
                    enabled: false
                """
            )
        );
        using var client = CreateClient();

        var (response, problem) = await client.POSTAsync<
            CreateJobEndpoint,
            CreateSyncJobRequest,
            CreateSyncJobProblemDetails
        >(new CreateSyncJobRequest());

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        problem
            .Problems.Should()
            .ContainSingle()
            .Which.Should()
            .BeEquivalentTo(
                new
                {
                    Code = "noInstancesSelected",
                    Detail = "The sync request did not match any enabled instance.",
                }
            );
        Services.GetRequiredService<ISyncJobStore>().GetAll(null, null).Should().BeEmpty();
    }

    [Test]
    public async Task Server_without_instances_rejects_sync_with_conflict()
    {
        using var client = CreateClient();

        var response = await client.PostAsJsonAsync(
            new Uri("/api/v1/sync/jobs", UriKind.Relative),
            new CreateSyncJobRequest()
        );

        response.StatusCode.Should().Be(HttpStatusCode.Conflict);
        response.Content.Headers.ContentType?.MediaType.Should().Be("application/problem+json");
    }

    [Test]
    public async Task Deprecation_warning_does_not_reject_job()
    {
        Fs.AddFile(
            Paths.ConfigDirectory.File("recyclarr.yml"),
            new MockFileData(
                """
                radarr:
                  deprecated-setting:
                    base_url: http://localhost:7878
                    api_key: asdf
                    replace_existing_custom_formats: true
                """
            )
        );
        using var client = CreateClient();

        var response = await client.PostAsJsonAsync(
            new Uri("/api/v1/sync/jobs", UriKind.Relative),
            new CreateSyncJobRequest()
        );

        response.StatusCode.Should().Be(HttpStatusCode.Accepted);
    }
}

using System.Diagnostics;
using FastEndpoints;
using Recyclarr.Server.Api;
using Recyclarr.Server.Resources;
using Recyclarr.Server.Sync;
using Recyclarr.TrashGuide;

namespace Recyclarr.Server.Features.Sync.CreateJob;

internal sealed class Endpoint(
    ResourceCoordinator resources,
    ISyncJobStore store,
    // Lazy: endpoints are constructed while routes are mapped, including during build-time OpenAPI
    // generation, where Quartz (the launcher's queue) is not registered.
    Lazy<SyncJobLauncher> launcher
) : Endpoint<CreateSyncJobRequest, CreateSyncJobResponse>
{
    public override void Configure()
    {
        Post("/sync/jobs");

        Description(b =>
            b.ClearDefaultProduces()
                .Produces<CreateSyncJobResponse>(202)
                .Produces<CreateSyncJobProblemDetails>(400, "application/problem+json")
                .ProducesProblems(409, 503)
                .WithTags("Sync")
        );
        Summary(s =>
        {
            s.Summary = "Start a sync job";
            s.Description =
                "Creates a sync job for the selected instances and queues it. Jobs run one at "
                + "a time, oldest first, so a new job stays `Pending` while another job runs. "
                + "Instances are selected from the server's configuration after it loads every "
                + "configuration file edit saved before the request. "
                + "Poll the URL in the `Location` header to follow the job. When no instances "
                + "are named, the job skips disabled instances and instances that are left out "
                + "of syncs because their configuration is invalid. Named disabled instances run.";
            s.ExampleRequest = new CreateSyncJobRequest
            {
                Service = SupportedServices.Radarr,
                Instances = ["radarr-4k"],
                Preview = true,
            };
            s.Responses[202] = "The job was created and queued.";
            s.Responses[400] =
                "The request is not valid, names instances that are not configured or are left "
                + "out of syncs, or selects no configured instance (no enabled instance when no "
                + "instances are named).";
            s.Responses[409] = "No instances are configured on the server.";
        });
    }

    public override async Task HandleAsync(CreateSyncJobRequest req, CancellationToken ct)
    {
        var configuration = await resources.LatestConfigurationAsync(ct);
        if (configuration.States.Count == 0)
        {
            AddError(
                ProblemCodes.NoInstancesConfigured.Failure(
                    "No instances are configured on the server."
                )
            );
            await Send.ErrorsAsync(409, ct);
            return;
        }

        var settings = new ServerSyncSettings(req.Service, req.Instances ?? [], req.Preview);
        var unknown = configuration.FindUnknown(settings.Instances);
        if (unknown.Count > 0)
        {
            await SendUnknownInstancesAsync(unknown, configuration.InstanceNames);
            return;
        }

        var leftOut = configuration.FindLeftOut(settings.Instances);
        if (leftOut.Count > 0)
        {
            await SendProblemAsync(
                new CreateSyncJobProblemDetails
                {
                    Title = "The sync request names instances that are left out of syncs",
                    InvalidInstances =
                    [
                        .. leftOut.Select(x => new InvalidInstanceResponse(
                            x.Name,
                            [.. x.Errors.Select(e => e.ToProblem())]
                        )),
                    ],
                    Problems =
                    [
                        .. leftOut.Select(x =>
                            ProblemCodes.InstanceLeftOut.Create(
                                $"Instance {x.Name} is left out of syncs until its errors are "
                                    + "fixed.",
                                new InstanceProblemData(x.Name),
                                field: "instances"
                            )
                        ),
                    ],
                }
            );
            return;
        }

        var selected = configuration.Select(settings.Service, settings.Instances);
        if (selected.Count == 0)
        {
            AddError(
                ProblemCodes.NoInstancesSelected.Failure(
                    settings.Instances.Count == 0
                        ? "The sync request did not match any enabled instance."
                        : "The sync request did not match any configured instance."
                )
            );
            await Send.ErrorsAsync(400, ct);
            return;
        }

        var job = store.Create(
            settings,
            [.. selected.Select(x => x.InstanceName)],
            Activity.Current?.Id
        );
        await launcher.Value.LaunchAsync(job.Id);

        Response = new CreateSyncJobResponse
        {
            Id = job.Id.Value,
            Status = job.Status.ToString(),
            CreatedAt = job.CreatedAt,
        };
        HttpContext.Response.Headers.Location = $"/api/v1/sync/jobs/{job.Id.Value}";
        await Send.ResponseAsync(Response, 202, ct);
    }

    private Task SendUnknownInstancesAsync(
        IReadOnlyList<string> unknown,
        IReadOnlyList<string> available
    ) =>
        SendProblemAsync(
            new CreateSyncJobProblemDetails
            {
                Title = "The sync request names instances that are not configured",
                UnknownInstances = unknown,
                AvailableInstances = available,
                Problems =
                [
                    .. unknown.Select(name =>
                        ProblemCodes.UnknownInstance.Create(
                            $"No instance named {name} is configured.",
                            new InstanceProblemData(name),
                            field: "instances"
                        )
                    ),
                ],
            }
        );

    private async Task SendProblemAsync(CreateSyncJobProblemDetails details)
    {
        var problem = ErrorResponses.Apply(details, HttpContext, 400);
        await Send.ResultAsync(
            TypedResults.Json(problem, statusCode: 400, contentType: "application/problem+json")
        );
    }
}

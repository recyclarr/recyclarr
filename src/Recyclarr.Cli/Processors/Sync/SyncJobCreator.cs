using System.Net;
using Recyclarr.Cli.Console;
using Recyclarr.Client.V1;
using Refit;
using Spectre.Console;

namespace Recyclarr.Cli.Processors.Sync;

/// <summary>
/// Asks the server to start a sync job and explains a refusal (unknown instances, instances left
/// out of syncs, nothing selected) on the console and in the log.
/// </summary>
internal class SyncJobCreator(ILogger log, IAnsiConsole console)
{
    /// <summary>
    /// Returns the id of the accepted job, or null when the server refused the request.
    /// </summary>
    public async Task<Guid?> CreateAsync(
        ISyncApi api,
        CreateSyncJobRequest request,
        CancellationToken ct
    )
    {
        using var response = await api.JobsPost(request, ct);
        if (response.IsSuccessful)
        {
            // non-null: a 202 always carries the created job
            return response.Content!.Id;
        }

        // No HTTP response at all (a transport failure) or a rejected API key: not a refusal of
        // this request, so the exception handler reports it like any other command.
        if (
            response.Error
            is ApiRequestException
                or ApiException { StatusCode: HttpStatusCode.Unauthorized }
        )
        {
            throw response.Error;
        }

        await RenderRefusalAsync(response);
        return null;
    }

    private async Task RenderRefusalAsync(IApiResponse<CreateSyncJobResponse> response)
    {
        var problem = response.HasResponseError(out var error)
            ? await error.GetContentAsAsync<CreateSyncJobProblemDetails>()
            : null;

        var message = problem?.Title ?? response.Error?.Message ?? "Unknown error";
        console.MarkupLineInterpolated($"[red]Error:[/] {message}");
        log.Error("Sync request rejected: {Message}", message);

        // Each unknown instance is one of the problems, so only the available names remain.
        foreach (var detail in problem?.Problems.Select(x => x.Detail) ?? [])
        {
            console.MarkupLineInterpolated($"  {detail}");
            log.Error("{Detail}", detail);
        }

        if (problem?.UnknownInstances is { Count: > 0 })
        {
            var available = problem.AvailableInstances ?? [];
            console.MarkupLineInterpolated(
                $"  Available instances: {string.Join(", ", available)}"
            );
            log.Error("Available instances: {Available}", available);
        }

        foreach (var invalid in problem?.InvalidInstances ?? [])
        {
            console.MarkupLineInterpolated($"  Instance {invalid.Name} has errors:");
            foreach (var instanceError in invalid.Errors)
            {
                console.MarkupLine(
                    $"    {instanceError.Links.AppendMarkupTo(instanceError.Detail)}"
                );
            }

            var details = invalid.Errors.Select(x => x.Links.AppendTo(x.Detail)).ToList();
            log.Error("Instance {Instance} has errors: {Errors}", invalid.Name, details);
        }
    }
}

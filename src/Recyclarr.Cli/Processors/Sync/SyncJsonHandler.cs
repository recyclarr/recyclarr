using System.Text.Json;
using Recyclarr.Cli.Console;
using Recyclarr.Cli.Server;
using Recyclarr.Client.V1;
using Recyclarr.Platform;

namespace Recyclarr.Cli.Processors.Sync;

/// <summary>
/// Runs <c>sync --format json</c>: prints the server's results document for the job, unchanged,
/// as the only output on stdout, so scripts can pipe it to tools such as jq. The document is the
/// one <c>GET /api/v1/sync/jobs/{id}/results</c> returns, so its schema is versioned with the API.
/// Progress, tables, server diagnostics, and left-out instances are not shown; a refusal or error
/// reaches the user through the console, which machine output sends to stderr.
/// </summary>
internal class SyncJsonHandler(SyncJobCreator jobCreator, StandardStreams streams)
{
    public async Task<ExitStatus> RunAsync(
        ISyncApi api,
        ISyncResultsDocumentApi resultsApi,
        CreateSyncJobRequest request,
        CancellationToken ct
    )
    {
        var jobId = await jobCreator.CreateAsync(api, request, ct);
        if (jobId is null)
        {
            return ExitStatus.Failed;
        }

        await SyncJobPoller.PollAsync(api, jobId.Value, _ => { }, ct);

        using var response = await resultsApi.Results(jobId.Value, ct);
        var document = response.ContentOrThrow();

        // Parsed before writing, so a document that breaks the contract fails the command without
        // leaving partial output for a script to consume.
        // non-null: the results endpoint never returns a JSON null
        var results = JsonSerializer.Deserialize<SyncJobResultsResponse>(
            document,
            ServerConnection.JsonOptions
        )!;

        await streams.Out.WriteLineAsync(document.AsMemory(), ct);
        return SyncExitStatus.Of(results);
    }
}

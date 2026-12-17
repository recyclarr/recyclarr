using Refit;

namespace Recyclarr.Cli.Server;

/// <summary>
/// Reads sync job results as the unparsed JSON body, for output that must match the API document
/// exactly (<c>sync --format json</c>). The generated client can return only the deserialized
/// model, which drops fields this CLI version does not know and changes formatting.
/// </summary>
internal interface ISyncResultsDocumentApi
{
    [Get("/api/v1/sync/jobs/{id}/results")]
    Task<IApiResponse<string>> Results(Guid id, CancellationToken ct);
}

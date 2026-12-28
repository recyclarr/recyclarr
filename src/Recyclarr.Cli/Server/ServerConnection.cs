using System.Text.Json;
using System.Text.Json.Serialization;
using Recyclarr.Client.V1;
using Refit;

namespace Recyclarr.Cli.Server;

/// <summary>
/// A command's connection to a Recyclarr server and the generated API clients bound to it.
/// Disposal shuts down the server when this connection started one; for a server the user runs
/// themselves, disposal does nothing.
/// </summary>
internal sealed class ServerConnection(HttpClient client, IAsyncDisposable? ownedServer)
    : IAsyncDisposable
{
    /// <summary>
    /// The generated contracts carry explicit [JsonPropertyName] attributes, so only enums and
    /// nulls need configuring here. The server writes enums as camelCase strings. Optional
    /// request fields generate as nullable, and the server rejects an explicit null for a
    /// non-nullable field, so unset fields are omitted. Responses get the same null rule, so a
    /// response that breaks the contract fails at deserialization instead of later.
    /// </summary>
    public static JsonSerializerOptions JsonOptions { get; } =
        new()
        {
            DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
            RespectNullableAnnotations = true,
            RespectRequiredConstructorParameters = true,
            Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase) },
        };

    // Shorter than the server's Retry-After, since a command's user waits for it.
    private static readonly TimeSpan ProviderDataPollInterval = TimeSpan.FromMilliseconds(250);

    private static readonly RefitSettings SelfApiRefitSettings = new()
    {
        ContentSerializer = new SystemTextJsonContentSerializer(JsonOptions),
    };

    public ISyncApi Sync { get; } = RestService.For<ISyncApi>(client, SelfApiRefitSettings);

    public ISyncResultsDocumentApi SyncResultsDocument { get; } =
        RestService.For<ISyncResultsDocumentApi>(client, SelfApiRefitSettings);
    public IGuideApi Guide { get; } = RestService.For<IGuideApi>(client, SelfApiRefitSettings);

    public IDiagnosticsApi Diagnostics { get; } =
        RestService.For<IDiagnosticsApi>(client, SelfApiRefitSettings);

    public IInstancesApi Instances { get; } =
        RestService.For<IInstancesApi>(client, SelfApiRefitSettings);

    public IConfigTemplatesApi ConfigTemplates { get; } =
        RestService.For<IConfigTemplatesApi>(client, SelfApiRefitSettings);

    private IServerApi Server { get; } = RestService.For<IServerApi>(client, SelfApiRefitSettings);

    /// <summary>
    /// Waits while the server still loads its guides and templates. The server limits that time
    /// itself. Any other answer, such as 404 from a server older than this endpoint or a rejected
    /// key, ends the wait, and the command's own requests report the problem.
    /// </summary>
    public async Task WaitForProviderDataAsync(CancellationToken ct)
    {
        while (true)
        {
            using var response = await Server.ProviderData(ct);
            if (response.Content?.Status != "loading")
            {
                return;
            }

            await Task.Delay(ProviderDataPollInterval, ct);
        }
    }

    public ValueTask DisposeAsync()
    {
        return ownedServer?.DisposeAsync() ?? ValueTask.CompletedTask;
    }
}

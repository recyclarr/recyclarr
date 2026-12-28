namespace Recyclarr.Server.Resources;

/// <summary>
/// Whether the server has the provider data that guide, instance, and sync requests need. A server
/// starts as <see cref="Loading"/> and never returns to it.
/// </summary>
internal enum ProviderDataStatus
{
    Loading,
    Ready,

    // At least one provider has no data at all. A later download can still make the data ready.
    Unavailable,
}

/// <summary>
/// Thrown to a reader of provider data, or of the configuration resolved against it, while the
/// server has none to give. <see cref="ProviderDataProblems"/> turns it into the response, so
/// endpoints do not check the status themselves.
/// </summary>
internal sealed class ProviderDataNotReadyException(
    ProviderDataStatus status,
    IReadOnlyList<string> missingProviders
) : Exception(Describe(status, missingProviders))
{
    public ProviderDataStatus Status => status;
    public IReadOnlyList<string> MissingProviders => missingProviders;

    // Shown to users of the CLI and the web UI.
    private static string Describe(ProviderDataStatus status, IReadOnlyList<string> missing) =>
        status == ProviderDataStatus.Loading ? "Guides and templates are still loading."
        : missing.Count == 1
            ? $"Resource provider {missing[0]} has no saved data and could not be downloaded."
        : $"Resource providers {string.Join(", ", missing)} have no saved data and could not be "
            + "downloaded.";
}

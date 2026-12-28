namespace Recyclarr.Server.Resources;

/// <summary>
/// Whether the server has the provider data that guide, instance, and sync requests need. A server
/// starts as <see cref="Loading"/> and never returns to it.
/// </summary>
internal enum ProviderDataStatus
{
    Loading,
    Ready,

    // At least one provider has no data at all, or the saved data could not be read. The data can
    // still become ready later.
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

    // Shown to users of the CLI and the web UI. Without a provider to name, the saved data exists
    // but reading it failed or did not finish.
    public static string Describe(ProviderDataStatus status, IReadOnlyList<string> missing) =>
        status == ProviderDataStatus.Loading ? "Guides and templates are still loading."
        : missing.Count == 0
            ? "The saved guides and templates could not be read. The server log has the details."
        : missing.Count == 1
            ? $"Resource provider {missing[0]} has no saved data and could not be downloaded."
        : $"Resource providers {string.Join(", ", missing)} have no saved data and could not be "
            + "downloaded.";
}

using System.IO.Abstractions;
using Recyclarr.ResourceProviders.Infrastructure;
using Recyclarr.Settings.Models;

namespace Recyclarr.ResourceProviders.Storage;

public enum SourceDownloadOutcome
{
    // New data is ready to apply.
    Downloaded,

    // The data in use is already the latest.
    Unchanged,

    // Nothing was downloaded; the data in use, if any, stays as it is.
    Failed,
}

/// <summary>
/// Where a remote source records its refresh state, and the identity of what it fetches. An
/// identity change (for example, a new clone URL or reference) makes the cached data stale.
/// </summary>
public sealed record SourceTracking(IFileInfo StateFile, string Identity);

/// <summary>
/// One configured resource provider's data on disk, and how to change it. A source is changed
/// only by its single writer (the resource coordinator), never while readers use its directories.
/// </summary>
/// <remarks>
/// A refresh downloads new data, applies it, validates configuration against it, then either marks
/// it good or reverts it. Only the download may run beside readers. Sources without a remote origin
/// (local directories) never change, so these operations do nothing for them.
/// </remarks>
public interface IResourceSource
{
    ResourceProvider Config { get; }
    IProviderTypeStrategy Strategy { get; }

    /// <summary>Null for sources without a remote origin; they are never refreshed.</summary>
    SourceTracking? Tracking { get; }

    /// <summary>The directories that currently hold this source's data; empty when none exist.</summary>
    IReadOnlyCollection<IDirectoryInfo> Roots { get; }

    /// <summary>
    /// Restores complete data after a server that was killed while it changed this source, and
    /// removes what an unfinished download left. Call it once, before anything reads the data.
    /// </summary>
    Task RecoverAsync(CancellationToken ct);

    /// <summary>
    /// Fetches the latest data from the origin without changing anything in <see cref="Roots"/>
    /// that readers use. Every failure is logged and returned as an outcome; only a cancellation
    /// throws.
    /// </summary>
    Task<SourceDownloadOutcome> DownloadAsync(CancellationToken ct);

    /// <summary>
    /// Puts the last downloaded data in use. The caller makes sure that nothing reads the data.
    /// When this throws, the previous data is in use again.
    /// </summary>
    Task ApplyAsync(CancellationToken ct);

    /// <summary>Records the current data as the version to restore if a later update is bad.</summary>
    Task MarkGoodAsync(CancellationToken ct);

    /// <summary>
    /// Restores the data last marked good. Returns false when none exists, for example after the
    /// user deleted it.
    /// </summary>
    Task<bool> RevertToGoodAsync(CancellationToken ct);
}

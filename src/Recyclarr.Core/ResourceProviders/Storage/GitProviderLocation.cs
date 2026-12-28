using System.IO.Abstractions;
using Recyclarr.Common.Extensions;
using Recyclarr.Platform;
using Recyclarr.Repo;
using Recyclarr.ResourceProviders.Infrastructure;
using Recyclarr.Settings.Models;
using Recyclarr.VersionControl;

namespace Recyclarr.ResourceProviders.Storage;

/// <remarks>
/// An update normally fetches commits into the repository in use and checks them out on apply. A
/// new copy, for a first download or a repair, is built in its own directory and swapped in on
/// apply. The replaced repository stays beside it until the new data is marked good, so a revert
/// can put it back. Each swap step is a rename, so a killed process leaves at least one complete
/// repository, and <see cref="RecoverAsync"/> puts it in place.
/// </remarks>
public class GitProviderLocation : IResourceSource
{
    // Kept alive by this ref so its objects survive later shallow fetches.
    private const string GoodRef = "refs/recyclarr/last-good";

    private readonly GitResourceProvider _config;
    private readonly IRepoUpdater _updater;
    private readonly Func<IDirectoryInfo, IGitRepository> _repoFactory;
    private readonly ILogger _log;
    private readonly IDirectoryInfo _typeDir;
    private readonly IReadOnlyList<string> _references;

    // The download waiting to be applied.
    private RepoDownload? _downloaded;

    public delegate GitProviderLocation Factory(
        GitResourceProvider config,
        IProviderTypeStrategy strategy
    );

    public GitProviderLocation(
        GitResourceProvider config,
        IProviderTypeStrategy strategy,
        IAppPaths appPaths,
        IRepoUpdater updater,
        Func<IDirectoryInfo, IGitRepository> repoFactory,
        ILogger log
    )
    {
        _config = config;
        _updater = updater;
        _repoFactory = repoFactory;
        _log = log;
        Strategy = strategy;

        _typeDir = appPaths.ResourceDirectory.SubDirectory(config.Type);

        // Without an explicit reference, the strategy's fallback list is the identity, so a
        // Recyclarr major upgrade that changes the list forces a refresh.
        _references = config.Reference is not null
            ? [config.Reference]
            : strategy.DefaultReferences;
        Tracking = new SourceTracking(
            _typeDir.SubDirectory("git").File($"{config.Name}.state.json"),
            $"{config.CloneUrl} [{string.Join(", ", _references)}]"
        );
    }

    public ResourceProvider Config => _config;
    public IProviderTypeStrategy Strategy { get; }
    public SourceTracking? Tracking { get; }

    // These return a new object each time because DirectoryInfo caches Exists, and Git and the swaps
    // below create and move the directories.
    private IDirectoryInfo CachePath => _typeDir.SubDirectory("git", _config.Name);
    private IDirectoryInfo CopyPath => _typeDir.SubDirectory("git-download", _config.Name);
    private IDirectoryInfo ReplacedPath => _typeDir.SubDirectory("git-replaced", _config.Name);

    public IReadOnlyCollection<IDirectoryInfo> Roots => CachePath is { Exists: true } x ? [x] : [];

    private bool HasRepo => CachePath.SubDirectory(".git").Exists;

    public async Task RecoverAsync(CancellationToken ct)
    {
        try
        {
            // The data comes first, so a leftover that cannot be deleted does not prevent it.
            RestoreReplacedIfMissing();
            await RestoreCheckoutAsync(ct);
            CopyPath.DeleteReadOnlyDirectory();
            ReplacedPath.DeleteReadOnlyDirectory();
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            _log.Warning(
                e,
                "Could not recover the saved data of git provider {Name}",
                _config.Name
            );
        }
    }

    private async Task RestoreCheckoutAsync(CancellationToken ct)
    {
        if (HasRepo)
        {
            using var repo = _repoFactory(CachePath);
            repo.RemoveLeftovers();
            if (await repo.ResolveCommit("HEAD", ct) is not null)
            {
                await repo.ResetHard("HEAD", ct);
                return;
            }
        }

        // Older versions downloaded in place, so a first download that was interrupted left a
        // directory without a finished checkout.
        DiscardCache();
    }

    public async Task<SourceDownloadOutcome> DownloadAsync(CancellationToken ct)
    {
        _downloaded = null;
        try
        {
            var download = await _updater.Download(
                new GitRepositorySource
                {
                    Name = _config.Name,
                    CloneUrl = _config.CloneUrl,
                    References = _references,
                    Path = CachePath,
                    CopyPath = CopyPath,
                    CacheLimit = _config.CacheLimit,
                },
                ct
            );

            if (download is null)
            {
                return SourceDownloadOutcome.Failed;
            }

            if (download.Kind == RepoDownloadKind.Unchanged)
            {
                return SourceDownloadOutcome.Unchanged;
            }

            _downloaded = download;
            return SourceDownloadOutcome.Downloaded;
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            _log.Error(e, "Git provider {Name} failed to download", _config.Name);
            return SourceDownloadOutcome.Failed;
        }
    }

    public async Task ApplyAsync(CancellationToken ct)
    {
        switch (_downloaded)
        {
            case { Kind: RepoDownloadKind.Copied }:
                SwapInCopy();
                break;
            case { Kind: RepoDownloadKind.Fetched, Commit: var commit }:
                await CheckOutAsync(commit, ct);
                break;
        }

        _downloaded = null;
    }

    private void SwapInCopy()
    {
        ReplacedPath.DeleteReadOnlyDirectory();
        if (CachePath.Exists)
        {
            Move(CachePath, ReplacedPath);
        }

        try
        {
            Move(CopyPath, CachePath);
        }
        catch
        {
            RestoreReplacedIfMissing();
            throw;
        }
    }

    private async Task CheckOutAsync(string commit, CancellationToken ct)
    {
        using var repo = _repoFactory(CachePath);
        try
        {
            await repo.ResetHard(commit, ct);
        }
        catch (GitCmdException)
        {
            await repo.ResetHard("HEAD", ct);
            throw;
        }
    }

    private void RestoreReplacedIfMissing()
    {
        if (ReplacedPath.Exists && !CachePath.Exists)
        {
            Move(ReplacedPath, CachePath);
        }
    }

    // Renamed before it is deleted, so an interrupted delete leaves nothing that looks like data.
    private void DiscardCache()
    {
        if (CachePath.Exists)
        {
            CopyPath.DeleteReadOnlyDirectory();
            Move(CachePath, CopyPath);
            CopyPath.DeleteReadOnlyDirectory();
        }
    }

    private static void Move(IDirectoryInfo from, IDirectoryInfo to)
    {
        to.Parent?.Create();
        from.MoveTo(to.FullName);
    }

    public async Task MarkGoodAsync(CancellationToken ct)
    {
        if (!HasRepo)
        {
            return;
        }

        using var repo = _repoFactory(CachePath);
        var head = await repo.ResolveCommit("HEAD", ct)
            ?? throw new InvalidOperationException($"Git provider {_config.Name} has no HEAD");
        await repo.UpdateRef(GoodRef, head, ct);

        try
        {
            ReplacedPath.DeleteReadOnlyDirectory();
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            // Harmless: the next swap or start deletes it, and a revert prefers the mark above.
            _log.Warning(e, "Could not delete the replaced data of {Name}", _config.Name);
        }
    }

    public async Task<bool> RevertToGoodAsync(CancellationToken ct)
    {
        if (!HasRepo)
        {
            return false;
        }

        using var repo = _repoFactory(CachePath);
        if (await repo.ResolveCommit(GoodRef, ct) is { } good)
        {
            await repo.ResetHard(good, ct);
            return true;
        }

        // A new copy has no mark yet; the repository it replaced holds the good data.
        if (!ReplacedPath.Exists)
        {
            return false;
        }

        DiscardCache();
        RestoreReplacedIfMissing();
        return true;
    }
}

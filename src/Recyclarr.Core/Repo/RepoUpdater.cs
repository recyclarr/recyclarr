using System.Diagnostics.CodeAnalysis;
using System.IO.Abstractions;
using Recyclarr.Common.Extensions;
using Recyclarr.VersionControl;

namespace Recyclarr.Repo;

[SuppressMessage(
    "Design",
    "CA1031:Do not catch general exception types",
    Justification = "Measuring the cache is best-effort; a failure must not stop the download."
)]
public class RepoUpdater(ILogger log, Func<IDirectoryInfo, IGitRepository> repoFactory)
    : IRepoUpdater
{
    private static readonly string[] ValidGitPaths = [".git/config", ".git/index", ".git/HEAD"];

    public async Task<RepoDownload?> Download(GitRepositorySource source, CancellationToken token)
    {
        if (!source.Path.Exists)
        {
            return await DownloadCopy(source, token);
        }

        if (ExceedsCacheLimit(source))
        {
            var copy = await DownloadCopy(source, token);
            if (copy is not null)
            {
                CheckRebuildSize(source);
            }

            return copy;
        }

        try
        {
            return await FetchIntoRepo(source, token);
        }
        catch (Exception e) when (e is GitCmdException or InvalidGitRepoException)
        {
            log.Warning(
                e,
                "The local git repo of {Name} is damaged; downloading a new copy",
                source.Name
            );
            return await DownloadCopy(source, token);
        }
    }

    private bool ExceedsCacheLimit(GitRepositorySource source)
    {
        var limitBytes = source.CacheLimit.Bytes;
        if (limitBytes <= 0)
        {
            return false;
        }

        var gitDir = source.Path.SubDirectory(".git");
        if (!gitDir.Exists)
        {
            return false;
        }

        try
        {
            var currentSize = gitDir.DirectorySize();
            if (currentSize <= limitBytes)
            {
                return false;
            }

            log.Information(
                "Git cache for {Name} is {SizeMb:F1} MB (limit: {LimitMb:F1} MB); rebuilding cache",
                source.Name,
                currentSize / (1024.0 * 1024.0),
                limitBytes / (1024.0 * 1024.0)
            );
            return true;
        }
        catch (Exception e)
        {
            log.Warning(e, "Failed to measure git cache for {Name}", source.Name);
            return false;
        }
    }

    private void CheckRebuildSize(GitRepositorySource source)
    {
        var limitBytes = source.CacheLimit.Bytes;

        try
        {
            var newSize = source.CopyPath.SubDirectory(".git").DirectorySize();
            log.Information(
                "Git cache for {Name} after rebuild: {SizeMb:F1} MB",
                source.Name,
                newSize / (1024.0 * 1024.0)
            );

            if (newSize > limitBytes)
            {
                log.Warning(
                    "Git cache for {Name} is {SizeMb:F1} MB after a fresh fetch, which still exceeds "
                        + "the configured limit of {LimitMb:F1} MB. The limit is below the minimum "
                        + "achievable size; consider raising cache_limit",
                    source.Name,
                    newSize / (1024.0 * 1024.0),
                    limitBytes / (1024.0 * 1024.0)
                );
            }
        }
        catch (Exception e)
        {
            log.Warning(e, "Failed to measure rebuilt git cache for {Name}", source.Name);
        }
    }

    private async Task<RepoDownload?> FetchIntoRepo(
        GitRepositorySource source,
        CancellationToken token
    )
    {
        using var repo = repoFactory(source.Path);
        ValidateGitDirectory(source.Path);
        var changed = await repo.HasLocalChanges(token);

        if (await FetchCommit(repo, source, token) is not { } commit)
        {
            return null;
        }

        var current = !changed && commit == await repo.ResolveCommit("HEAD", token);
        return new RepoDownload(
            commit,
            current ? RepoDownloadKind.Unchanged : RepoDownloadKind.Fetched
        );
    }

    private async Task<RepoDownload?> DownloadCopy(
        GitRepositorySource source,
        CancellationToken token
    )
    {
        log.Debug("Initializing new repository at {RepoPath}", source.CopyPath.FullName);

        // An earlier attempt may have left a partial copy.
        await GitCleanup.DeleteWhenReleased(source.CopyPath.DeleteReadOnlyDirectory, token);
        using var repo = repoFactory(source.CopyPath);
        await repo.Init(token);

        if (await FetchCommit(repo, source, token) is not { } commit)
        {
            return null;
        }

        await repo.ResetHard(commit, token);
        return new RepoDownload(commit, RepoDownloadKind.Copied);
    }

    private async Task<string?> FetchCommit(
        IGitRepository repo,
        GitRepositorySource source,
        CancellationToken token
    )
    {
        log.Debug("Using URL: {Url}, Refs: {@References}", source.CloneUrl, source.References);

        try
        {
            await repo.Fetch(source.CloneUrl, source.References, token, ["--depth", "1"]);
        }
        catch (AggregateException e)
        {
            log.Warning(
                e,
                "All references of {Name} failed to fetch: {@References}",
                source.Name,
                source.References
            );
            return null;
        }

        return await repo.ResolveCommit("FETCH_HEAD", token)
            ?? throw new InvalidGitRepoException("The fetched commit is missing");
    }

    private static void ValidateGitDirectory(IDirectoryInfo repoPath)
    {
        if (ValidGitPaths.Select(repoPath.File).Any(x => !x.Exists))
        {
            throw new InvalidGitRepoException("A `.git` directory or its files are missing");
        }
    }
}

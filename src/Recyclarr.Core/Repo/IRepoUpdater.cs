namespace Recyclarr.Repo;

public enum RepoDownloadKind
{
    // The repository in use already has the downloaded commit checked out.
    Unchanged,

    // The commit is in the repository in use, but not checked out.
    Fetched,

    // A separate, complete copy has the commit checked out, ready to replace the one in use.
    Copied,
}

public sealed record RepoDownload(string Commit, RepoDownloadKind Kind);

public interface IRepoUpdater
{
    /// <summary>
    /// Downloads the latest commit without changing the files in use. A missing or damaged
    /// repository, or one over its size limit, is downloaded as a new copy instead of updated.
    /// Returns null when the remote delivers none of the references.
    /// </summary>
    Task<RepoDownload?> Download(GitRepositorySource source, CancellationToken token);
}

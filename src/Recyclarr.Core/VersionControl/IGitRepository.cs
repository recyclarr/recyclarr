namespace Recyclarr.VersionControl;

public interface IGitRepository : IDisposable
{
    Task Init(CancellationToken token);

    Task Fetch(
        Uri cloneUrl,
        IReadOnlyList<string> references,
        CancellationToken token,
        IReadOnlyList<string>? extraArgs = null
    );

    Task ResetHard(string toBranchOrSha1, CancellationToken token);

    /// <summary>
    /// Whether any tracked file differs from the current commit. Throws when the repository is too
    /// damaged for Git to read.
    /// </summary>
    Task<bool> HasLocalChanges(CancellationToken token);

    /// <summary>
    /// The commit SHA that <paramref name="revision"/> names, or null when it names no commit.
    /// Throws when the repository is too damaged for Git to read.
    /// </summary>
    Task<string?> ResolveCommit(string revision, CancellationToken token);

    Task UpdateRef(string refName, string commit, CancellationToken token);

    /// <summary>
    /// Deletes the lock files and partial packs of a Git process that was killed. Git never removes
    /// a lock file it did not create, so one left behind makes every later fetch or checkout fail.
    /// Call it only when no Git process uses the repository.
    /// </summary>
    void RemoveLeftovers();
}

using System.IO.Abstractions;
using System.Text;
using CliWrap;

namespace Recyclarr.VersionControl;

/// <remarks>
/// Cancelling a command kills Git together with its child processes, then removes what they left
/// behind. Interrupting Git instead would let it clean up on its own, but the child process that
/// talks to the remote ignores the interrupt while a connection stalls and would keep running.
/// </remarks>
public sealed class GitRepository(ILogger log, IGitPath gitPath, IDirectoryInfo workDir)
    : IGitRepository
{
    private Task<string> RunGitCmd(CancellationToken token, params string[] args) =>
        RunGitCmdCore(args, token);

    private async Task<string> RunGitCmdCore(ICollection<string> args, CancellationToken token)
    {
        log.Debug("Executing git command with args: {Args}", args);

        var output = new StringBuilder();
        var error = new StringBuilder();

        var cli = Cli.Wrap(gitPath.Path)
            .WithArguments(args)
            .WithValidation(CommandResultValidation.None)
            .WithStandardOutputPipe(PipeTarget.ToStringBuilder(output))
            .WithStandardErrorPipe(PipeTarget.ToStringBuilder(error))
            .WithWorkingDirectory(workDir.FullName)
            // Without this, Git run in a damaged repository would use one in a parent directory.
            .WithEnvironmentVariables(x =>
                x.Set("GIT_CEILING_DIRECTORIES", workDir.Parent?.FullName)
            );

        CommandResult result;
        try
        {
            result = await cli.ExecuteAsync(token);
        }
        catch (OperationCanceledException)
        {
            await TryRemoveLeftovers();
            throw;
        }

        var outputStr = output.ToString().Trim();
        log.Debug("Command Output: {Output}", outputStr);

        if (result.ExitCode != 0)
        {
            throw new GitCmdException(result.ExitCode, error.ToString());
        }

        return outputStr;
    }

    // A cancellation must reach the caller as one, even when the cleanup fails.
    private async Task TryRemoveLeftovers()
    {
        try
        {
            await GitCleanup.DeleteWhenReleased(RemoveLeftovers, CancellationToken.None);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            log.Warning(e, "Could not remove Git lock files in {Path}", workDir.FullName);
        }
    }

    public void RemoveLeftovers()
    {
        var gitDir = workDir.SubDirectory(".git");
        if (!gitDir.Exists)
        {
            return;
        }

        var packDir = gitDir.SubDirectory("objects", "pack");
        var partialPacks = packDir.Exists ? packDir.EnumerateFiles("tmp_*") : [];
        var leftovers = gitDir
            .EnumerateFiles("*.lock", SearchOption.AllDirectories)
            .Concat(partialPacks)
            .ToList();

        foreach (var file in leftovers)
        {
            log.Debug("Removing file left by an interrupted Git process: {File}", file.FullName);
            file.Attributes = FileAttributes.Normal;
            file.Delete();
        }
    }

    public void Dispose()
    {
        // Nothing to do here
    }

    public async Task Init(CancellationToken token)
    {
        workDir.Create();
        await RunGitCmd(token, "init");
    }

    public async Task Fetch(
        Uri cloneUrl,
        IReadOnlyList<string> references,
        CancellationToken token,
        IReadOnlyList<string>? extraArgs = null
    )
    {
        List<GitCmdException> errors = [];

        foreach (var reference in references)
        {
            try
            {
                log.Debug("Attempting to fetch reference: {Reference}", reference);
                await FetchReference(cloneUrl, reference, extraArgs, token);
                log.Debug("Successfully fetched reference: {Reference}", reference);
                return;
            }
            catch (GitCmdException e)
            {
                log.Debug(e, "Failed to fetch reference {Reference}", reference);
                errors.Add(e);
            }
        }

        throw new AggregateException(
            $"All references failed to fetch: [{string.Join(", ", references)}]",
            errors
        );
    }

    private async Task FetchReference(
        Uri cloneUrl,
        string reference,
        IReadOnlyList<string>? extraArgs,
        CancellationToken token
    )
    {
        // Git's own maintenance runs inside the fetch, not detached, so no Git process holds locks
        // in the repository after the command ends.
        var args = new List<string>
        {
            "-c",
            "gc.autoDetach=false",
            "-c",
            "maintenance.autoDetach=false",
            "fetch",
        };
        if (extraArgs is not null)
        {
            args.AddRange(extraArgs);
        }

        args.AddRange([cloneUrl.ToString(), reference]);
        await RunGitCmdCore(args, token);
    }

    public async Task<bool> HasLocalChanges(CancellationToken token)
    {
        // The symlink setting must match the one the files were checked out with (see ResetHard).
        var changes = await RunGitCmd(
            token,
            "-c",
            "core.symlinks=false",
            "status",
            "--porcelain",
            "--untracked-files=no"
        );
        return changes.Length > 0;
    }

    public async Task ResetHard(string toBranchOrSha1, CancellationToken token)
    {
        // Repository content is untrusted: a symlink could point anywhere on the host. Without
        // symlink support, Git writes each one as a plain file containing the target path.
        await RunGitCmd(token, "-c", "core.symlinks=false", "reset", "--hard", toBranchOrSha1);
    }

    public async Task<string?> ResolveCommit(string revision, CancellationToken token)
    {
        try
        {
            return await RunGitCmd(
                token,
                "rev-parse",
                "--verify",
                "--quiet",
                $"{revision}^{{commit}}"
            );
        }
        // Git exits with 1 for an unknown revision, and with 128 when it cannot read the repository.
        catch (GitCmdException e) when (e.ExitCode == 1)
        {
            return null;
        }
    }

    public async Task UpdateRef(string refName, string commit, CancellationToken token)
    {
        await RunGitCmd(token, "update-ref", refName, commit);
    }
}

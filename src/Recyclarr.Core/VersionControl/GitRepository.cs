using System.IO.Abstractions;
using System.Text;
using CliWrap;

namespace Recyclarr.VersionControl;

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

        workDir.Create();

        var cli = Cli.Wrap(gitPath.Path)
            .WithArguments(args)
            .WithValidation(CommandResultValidation.None)
            .WithStandardOutputPipe(PipeTarget.ToStringBuilder(output))
            .WithStandardErrorPipe(PipeTarget.ToStringBuilder(error))
            .WithWorkingDirectory(workDir.FullName);

        var result = await cli.ExecuteAsync(token);

        var outputStr = output.ToString().Trim();
        log.Debug("Command Output: {Output}", outputStr);

        if (result.ExitCode != 0)
        {
            throw new GitCmdException(result.ExitCode, error.ToString());
        }

        return outputStr;
    }

    public void Dispose()
    {
        // Nothing to do here
    }

    public async Task Init(CancellationToken token)
    {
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
        var args = new List<string> { "fetch" };
        if (extraArgs is not null)
        {
            args.AddRange(extraArgs);
        }

        args.AddRange([cloneUrl.ToString(), reference]);
        await RunGitCmdCore(args, token);
    }

    public async Task Status(CancellationToken token)
    {
        await RunGitCmd(token, "status");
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
        catch (GitCmdException)
        {
            return null;
        }
    }

    public async Task UpdateRef(string refName, string commit, CancellationToken token)
    {
        await RunGitCmd(token, "update-ref", refName, commit);
    }
}

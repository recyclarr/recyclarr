using System.Diagnostics;
using System.IO.Abstractions;
using NSubstitute;
using Recyclarr.Common;
using Recyclarr.Common.Extensions;
using Recyclarr.Platform;
using Recyclarr.Repo;
using Recyclarr.ResourceProviders.Infrastructure;
using Recyclarr.ResourceProviders.Storage;
using Recyclarr.Settings.Models;
using Recyclarr.VersionControl;
using Serilog;

namespace Recyclarr.Core.TestLibrary;

/// <summary>
/// A Git provider that runs real Git on real files, downloading from a local origin repository.
/// Everything lives in one temporary directory, which disposing deletes.
/// </summary>
public sealed class GitProviderHarness : IDisposable
{
    public FileSystem Fs { get; } = new();
    public IDirectoryInfo Root { get; }
    public IDirectoryInfo Origin { get; }
    public AppPaths Paths { get; }

    public GitProviderHarness()
    {
        Root = Fs.DirectoryInfo.New(Directory.CreateTempSubdirectory("recyclarr-git-").FullName);
        Origin = Root.SubDirectory("origin");
        Origin.Create();
        Git(Origin, "init", "-q", "-b", "master");

        var data = Root.SubDirectory("data");
        Paths = new AppPaths(data, data, data.SubDirectory("state"));
    }

    public void Dispose() => Root.DeleteReadOnlyDirectory();

    /// <summary>
    /// The provider as a new server process sees it. Every call uses the same saved data, whatever
    /// the arguments.
    /// </summary>
    public GitProviderLocation NewLocation(Uri? cloneUrl = null, DataSize? cacheLimit = null)
    {
        var log = Substitute.For<ILogger>();
        var gitPath = Substitute.For<IGitPath>();
        gitPath.Path.Returns("git");
        IGitRepository RepoFactory(IDirectoryInfo dir) => new GitRepository(log, gitPath, dir);

        return new GitProviderLocation(
            new GitResourceProvider
            {
                Name = "official",
                Type = "trash-guides",
                CloneUrl = cloneUrl ?? new Uri(Origin.FullName),
                Reference = "master",
                CacheLimit = cacheLimit ?? DataSize.Default,
            },
            Substitute.For<IProviderTypeStrategy>(),
            Paths,
            new RepoUpdater(log, RepoFactory),
            RepoFactory,
            log
        );
    }

    /// <summary>Downloads and, when there is new data, applies it.</summary>
    public static async Task<SourceDownloadOutcome> Update(GitProviderLocation location)
    {
        var outcome = await location.DownloadAsync(CancellationToken.None);
        if (outcome == SourceDownloadOutcome.Downloaded)
        {
            await location.ApplyAsync(CancellationToken.None);
        }

        return outcome;
    }

    /// <summary>Commits <paramref name="content"/> to the origin as `cf.json`.</summary>
    public void Commit(string content)
    {
        Fs.File.WriteAllText(Origin.File("cf.json").FullName, content);
        Git(Origin, "add", "cf.json");
        Git(
            Origin,
            "-c",
            "user.name=test",
            "-c",
            "user.email=test@test",
            "commit",
            "-q",
            "-m",
            content
        );
    }

    /// <summary>The content of `cf.json` in the provider's data in use.</summary>
    public Task<string> ReadCachedFile() =>
        Fs.File.ReadAllTextAsync(NewLocation().Roots.Single().File("cf.json").FullName);

    public static string Git(IDirectoryInfo workDir, params string[] args)
    {
        var info = new ProcessStartInfo("git")
        {
            WorkingDirectory = workDir.FullName,
            RedirectStandardOutput = true,
        };
        foreach (var arg in args)
        {
            info.ArgumentList.Add(arg);
        }

        using var process = Process.Start(info) ?? throw new InvalidOperationException("git");
        var output = process.StandardOutput.ReadToEnd();
        process.WaitForExit();
        return process.ExitCode == 0
            ? output.Trim()
            : throw new InvalidOperationException($"git {string.Join(' ', args)} failed");
    }
}

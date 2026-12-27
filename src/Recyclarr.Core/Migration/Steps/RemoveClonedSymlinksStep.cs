using System.IO.Abstractions;
using Recyclarr.Platform;

namespace Recyclarr.Migration.Steps;

/// <summary>
/// Deletes symlinks from the clones of Git resource providers. Older versions created every symlink
/// committed to a provider's repository, and one can point anywhere on the host. Checkouts no longer
/// create them, but Git does not replace the ones already there.
/// </summary>
internal class RemoveClonedSymlinksStep(IAppPaths paths) : IMigrationStep
{
    private IDirectoryInfo ResourcesDir => paths.ResourceDirectory;

    // Where versions before v8 kept clones. MoveCacheToStateMigrationStep copies them to the current
    // location and follows symlinks while it does, so this step must run first.
    private IDirectoryInfo OldResourcesDir =>
        paths.ConfigDirectory.SubDirectory("cache", "resources");

    public string Description => "Remove symlinks from downloaded resource providers";

    public IReadOnlyCollection<string> Remediation =>
        [
            $"Ensure Recyclarr has permission to read/write {ResourcesDir} and {OldResourcesDir}",
            $"Delete {ResourcesDir} and {OldResourcesDir}; Recyclarr downloads their contents again",
        ];

    public void Run(ILogger log)
    {
        // Only links inside a clone are removed: the user may have linked the directories above.
        var clones = new[] { OldResourcesDir, ResourcesDir }
            .Where(resourcesDir => resourcesDir.Exists)
            .SelectMany(resourcesDir => resourcesDir.EnumerateDirectories())
            .Select(typeDir => typeDir.SubDirectory("git"))
            .Where(gitDir => gitDir.Exists)
            .SelectMany(gitDir => gitDir.EnumerateDirectories());

        foreach (var clone in clones)
        {
            var count = DeleteSymlinks(clone);
            if (count > 0)
            {
                log.Information("Removed {Count} symlinks from {Clone}", count, clone.FullName);
            }
        }
    }

    private static int DeleteSymlinks(IDirectoryInfo dir)
    {
        var count = 0;
        foreach (var entry in dir.EnumerateFileSystemInfos().ToList())
        {
            if (entry.LinkTarget is not null)
            {
                entry.Delete();
                count++;
            }
            else if (entry is IDirectoryInfo subdirectory)
            {
                count += DeleteSymlinks(subdirectory);
            }
        }

        return count;
    }
}

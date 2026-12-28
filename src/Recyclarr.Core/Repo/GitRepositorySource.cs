using System.IO.Abstractions;
using Recyclarr.Common;

namespace Recyclarr.Repo;

public record GitRepositorySource
{
    public required string Name { get; init; }
    public required Uri CloneUrl { get; init; }
    public required IReadOnlyList<string> References { get; init; }

    /// <summary>The repository in use. A download never changes its files.</summary>
    public required IDirectoryInfo Path { get; init; }

    /// <summary>Where a complete new copy is built when the repository cannot be updated.</summary>
    public required IDirectoryInfo CopyPath { get; init; }

    // Threshold for .git directory size; Bytes == 0 disables maintenance.
    public DataSize CacheLimit { get; init; }
}

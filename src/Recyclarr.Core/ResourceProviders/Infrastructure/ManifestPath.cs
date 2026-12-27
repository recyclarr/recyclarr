using System.Text.RegularExpressions;

namespace Recyclarr.ResourceProviders.Infrastructure;

/// <summary>
/// Checks paths that a resource provider's own files list (its manifest). Provider content is
/// untrusted, so those paths must stay inside the provider's directory.
/// </summary>
internal static partial class ManifestPath
{
    /// <summary>
    /// Whether the path is absolute or has a ".." segment. Only the text is checked; symlinks are
    /// not resolved.
    /// </summary>
    public static bool CanLeaveProvider(string path) =>
        Path.IsPathRooted(path) || TraversalSegmentPattern().IsMatch(path);

    /// <summary>Matches a ".." path segment at the start, middle, or end of a path.</summary>
    [GeneratedRegex(@"(^|[\\/])\.\.($|[\\/])", RegexOptions.None, 1000)]
    private static partial Regex TraversalSegmentPattern();
}

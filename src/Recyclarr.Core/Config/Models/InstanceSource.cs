using System.IO.Abstractions;

namespace Recyclarr.Config.Models;

/// <summary>
/// Where an instance's configuration comes from (ADR-041): a YAML file the user maintains, or the
/// server's database, written through the Recyclarr API. Code outside the two sources decides only
/// whether a write is allowed from it.
/// </summary>
public closed record InstanceSource;

/// <summary>
/// A YAML instance, defined in <see cref="File"/>. Two sources are equal when they name the same
/// path, so definitions from separate loads of one file compare equal.
/// </summary>
public sealed record YamlInstanceSource(IFileInfo File) : InstanceSource
{
    public bool Equals(YamlInstanceSource? other) =>
        other is not null && File.FullName == other.File.FullName;

    public override int GetHashCode() => File.FullName.GetHashCode(StringComparison.Ordinal);
}

/// <summary>An API instance, stored by the server.</summary>
public sealed record ApiInstanceSource : InstanceSource;

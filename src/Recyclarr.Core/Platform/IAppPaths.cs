using System.IO.Abstractions;

namespace Recyclarr.Platform;

public interface IAppPaths
{
    /// <summary>
    /// The file a running server holds open in the data and state directories to keep other
    /// servers out of them. It carries no data, so a leftover copy is safe to delete.
    /// </summary>
    const string ServerLockFileName = "recyclarr-server.lock";

    IDirectoryInfo ConfigDirectory { get; }
    IDirectoryInfo DataDirectory { get; }
    IDirectoryInfo ServerLogDirectory { get; }
    IDirectoryInfo ResourceDirectory { get; }
    IDirectoryInfo StateDirectory { get; }
    IDirectoryInfo YamlConfigDirectory { get; }
    IDirectoryInfo YamlIncludeDirectory { get; }
}

using System.IO.Abstractions;
using Recyclarr.Common;

namespace Recyclarr.Config.Parsing.ErrorHandling;

public class ConfigParsingException(string message, int line, Exception inner)
    : Exception(message, inner)
{
    public int Line { get; } = line;
    public IFileInfo? FilePath { get; set; }

    /// <summary>Documentation pages about the problem; the message never contains them.</summary>
    public IReadOnlyList<DocumentationLink> Links { get; init; } = [];
}

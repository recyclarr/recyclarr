using System.IO.Abstractions;
using System.Text.RegularExpressions;
using Recyclarr.ResourceProviders.Infrastructure;

namespace Recyclarr.ConfigTemplates;

public partial record TemplateMetadata(string Id, IFileInfo TemplateFile)
{
    public static TemplateMetadata From(TemplateEntry entry, IDirectoryInfo rootPath)
    {
        ValidateManifestId(entry.Id);
        ValidateManifestPath(entry.Template);
        return new TemplateMetadata(entry.Id, rootPath.File(entry.Template));
    }

    private static void ValidateManifestId(string id)
    {
        if (!SafeIdPattern().IsMatch(id))
        {
            throw new InvalidDataException(
                $"Template id '{id}' contains invalid characters. "
                    + "Only alphanumeric characters, underscores, and hyphens are allowed."
            );
        }
    }

    private static void ValidateManifestPath(string path)
    {
        if (ManifestPath.CanLeaveProvider(path))
        {
            throw new InvalidDataException(
                $"Template path '{path}' is absolute or contains path traversal."
            );
        }
    }

    [GeneratedRegex(@"^[\w-]+$", RegexOptions.None, 1000)]
    private static partial Regex SafeIdPattern();
}

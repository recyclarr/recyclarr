using System.IO.Abstractions;
using Microsoft.Extensions.Configuration;

namespace Recyclarr.Platform;

/// <summary>
/// Resolves a secret from the environment: the variable itself, or the file named by the same
/// variable with a <see cref="FileSuffix"/> (ADR-027).
/// </summary>
/// <remarks>
/// Secret tooling delivers secrets either as variables or as mounted files, so every secret
/// variable accepts both. The two are exclusive, empty values count as unset, and trailing line
/// breaks in the file are ignored, since editors and <c>kubectl create secret --from-file</c> add
/// them. Each call reads the file again. Throws <see cref="EnvironmentException"/> when both are
/// set or the file cannot be read. Strength rules belong to the secret's consumer.
/// </remarks>
public class EnvironmentSecrets(IConfiguration configuration, IFileSystem fs)
{
    public const string FileSuffix = "_FILE";

    /// <summary>
    /// Returns the secret, or null when neither variable is set. <paramref name="description"/>
    /// names the secret in error messages ("API key").
    /// </summary>
    public string? Locate(string variable, string description)
    {
        var fileVariable = variable + FileSuffix;
        var value = NonEmpty(variable);
        var path = NonEmpty(fileVariable);

        if (value is not null && path is not null)
        {
            throw new EnvironmentException(
                $"{variable} and {fileVariable} are both set; set only one of them"
            );
        }

        return path is null ? value : ReadFile(path, fileVariable, description);
    }

    private string? NonEmpty(string variable)
    {
        var value = configuration[variable];
        return string.IsNullOrEmpty(value) ? null : value;
    }

    private string ReadFile(string path, string fileVariable, string description)
    {
        try
        {
            return fs.File.ReadAllText(path).TrimEnd('\r', '\n');
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            throw new EnvironmentException(
                $"Cannot read the {description} file named by {fileVariable} ({path}): {e.Message}"
            );
        }
    }
}

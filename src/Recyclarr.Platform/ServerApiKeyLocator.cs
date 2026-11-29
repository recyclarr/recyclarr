namespace Recyclarr.Platform;

/// <summary>
/// Resolves the server API key from the environment: <c>RECYCLARR_API_KEY</c>, or the file named
/// by <c>RECYCLARR_API_KEY_FILE</c> (ADR-027).
/// </summary>
/// <remarks>
/// The server and the CLI in one container must agree on the key, so both resolve it through this
/// type. Each call reads the file again, so a rotated file takes effect on the next call. Key
/// strength is the server's rule, not this type's.
/// </remarks>
public class ServerApiKeyLocator(EnvironmentSecrets secrets)
{
    public const string Variable = "RECYCLARR_API_KEY";
    public const string FileVariable = Variable + EnvironmentSecrets.FileSuffix;

    /// <summary>
    /// Returns the key, or null when neither variable is set.
    /// </summary>
    public string? Locate() => secrets.Locate(Variable, "API key");
}

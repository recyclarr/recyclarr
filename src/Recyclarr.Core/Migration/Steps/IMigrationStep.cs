namespace Recyclarr.Migration.Steps;

/// <summary>
/// Converts on-disk data left by an older Recyclarr version to the current layout. Every step runs
/// at each server startup, so <see cref="Run"/> must do nothing when the old layout is absent and
/// log only the changes it makes.
/// </summary>
/// <remarks>
/// A step changes only files and subdirectories inside the already-resolved config and data
/// directories, never the directories themselves: their paths are resolved once when the container
/// is built, so the rest of the process would keep the old ones. Relocating a root directory needs
/// a user-facing diagnostic outside the migration system instead.
/// </remarks>
internal interface IMigrationStep
{
    /// <summary>
    /// What the step does, shown to the user when it fails.
    /// </summary>
    string Description { get; }

    /// <summary>
    /// Distinct manual fixes the user can try when the step fails.
    /// </summary>
    IReadOnlyCollection<string> Remediation { get; }

    void Run(ILogger log);
}

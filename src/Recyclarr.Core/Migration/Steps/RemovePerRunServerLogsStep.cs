using System.Text.RegularExpressions;
using Recyclarr.Platform;

namespace Recyclarr.Migration.Steps;

/// <summary>
/// Deletes the log files that servers before v9.4 wrote, one pair per run and without a size limit.
/// Current log files have other names, so their cleanup never reaches these.
/// </summary>
internal partial class RemovePerRunServerLogsStep(IAppPaths paths) : IMigrationStep
{
    // Matches the exact names, so a log the user saved under a similar name survives.
    [GeneratedRegex(
        @"^recyclarr-server_[0-9]{4}-[0-9]{2}-[0-9]{2}_[0-9]{2}-[0-9]{2}-[0-9]{2}\.(debug|verbose)\.log\z"
    )]
    private static partial Regex PerRunLogName { get; }

    public string Description => "Remove server log files of older versions";

    public IReadOnlyCollection<string> Remediation =>
        [
            $"Ensure Recyclarr has permission to read/write {paths.ServerLogDirectory}",
            "Delete the files named recyclarr-server_<date>_<time>.debug.log and .verbose.log in "
                + paths.ServerLogDirectory,
        ];

    public void Run(ILogger log)
    {
        if (!paths.ServerLogDirectory.Exists)
        {
            return;
        }

        var count = 0;
        foreach (
            var file in paths
                .ServerLogDirectory.GetFiles()
                .Where(file => PerRunLogName.IsMatch(file.Name))
        )
        {
            try
            {
                file.Delete();
                count++;
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException)
            {
                // A leftover log, such as one open in an editor on Windows, must not stop startup.
                log.Warning(e, "Could not delete old log file {File}", file.FullName);
            }
        }

        if (count > 0)
        {
            log.Information("Removed {Count} log files of older versions", count);
        }
    }
}

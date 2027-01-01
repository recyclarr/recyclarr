namespace Recyclarr.VersionControl;

/// <summary>
/// Deletes files that a killed Git process may still hold open.
/// </summary>
/// <remarks>
/// Git runs parts of a fetch in child processes. Killing Git also kills them, but only the exit of
/// the first process is awaited. Windows refuses to delete a file or directory until the last
/// process that uses it is gone, which can be shortly after that.
/// </remarks>
internal static class GitCleanup
{
    private static readonly TimeSpan Limit = TimeSpan.FromSeconds(5);
    private static readonly TimeSpan Interval = TimeSpan.FromMilliseconds(50);

    /// <summary>
    /// Repeats <paramref name="delete"/> until it succeeds. Once the time limit has passed, its
    /// exception reaches the caller.
    /// </summary>
    public static async Task DeleteWhenReleased(Action delete, CancellationToken ct)
    {
        using var limit = new CancellationTokenSource(Limit);
        while (true)
        {
            try
            {
                delete();
                return;
            }
            catch (Exception e)
                when (e is IOException or UnauthorizedAccessException
                    && !limit.IsCancellationRequested
                )
            {
                await Task.Delay(Interval, ct);
            }
        }
    }
}

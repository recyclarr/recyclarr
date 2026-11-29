namespace Recyclarr.Server.Api.Auth;

/// <summary>
/// Limits failed sign-ins across all clients (ADR-040): once <see cref="MaxFailures"/> failures
/// fall within <see cref="Window"/>, every attempt is refused until the oldest of them leaves the
/// window.
/// </summary>
/// <remarks>
/// The limit is global, not per client address, because behind a reverse proxy every request comes
/// from the proxy. The cost is that a client failing continuously keeps everyone out. The count
/// lives in memory, so a restart clears it.
/// <para>
/// An attempt in progress counts as a failure until it ends, so parallel requests cannot all pass
/// the check before any of them fails: at most <see cref="MaxFailures"/> passwords are checked per
/// window.
/// </para>
/// </remarks>
internal sealed class FailedSignInLimit(TimeProvider time)
{
    public const int MaxFailures = 10;
    public static readonly TimeSpan Window = TimeSpan.FromMinutes(1);

    // Attempts in progress hold a slot without a failure time to measure the wait from
    private static readonly TimeSpan PendingRetry = TimeSpan.FromSeconds(1);

    private readonly Queue<DateTimeOffset> _failures = new();
    private readonly Lock _gate = new();
    private int _pending;

    /// <summary>
    /// Starts an attempt. Null means the attempt may proceed, and the caller MUST call
    /// <see cref="EndAttempt"/> once; otherwise the value is how long until the next attempt may.
    /// </summary>
    public TimeSpan? TryStartAttempt()
    {
        lock (_gate)
        {
            var now = time.GetUtcNow();
            Forget(now);
            if (_failures.Count + _pending < MaxFailures)
            {
                _pending++;
                return null;
            }

            return _failures.Count >= MaxFailures ? _failures.Peek() + Window - now : PendingRetry;
        }
    }

    public void EndAttempt(bool failed)
    {
        lock (_gate)
        {
            _pending--;
            if (!failed)
            {
                return;
            }

            var now = time.GetUtcNow();
            Forget(now);
            _failures.Enqueue(now);
        }
    }

    private void Forget(DateTimeOffset now)
    {
        while (_failures.TryPeek(out var oldest) && now - oldest >= Window)
        {
            _failures.Dequeue();
        }
    }
}

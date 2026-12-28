using System.Collections.Concurrent;
using System.Threading.Channels;
using Microsoft.Extensions.Time.Testing;

namespace Recyclarr.Server.Tests.Reusable;

/// <summary>
/// Fake time that signals each timer it creates. Background services start their loops on a
/// thread-pool thread, so a test that advances the clock before a loop creates its timer would
/// skip the tick. Awaiting <see cref="NextTimer"/> first makes advancing the clock deterministic.
/// </summary>
/// <remarks>
/// Timers are told apart by period: <c>Task.Delay</c> creates one-shot timers
/// (<see cref="Timeout.InfiniteTimeSpan"/>); a <c>PeriodicTimer</c> uses its interval. Timers that
/// are never due (such as the job queue's idle waits) are not signaled: advancing the clock cannot
/// fire them, so they are not waits a test drives.
/// </remarks>
internal sealed class TimerObservingTimeProvider : FakeTimeProvider
{
    // The due times of the timers created with each period.
    private readonly ConcurrentDictionary<TimeSpan, Channel<TimeSpan>> _created = [];

    public TimerObservingTimeProvider() { }

    public TimerObservingTimeProvider(DateTimeOffset start)
        : base(start) { }

    /// <summary>
    /// Completes when the next timer with <paramref name="period"/> is created, or immediately for
    /// one created earlier and not yet awaited. Timers due within <paramref name="dueAfter"/> are
    /// passed over, which tells a long wait from the short time limits of other services.
    /// </summary>
    public async Task NextTimer(TimeSpan period, TimeSpan dueAfter = default)
    {
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        while (await Created(period).Reader.ReadAsync(timeout.Token) <= dueAfter) { }
    }

    public override ITimer CreateTimer(
        TimerCallback callback,
        object? state,
        TimeSpan dueTime,
        TimeSpan period
    )
    {
        var timer = base.CreateTimer(callback, state, dueTime, period);
        if (dueTime != Timeout.InfiniteTimeSpan)
        {
            Created(period).Writer.TryWrite(dueTime);
        }

        return timer;
    }

    private Channel<TimeSpan> Created(TimeSpan period) =>
        _created.GetOrAdd(period, _ => Channel.CreateUnbounded<TimeSpan>());
}

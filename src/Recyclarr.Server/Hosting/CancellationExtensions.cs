namespace Recyclarr.Server.Hosting;

internal static class CancellationExtensions
{
    extension(Exception e)
    {
        /// <summary>
        /// Whether the exception is the expected result of cancelling <paramref name="ct"/>. Time
        /// limits inside dependencies throw the same exception types without that request, so the
        /// type alone does not tell a shutdown from a failure.
        /// </summary>
        public bool IsCancellationOf(CancellationToken ct) =>
            e is OperationCanceledException && ct.IsCancellationRequested;
    }
}

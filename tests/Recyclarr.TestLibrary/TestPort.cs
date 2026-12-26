using System.Net;
using System.Net.Sockets;

namespace Recyclarr.TestLibrary;

/// <summary>
/// Picks ports for servers that must be told their port before they start. A server that can bind
/// port 0 and report the port it got needs no port from here.
/// </summary>
/// <remarks>
/// The OS assigns ports from 32768 up (higher on Windows and macOS) to every program that asks for
/// any free one, so a port it assigned to a test can go to another program before the server binds
/// it. The ports here lie below that range. Each test process starts in its own block of 40 ports,
/// which keeps parallel test runs apart, and parallel tests in one process never get the same port.
/// </remarks>
public static class TestPort
{
    private const int FirstPort = 20000;
    private const int BlockSize = 40;
    private const int BlockCount = 300;

    private static int _last = FirstPort + Environment.ProcessId % BlockCount * BlockSize;

    /// <summary>
    /// A loopback port that no program listens on.
    /// </summary>
    public static int Next()
    {
        while (true)
        {
            var port = Interlocked.Increment(ref _last);
            try
            {
                using var listener = new TcpListener(IPAddress.Loopback, port);
                listener.Start();
                return port;
            }
            catch (SocketException)
            {
                // Another program listens on this port, or the OS reserves it; try the next one
            }
        }
    }
}

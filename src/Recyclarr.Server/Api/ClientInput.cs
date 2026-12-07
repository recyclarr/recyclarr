using System.Globalization;
using System.Text;

namespace Recyclarr.Server.Api;

/// <summary>
/// Prepares values that a client controls for the server log.
/// </summary>
internal static class ClientInput
{
    private const int MaxLogLength = 100;

    /// <summary>
    /// Escapes control characters, so a value cannot start a fake log line, and caps the length, so
    /// repeated requests cannot fill the disk.
    /// </summary>
    public static string ForLog(string value)
    {
        var text = new StringBuilder();
        foreach (var c in value.Take(MaxLogLength))
        {
            if (char.IsControl(c))
            {
                text.Append(CultureInfo.InvariantCulture, $"\\u{(int)c:x4}");
            }
            else
            {
                text.Append(c);
            }
        }

        return value.Length > MaxLogLength ? text.Append("...").ToString() : text.ToString();
    }
}

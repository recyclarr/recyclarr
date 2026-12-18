using Recyclarr.Common;
using Recyclarr.Server.Api;

namespace Recyclarr.Server.Diagnostics;

/// <summary>
/// The two ways the server shows documentation links: as API entries beside a message, and as
/// plain text after it ("See v9.0 upgrade guide: https://..."), for outputs that cannot show a
/// titled link, such as the log and notifications.
/// </summary>
internal static class DocumentationLinkExtensions
{
    extension(IReadOnlyList<DocumentationLink> links)
    {
        public IReadOnlyList<DocumentationLinkResponse> ToResponses() =>
            links
                .Select(x => new DocumentationLinkResponse { Title = x.Title, Url = x.Url })
                .ToList();

        public string AppendTo(string message) =>
            WithLinks(message, links.Select(x => (x.Title, x.Url)));
    }

    extension(IReadOnlyList<DocumentationLinkResponse> links)
    {
        public string AppendTo(string message) =>
            WithLinks(message, links.Select(x => (x.Title, x.Url)));
    }

    private static string WithLinks(string message, IEnumerable<(string Title, Uri Url)> links)
    {
        var text = string.Join("; ", links.Select(x => $"{x.Title}: {x.Url}"));
        return text.Length == 0 ? message : $"{message} See {text}";
    }
}

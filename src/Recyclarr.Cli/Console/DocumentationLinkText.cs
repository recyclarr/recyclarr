using Recyclarr.Client.V1;
using Spectre.Console;

namespace Recyclarr.Cli.Console;

/// <summary>
/// How the CLI shows the documentation links the server sends beside a message: after the message,
/// each with its full address. Spectre.Console drops the address of a titled link when it decides
/// the terminal cannot show links, so the address is always written out as well.
/// </summary>
internal static class DocumentationLinkText
{
    extension(IReadOnlyCollection<DocumentationLinkResponse> links)
    {
        /// <summary>The message as plain text, for the log: "See title: url".</summary>
        public string AppendTo(string message)
        {
            if (links.Count == 0)
            {
                return message;
            }

            var parts = links.Select(x => $"{x.Title}: {x.Url}");
            return $"{message} See {string.Join("; ", parts)}";
        }

        /// <summary>
        /// The message as console markup, with each title clickable where the terminal allows.
        /// </summary>
        public string AppendMarkupTo(string message)
        {
            var escaped = message.EscapeMarkup();
            if (links.Count == 0)
            {
                return escaped;
            }

            var parts = links.Select(x =>
            {
                var url = x.Url.ToString().EscapeMarkup();
                return $"[link={url}]{x.Title.EscapeMarkup()}[/]: {url}";
            });
            return $"{escaped} See {string.Join("; ", parts)}";
        }
    }
}

namespace Recyclarr.Common;

/// <summary>
/// A page of the Recyclarr documentation that tells more about a message. Messages never contain
/// the address themselves, so each output decides how to show it: a title in the web UI, the full
/// address in logs and the CLI.
/// </summary>
public sealed record DocumentationLink(string Title, Uri Url);

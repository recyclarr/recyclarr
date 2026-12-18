using Recyclarr.Common;

namespace Recyclarr.Config.Parsing.ErrorHandling;

/// <summary>A deprecated property found while loading configuration, and pages about it.</summary>
public sealed record ConfigDeprecation(string Message, IReadOnlyList<DocumentationLink> Links);

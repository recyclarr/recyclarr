namespace Recyclarr.Server.Instances;

/// <summary>
/// The server's record of instance identities (ADR-042): every instance name the server has seen,
/// each with an ID that records link to. A name that returns after it was removed or renamed takes
/// back its ID.
/// </summary>
internal interface IInstanceRegistry
{
    /// <summary>
    /// Returns the ID of each name, creating rows for names not seen before. The dictionary
    /// compares names ignoring case.
    /// </summary>
    IReadOnlyDictionary<string, int> Ensure(IEnumerable<string> names);
}

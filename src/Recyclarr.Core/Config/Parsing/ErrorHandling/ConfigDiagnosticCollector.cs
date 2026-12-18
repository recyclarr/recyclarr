namespace Recyclarr.Config.Parsing.ErrorHandling;

internal class ConfigDiagnosticCollector : IConfigDiagnosticCollector
{
    private readonly List<ConfigDeprecation> _deprecations = [];

    public IReadOnlyList<ConfigDeprecation> Deprecations => _deprecations;

    public void AddDeprecation(ConfigDeprecation deprecation)
    {
        _deprecations.Add(deprecation);
    }
}

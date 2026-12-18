namespace Recyclarr.Config.Parsing.ErrorHandling;

public interface IConfigDiagnosticCollector
{
    IReadOnlyList<ConfigDeprecation> Deprecations { get; }
    void AddDeprecation(ConfigDeprecation deprecation);
}

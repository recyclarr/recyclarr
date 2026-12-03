using FluentValidation;
using Recyclarr.Server.Api;

namespace Recyclarr.Server.Tests.Api;

/// <summary>
/// A rule without a published problem code would reach clients only as a generic problem, so every
/// request validation rule must name one (ADR-043).
/// </summary>
internal sealed class RequestValidatorProblemCodeTest
{
    [Test]
    public void Every_request_validation_rule_reports_a_published_problem_code()
    {
        var published = ProblemCodes.All.Select(x => x.Value).ToHashSet();
        var validators = typeof(ProblemCodes)
            .Assembly.GetTypes()
            .Where(t => t is { IsAbstract: false, IsGenericTypeDefinition: false })
            .Where(t => t.IsAssignableTo(typeof(IValidator)))
            .Select(t => (IValidator)Activator.CreateInstance(t)!)
            .ToList();

        var uncoded = validators.SelectMany(v =>
            v.CreateDescriptor()
                .Rules.SelectMany(rule =>
                    rule.Components.Where(c => !published.Contains(c.ErrorCode))
                        .Select(c => $"{v.GetType().FullName}.{rule.PropertyName}: {c.ErrorCode}")
                )
        );

        validators.Should().NotBeEmpty();
        uncoded.Should().BeEmpty();
    }
}

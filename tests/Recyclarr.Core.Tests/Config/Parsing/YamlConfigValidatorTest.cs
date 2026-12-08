using FluentValidation.TestHelper;
using Recyclarr.Config.Models;
using Recyclarr.Config.Parsing;

namespace Recyclarr.Core.Tests.Config.Parsing;

internal sealed class YamlConfigValidatorTest
{
    [Test]
    public void Validation_succeeds()
    {
        var config = new ServiceConfigYaml
        {
            ApiKey = "valid",
            BaseUrl = "http://valid",
            CustomFormats =
            [
                new CustomFormatConfigYaml
                {
                    TrashIds = (List<string>)["01234567890123456789012345678901"],
                    AssignScoresTo = [new QualityScoreConfigYaml { Name = "valid" }],
                },
            ],
            QualityDefinition = new QualitySizeConfigYaml { Type = "valid" },
        };

        var validator = new ServiceConfigYamlValidator();
        var result = validator.TestValidate(config);

        result.ShouldNotHaveAnyValidationErrors();
    }

    private static string FirstCf => $"{nameof(ServiceConfigYaml.CustomFormats)}[0].";

    [Test]
    public void Validation_failure_when_quality_definition_type_empty()
    {
        var config = new ServiceConfigYaml
        {
            ApiKey = "valid",
            BaseUrl = "http://valid",
            CustomFormats =
            [
                new CustomFormatConfigYaml
                {
                    TrashIds = (List<string>)["valid"],
                    AssignScoresTo = [new QualityScoreConfigYaml { Name = "valid" }],
                },
            ],
            QualityDefinition = new QualitySizeConfigYaml { Type = "" },
        };

        var validator = new ServiceConfigYamlValidator();
        var result = validator.TestValidate(config);

        result.ShouldHaveValidationErrorFor(x => x.QualityDefinition!.Type);
    }

    [Test]
    public void Validation_failure_when_assign_scores_to_missing_name_and_trash_id()
    {
        var config = new ServiceConfigYaml
        {
            ApiKey = "valid",
            BaseUrl = "http://valid",
            CustomFormats =
            [
                new CustomFormatConfigYaml
                {
                    TrashIds = (List<string>)["valid"],
                    AssignScoresTo = [new QualityScoreConfigYaml()],
                },
            ],
            QualityDefinition = new QualitySizeConfigYaml { Type = "valid" },
        };

        var validator = new ServiceConfigYamlValidator();
        var result = validator.TestValidate(config);

        result.ShouldHaveValidationErrorFor(
            FirstCf + $"{nameof(CustomFormatConfig.AssignScoresTo)}[0]"
        );
    }
}

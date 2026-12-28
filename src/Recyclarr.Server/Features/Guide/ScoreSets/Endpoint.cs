using FastEndpoints;
using Recyclarr.ResourceProviders.Domain;
using Recyclarr.Server.Api;

namespace Recyclarr.Server.Features.Guide.ScoreSets;

internal sealed class Endpoint(CustomFormatResourceQuery customFormats)
    : Endpoint<GuideRequest, ListGuideScoreSetsResponse>
{
    public override void Configure()
    {
        Get("/guide/{service}/score-sets");

        Description(b =>
            b.Produces<ListGuideScoreSetsResponse>().ProducesProblems(503).WithTags("Guide")
        );
        Summary(s =>
        {
            s.Summary = "List guide score sets";
            s.Description =
                "Lists the names of the score sets that the guide's custom formats define for "
                + "one service, sorted by name.";
            s.Responses[200] = "The score sets.";
            s.Responses[400] = GuideRequest.InvalidServiceResponse;
        });
    }

    // The guide has no score set list of its own; the sets are the score names custom formats use.
    public override async Task HandleAsync(GuideRequest req, CancellationToken ct)
    {
        var items = customFormats
            .Get(req.Service)
            .SelectMany(cf => cf.TrashScores.Keys)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Order(StringComparer.OrdinalIgnoreCase)
            .Select(name => new GuideScoreSetSummaryResponse(name))
            .ToList();

        await Send.OkAsync(new ListGuideScoreSetsResponse(items), ct);
    }
}

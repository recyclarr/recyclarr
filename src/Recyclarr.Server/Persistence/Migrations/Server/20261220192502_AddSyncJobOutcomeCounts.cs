using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ServerDatabaseMigrations;

/// <summary>
/// Stores each finished instance's outcome counts beside its result, and fills them in for results
/// stored before this migration.
/// </summary>
public partial class _20261220192502_AddSyncJobOutcomeCounts : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<int>(
            name: "ErrorCount",
            table: "SyncJobInstances",
            type: "INTEGER",
            nullable: true
        );

        migrationBuilder.AddColumn<int>(
            name: "InfoCount",
            table: "SyncJobInstances",
            type: "INTEGER",
            nullable: true
        );

        migrationBuilder.AddColumn<int>(
            name: "WarningCount",
            table: "SyncJobInstances",
            type: "INTEGER",
            nullable: true
        );

        // Retention keeps at most 50 finished jobs, so one statement backfills every stored result.
        migrationBuilder.Sql(
            "UPDATE SyncJobInstances SET "
                + $"ErrorCount = {CountOf("error")}, "
                + $"WarningCount = {CountOf("warning")}, "
                + $"InfoCount = {CountOf("info")} "
                + "WHERE ResultJson IS NOT NULL;"
        );
    }

    // Counts outcomes of one severity in the row's stored result: its planning outcomes and the
    // outcomes of each pipeline. Paths are explicit because outcome data is untyped JSON that may
    // hold a `severity` key of its own.
    private static string CountOf(string severity) =>
        "(SELECT count(*) FROM ("
        + "SELECT json_extract(o.value, '$.severity') AS severity "
        + "FROM json_each(SyncJobInstances.ResultJson, '$.planningOutcomes') AS o "
        + "UNION ALL "
        + "SELECT json_extract(o.value, '$.severity') "
        + "FROM json_each(SyncJobInstances.ResultJson, '$.pipelines') AS p, "
        + "json_each(p.value, '$.outcomes') AS o"
        + $") WHERE severity = '{severity}')";

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(name: "ErrorCount", table: "SyncJobInstances");

        migrationBuilder.DropColumn(name: "InfoCount", table: "SyncJobInstances");

        migrationBuilder.DropColumn(name: "WarningCount", table: "SyncJobInstances");
    }
}

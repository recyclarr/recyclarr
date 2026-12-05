using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ServerDatabaseMigrations;

/// <summary>
/// Lets API instances be disabled. Instances stored before this migration always synced, so they
/// start enabled.
/// </summary>
public partial class _20261205223216_AddApiInstanceEnabled : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<bool>(
            name: "Enabled",
            table: "ApiInstances",
            type: "INTEGER",
            nullable: false,
            defaultValue: true
        );
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(name: "Enabled", table: "ApiInstances");
    }
}

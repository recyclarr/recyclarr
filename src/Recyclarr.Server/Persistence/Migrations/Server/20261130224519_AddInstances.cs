using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ServerDatabaseMigrations;

/// <summary>
/// Links sync job rows to instance rows by ID (ADR-042). Creates one instance row per name found in
/// existing job history, ignoring case, so stored jobs keep their instance names. Also adds the
/// settings table for instances created through the API (ADR-041) and the service version that
/// each sync records.
/// </summary>
public partial class _20261130224519_AddInstances : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "Instances",
            columns: table => new
            {
                Id = table
                    .Column<int>(type: "INTEGER", nullable: false)
                    .Annotation("Sqlite:Autoincrement", true),
                Name = table.Column<string>(type: "TEXT", nullable: false, collation: "NOCASE"),
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_Instances", x => x.Id);
            }
        );

        migrationBuilder.CreateTable(
            name: "SyncJobRequestedInstances",
            columns: table => new
            {
                JobId = table.Column<Guid>(type: "TEXT", nullable: false),
                Ordinal = table.Column<int>(type: "INTEGER", nullable: false),
                InstanceId = table.Column<int>(type: "INTEGER", nullable: false),
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_SyncJobRequestedInstances", x => new { x.JobId, x.Ordinal });
                table.ForeignKey(
                    name: "FK_SyncJobRequestedInstances_Instances_InstanceId",
                    column: x => x.InstanceId,
                    principalTable: "Instances",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict
                );
                table.ForeignKey(
                    name: "FK_SyncJobRequestedInstances_SyncJobs_JobId",
                    column: x => x.JobId,
                    principalTable: "SyncJobs",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade
                );
            }
        );

        migrationBuilder.CreateIndex(
            name: "IX_Instances_Name",
            table: "Instances",
            column: "Name",
            unique: true
        );

        // The unique NOCASE index makes OR IGNORE keep one row per name ignoring case.
        migrationBuilder.Sql(
            "INSERT OR IGNORE INTO Instances (Name) "
                + "SELECT Name FROM SyncJobInstances "
                + "UNION ALL SELECT j.value FROM SyncJobs, json_each(SyncJobs.Instances) AS j;"
        );

        migrationBuilder.Sql(
            "INSERT INTO SyncJobRequestedInstances (JobId, Ordinal, InstanceId) "
                + "SELECT s.Id, j.key, i.Id FROM SyncJobs AS s, json_each(s.Instances) AS j "
                + "JOIN Instances AS i ON i.Name = j.value;"
        );

        migrationBuilder.AddColumn<int>(
            name: "InstanceId",
            table: "SyncJobInstances",
            type: "INTEGER",
            nullable: false,
            defaultValue: 0
        );

        migrationBuilder.Sql(
            "UPDATE SyncJobInstances SET InstanceId = "
                + "(SELECT Id FROM Instances WHERE Instances.Name = SyncJobInstances.Name);"
        );

        migrationBuilder.DropColumn(name: "Instances", table: "SyncJobs");

        migrationBuilder.DropColumn(name: "Name", table: "SyncJobInstances");

        migrationBuilder.CreateIndex(
            name: "IX_SyncJobInstances_InstanceId",
            table: "SyncJobInstances",
            column: "InstanceId"
        );

        migrationBuilder.CreateIndex(
            name: "IX_SyncJobRequestedInstances_InstanceId",
            table: "SyncJobRequestedInstances",
            column: "InstanceId"
        );

        migrationBuilder.AddForeignKey(
            name: "FK_SyncJobInstances_Instances_InstanceId",
            table: "SyncJobInstances",
            column: "InstanceId",
            principalTable: "Instances",
            principalColumn: "Id",
            onDelete: ReferentialAction.Restrict
        );

        migrationBuilder.AddColumn<string>(
            name: "ServiceVersion",
            table: "SyncJobInstances",
            type: "TEXT",
            nullable: true
        );

        migrationBuilder.CreateTable(
            name: "ApiInstances",
            columns: table => new
            {
                InstanceId = table.Column<int>(type: "INTEGER", nullable: false),
                Service = table.Column<string>(type: "TEXT", nullable: false),
                BaseUrl = table.Column<string>(type: "TEXT", nullable: false),
                ApiKey = table.Column<string>(type: "TEXT", nullable: false),
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_ApiInstances", x => x.InstanceId);
                table.ForeignKey(
                    name: "FK_ApiInstances_Instances_InstanceId",
                    column: x => x.InstanceId,
                    principalTable: "Instances",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict
                );
            }
        );
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(name: "ApiInstances");

        migrationBuilder.DropColumn(name: "ServiceVersion", table: "SyncJobInstances");

        migrationBuilder.DropForeignKey(
            name: "FK_SyncJobInstances_Instances_InstanceId",
            table: "SyncJobInstances"
        );

        migrationBuilder.DropTable(name: "SyncJobRequestedInstances");

        migrationBuilder.DropTable(name: "Instances");

        migrationBuilder.DropIndex(
            name: "IX_SyncJobInstances_InstanceId",
            table: "SyncJobInstances"
        );

        migrationBuilder.DropColumn(name: "InstanceId", table: "SyncJobInstances");

        migrationBuilder.AddColumn<string>(
            name: "Instances",
            table: "SyncJobs",
            type: "TEXT",
            nullable: false,
            defaultValue: ""
        );

        migrationBuilder.AddColumn<string>(
            name: "Name",
            table: "SyncJobInstances",
            type: "TEXT",
            nullable: false,
            defaultValue: ""
        );
    }
}

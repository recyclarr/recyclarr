using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ServerDatabaseMigrations;

/// <inheritdoc />
public partial class _20261129214751_AddBrowserSessions : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "BrowserSessions",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "TEXT", nullable: false),
                TokenHash = table.Column<byte[]>(type: "BLOB", nullable: false),
                Username = table.Column<string>(type: "TEXT", nullable: false),
                CreatedAt = table.Column<long>(type: "INTEGER", nullable: false),
                LastUsedAt = table.Column<long>(type: "INTEGER", nullable: false),
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_BrowserSessions", x => x.Id);
            }
        );

        migrationBuilder.CreateTable(
            name: "LocalUserFingerprints",
            columns: table => new
            {
                Id = table
                    .Column<int>(type: "INTEGER", nullable: false)
                    .Annotation("Sqlite:Autoincrement", true),
                Salt = table.Column<byte[]>(type: "BLOB", nullable: false),
                Hash = table.Column<byte[]>(type: "BLOB", nullable: false),
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_LocalUserFingerprints", x => x.Id);
            }
        );

        migrationBuilder.CreateIndex(
            name: "IX_BrowserSessions_TokenHash",
            table: "BrowserSessions",
            column: "TokenHash",
            unique: true
        );
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(name: "BrowserSessions");

        migrationBuilder.DropTable(name: "LocalUserFingerprints");
    }
}

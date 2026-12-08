using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ServerDatabaseMigrations;

/// <summary>
/// Sessions belong to the sign-in mode that created them, and each mode keeps its own identity
/// fingerprint. Only local sign-in existed before, so existing sessions and the existing local user
/// fingerprint become the local mode's, and browsers stay signed in.
/// </summary>
public partial class _20261207032059_AddSignInModes : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>(
            name: "Mode",
            table: "BrowserSessions",
            type: "TEXT",
            nullable: false,
            defaultValue: "Local"
        );

        migrationBuilder.CreateTable(
            name: "SignInFingerprints",
            columns: table => new
            {
                Mode = table.Column<string>(type: "TEXT", nullable: false),
                Salt = table.Column<byte[]>(type: "BLOB", nullable: false),
                Hash = table.Column<byte[]>(type: "BLOB", nullable: false),
            },
            constraints: table => table.PrimaryKey("PK_SignInFingerprints", x => x.Mode)
        );

        migrationBuilder.Sql(
            "INSERT INTO SignInFingerprints (Mode, Salt, Hash) "
                + "SELECT 'Local', Salt, Hash FROM LocalUserFingerprints"
        );

        migrationBuilder.DropTable(name: "LocalUserFingerprints");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "LocalUserFingerprints",
            columns: table => new
            {
                Id = table
                    .Column<int>(type: "INTEGER", nullable: false)
                    .Annotation("Sqlite:Autoincrement", true),
                Hash = table.Column<byte[]>(type: "BLOB", nullable: false),
                Salt = table.Column<byte[]>(type: "BLOB", nullable: false),
            },
            constraints: table => table.PrimaryKey("PK_LocalUserFingerprints", x => x.Id)
        );

        migrationBuilder.Sql(
            "INSERT INTO LocalUserFingerprints (Id, Salt, Hash) "
                + "SELECT 1, Salt, Hash FROM SignInFingerprints WHERE Mode = 'Local'"
        );

        // Sessions of other modes would read as local sessions in the older schema.
        migrationBuilder.Sql("DELETE FROM BrowserSessions WHERE Mode <> 'Local'");

        migrationBuilder.DropTable(name: "SignInFingerprints");

        migrationBuilder.DropColumn(name: "Mode", table: "BrowserSessions");
    }
}

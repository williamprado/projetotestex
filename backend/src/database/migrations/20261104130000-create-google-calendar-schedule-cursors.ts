import { DataTypes, QueryInterface } from "sequelize";

const table = "GoogleCalendarScheduleCursors";

module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.transaction(async transaction => {
    await queryInterface.createTable(table, {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      companyId: { type: DataTypes.INTEGER, allowNull: false, references: { model: "Companies", key: "id" }, onUpdate: "CASCADE", onDelete: "CASCADE" },
      scheduleId: { type: DataTypes.INTEGER, allowNull: false, references: { model: "user_schedules", key: "id" }, onUpdate: "CASCADE", onDelete: "CASCADE" },
      integrationId: { type: DataTypes.INTEGER, allowNull: false, references: { model: "UserGoogleCalendarIntegrations", key: "id" }, onUpdate: "CASCADE", onDelete: "CASCADE" },
      calendarId: { type: DataTypes.TEXT, allowNull: false },
      syncToken: { type: DataTypes.TEXT, allowNull: true },
      lastSyncAt: { type: DataTypes.DATE, allowNull: true },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false }
    }, { transaction });
    // One current cursor per schedule. The runtime must clear/replace it when
    // the integration or calendar changes; existing shared tokens are not copied.
    await queryInterface.addIndex(table, ["scheduleId"], { name: "google_calendar_cursor_schedule_unique", unique: true, transaction });
    await queryInterface.addIndex(table, ["companyId", "integrationId"], { name: "google_calendar_cursor_company_integration_idx", transaction });
    if (queryInterface.sequelize.getDialect() === "postgres") {
      await queryInterface.sequelize.query(`
        CREATE FUNCTION enforce_google_calendar_cursor_tenant() RETURNS trigger AS $$
        BEGIN
          IF NOT EXISTS (
            SELECT 1 FROM user_schedules s
            JOIN "UserGoogleCalendarIntegrations" i ON i.id = NEW."integrationId" AND i.company_id = NEW."companyId"
            WHERE s.id = NEW."scheduleId" AND s.company_id = NEW."companyId"
              AND s.user_google_calendar_integration_id = i.id
          ) THEN
            RAISE EXCEPTION 'google calendar cursor tenant or link mismatch' USING ERRCODE = '23514';
          END IF;
          RETURN NEW;
        END;
        $$ LANGUAGE plpgsql;
        CREATE TRIGGER google_calendar_cursor_tenant_guard
        BEFORE INSERT OR UPDATE OF "companyId", "scheduleId", "integrationId"
        ON "GoogleCalendarScheduleCursors"
        FOR EACH ROW EXECUTE FUNCTION enforce_google_calendar_cursor_tenant();
      `, { transaction });
    }
    });
  },
  down: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.transaction(async transaction => {
    await queryInterface.dropTable(table, { transaction });
    if (queryInterface.sequelize.getDialect() === "postgres") {
      await queryInterface.sequelize.query("DROP FUNCTION IF EXISTS enforce_google_calendar_cursor_tenant()", { transaction });
    }
    });
  }
};

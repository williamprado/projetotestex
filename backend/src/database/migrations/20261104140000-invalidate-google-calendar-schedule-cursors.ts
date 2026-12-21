import { QueryInterface } from "sequelize";

// Database triggers cover links changed by both services and direct updates.
// The new cursor table is not used by the legacy synchronizer yet.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    if (queryInterface.sequelize.getDialect() !== "postgres") throw new Error("Google Calendar cursor invalidation requires PostgreSQL");
    await queryInterface.sequelize.transaction(async transaction => {
      await queryInterface.sequelize.query(`
        CREATE FUNCTION invalidate_google_schedule_cursor() RETURNS trigger AS $$
        BEGIN
          IF OLD.user_google_calendar_integration_id IS DISTINCT FROM NEW.user_google_calendar_integration_id
             OR OLD.company_id IS DISTINCT FROM NEW.company_id THEN
            DELETE FROM "GoogleCalendarScheduleCursors" WHERE "scheduleId" = OLD.id;
          END IF;
          RETURN NEW;
        END;
        $$ LANGUAGE plpgsql;
        CREATE TRIGGER google_schedule_cursor_invalidate
          AFTER UPDATE OF user_google_calendar_integration_id, company_id ON user_schedules
          FOR EACH ROW EXECUTE FUNCTION invalidate_google_schedule_cursor();

        CREATE FUNCTION invalidate_google_integration_cursors() RETURNS trigger AS $$
        BEGIN
          IF OLD."calendarId" IS DISTINCT FROM NEW."calendarId"
             OR OLD."googleUserId" IS DISTINCT FROM NEW."googleUserId"
             OR OLD.company_id IS DISTINCT FROM NEW.company_id THEN
            DELETE FROM "GoogleCalendarScheduleCursors" WHERE "integrationId" = OLD.id;
          END IF;
          RETURN NEW;
        END;
        $$ LANGUAGE plpgsql;
        CREATE TRIGGER google_integration_cursor_invalidate
          AFTER UPDATE OF "calendarId", "googleUserId", company_id ON "UserGoogleCalendarIntegrations"
          FOR EACH ROW EXECUTE FUNCTION invalidate_google_integration_cursors();
      `, { transaction });
    });
  },
  down: async (queryInterface: QueryInterface) => {
    if (queryInterface.sequelize.getDialect() !== "postgres") throw new Error("Google Calendar cursor invalidation requires PostgreSQL");
    await queryInterface.sequelize.transaction(async transaction => {
      await queryInterface.sequelize.query(`
        DROP TRIGGER IF EXISTS google_schedule_cursor_invalidate ON user_schedules;
        DROP TRIGGER IF EXISTS google_integration_cursor_invalidate ON "UserGoogleCalendarIntegrations";
        DROP FUNCTION IF EXISTS invalidate_google_schedule_cursor();
        DROP FUNCTION IF EXISTS invalidate_google_integration_cursors();
      `, { transaction });
    });
  }
};

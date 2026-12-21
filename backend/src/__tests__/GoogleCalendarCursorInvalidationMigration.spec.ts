const migration = require("../database/migrations/20261104140000-invalidate-google-calendar-schedule-cursors");

describe("Google Calendar cursor invalidation migration", () => {
  const transaction = { id: "migration" };
  const query = jest.fn();
  const qi: any = { sequelize: { getDialect: () => "postgres", query, transaction: jest.fn(fn => fn(transaction)) } };
  beforeEach(() => { query.mockReset().mockResolvedValue(undefined); qi.sequelize.transaction.mockClear(); });

  it("installs change-sensitive schedule and calendar triggers in one transaction", async () => {
    await migration.up(qi);
    const [sql, options] = query.mock.calls[0];
    expect(options).toEqual({ transaction });
    expect(sql).toContain("OLD.user_google_calendar_integration_id IS DISTINCT FROM NEW.user_google_calendar_integration_id");
    expect(sql).toContain('OLD."calendarId" IS DISTINCT FROM NEW."calendarId"');
    expect(sql).toContain('OLD."googleUserId" IS DISTINCT FROM NEW."googleUserId"');
    expect(sql).toContain('WHERE "scheduleId" = OLD.id');
    expect(sql).toContain('WHERE "integrationId" = OLD.id');
  });

  it("removes both triggers transactionally on rollback", async () => {
    await migration.down(qi);
    expect(query).toHaveBeenCalledWith(expect.stringContaining("DROP TRIGGER IF EXISTS google_schedule_cursor_invalidate"), { transaction });
    expect(query.mock.calls[0][0]).toContain("DROP TRIGGER IF EXISTS google_integration_cursor_invalidate");
  });

  it("propagates errors and refuses unsupported dialects", async () => {
    query.mockRejectedValueOnce(new Error("DDL failed"));
    await expect(migration.up(qi)).rejects.toThrow("DDL failed");
    const other = { sequelize: { getDialect: () => "sqlite" } };
    await expect(migration.up(other)).rejects.toThrow("requires PostgreSQL");
  });
});

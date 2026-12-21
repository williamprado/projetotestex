const migration = require("../database/migrations/20261104130000-create-google-calendar-schedule-cursors");

describe("Google Calendar schedule cursor migration", () => {
  const transaction = { id: "cursor-migration-transaction" };
  let committed: boolean;
  let rolledBack: boolean;
  let queryInterface: any;

  beforeEach(() => {
    committed = false;
    rolledBack = false;
    queryInterface = {
      createTable: jest.fn().mockResolvedValue(undefined),
      addIndex: jest.fn().mockResolvedValue(undefined),
      dropTable: jest.fn().mockResolvedValue(undefined),
      sequelize: {
        getDialect: jest.fn().mockReturnValue("postgres"),
        query: jest.fn().mockResolvedValue(undefined),
        transaction: jest.fn(async (run: (tx: typeof transaction) => Promise<void>) => {
          try {
            await run(transaction);
            committed = true;
          } catch (error) {
            rolledBack = true;
            throw error;
          }
        })
      }
    };
  });

  it("creates the table, indexes and PostgreSQL guard in one transaction", async () => {
    await migration.up(queryInterface);
    expect(queryInterface.sequelize.transaction).toHaveBeenCalledTimes(1);
    expect(queryInterface.createTable).toHaveBeenCalledWith("GoogleCalendarScheduleCursors", expect.any(Object), { transaction });
    expect(queryInterface.addIndex).toHaveBeenCalledTimes(2);
    expect(queryInterface.addIndex.mock.calls[0][2]).toEqual(expect.objectContaining({ transaction, unique: true }));
    expect(queryInterface.addIndex.mock.calls[1][2]).toEqual(expect.objectContaining({ transaction }));
    expect(queryInterface.sequelize.query).toHaveBeenCalledWith(expect.stringContaining("CREATE TRIGGER"), { transaction });
    expect(queryInterface.createTable.mock.invocationCallOrder[0]).toBeLessThan(queryInterface.addIndex.mock.invocationCallOrder[0]);
    expect(queryInterface.addIndex.mock.invocationCallOrder[1]).toBeLessThan(queryInterface.sequelize.query.mock.invocationCallOrder[0]);
    expect(committed).toBe(true);
    expect(rolledBack).toBe(false);
  });

  it("propagates an index failure and does not commit or install the guard", async () => {
    const failure = new Error("index creation failed");
    queryInterface.addIndex.mockRejectedValueOnce(failure);
    await expect(migration.up(queryInterface)).rejects.toBe(failure);
    expect(rolledBack).toBe(true);
    expect(committed).toBe(false);
    expect(queryInterface.sequelize.query).not.toHaveBeenCalled();
  });

  it("drops the table and guard in one transaction and propagates failures", async () => {
    await migration.down(queryInterface);
    expect(queryInterface.dropTable).toHaveBeenCalledWith("GoogleCalendarScheduleCursors", { transaction });
    expect(queryInterface.sequelize.query).toHaveBeenCalledWith(expect.stringContaining("DROP FUNCTION"), { transaction });
    expect(queryInterface.dropTable.mock.invocationCallOrder[0]).toBeLessThan(queryInterface.sequelize.query.mock.invocationCallOrder[0]);
    expect(committed).toBe(true);

    committed = false;
    const failure = new Error("drop failed");
    queryInterface.dropTable.mockRejectedValueOnce(failure);
    await expect(migration.down(queryInterface)).rejects.toBe(failure);
    expect(rolledBack).toBe(true);
    expect(committed).toBe(false);
  });
});

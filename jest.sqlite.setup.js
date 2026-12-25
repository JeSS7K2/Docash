/* eslint-env jest */
// Node >= 22.13. Watermelon conserva su dispatcher, migraciones, consultas y batch.
// Sustituimos solo el binding opcional better-sqlite3 por SQLite de Node en memoria.
jest.mock('@nozbe/watermelondb/adapters/sqlite/sqlite-node/Database', () => {
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  return class MemorySQLite {
    constructor() {
      this.unsafeDestroyEverything();
    }
    unsafeDestroyEverything() {
      this.db?.close();
      this.db = new DatabaseSync(':memory:');
    }
    get userVersion() {
      return this.queryRaw('PRAGMA user_version')[0].user_version;
    }
    set userVersion(version) {
      this.db.exec('PRAGMA user_version = ' + version);
    }
    executeStatements(sql) {
      this.db.exec(sql);
    }
    execute(sql, args = []) {
      this.db.prepare(sql).run(...args);
    }
    queryRaw(sql, args = []) {
      return this.db.prepare(sql).all(...args);
    }
    count(sql, args) {
      return this.queryRaw(sql, args)[0].count;
    }
    inTransaction(work) {
      this.db.exec('BEGIN');
      try {
        work();
        this.db.exec('COMMIT');
      } catch (error) {
        this.db.exec('ROLLBACK');
        throw error;
      }
    }
  };
});

jest.mock('./src/db/testDb', () => {
  const { databaseWithAdapter } = jest.requireActual('./src/db/testDb');
  const SQLiteAdapter = require('@nozbe/watermelondb/adapters/sqlite').default;
  const schema = require('./src/db/schema').default;
  return {
    databaseWithAdapter,
    createTestDatabase: (testSchema = schema) =>
      databaseWithAdapter(new SQLiteAdapter({ schema: testSchema })),
  };
});

jest.mock('@nozbe/watermelondb/adapters/sqlite/makeDispatcher', () =>
  jest.requireActual('@nozbe/watermelondb/adapters/sqlite/makeDispatcher/index.js'),
);

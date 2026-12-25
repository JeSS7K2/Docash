const base = require('./jest.config');

module.exports = {
  ...base,
  setupFiles: [...base.setupFiles, '<rootDir>/jest.sqlite.setup.js'],
  testMatch: ['**/__tests__/db/{analytics,backup,forecast,recurring,queries,reportCsv,migration,subscriptions}.test.ts', '**/__tests__/db/sqlite.integration.ts', '**/__tests__/cloud/sync.test.ts'],
};

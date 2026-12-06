// Server tests: run by `npm run test:server` on the Firestore emulator (scripts/test-server.mjs), not in CI.
const path = require('path');
const nextJest = require('next/jest');

const createJestConfig = nextJest({ dir: path.resolve(__dirname, '..') });

module.exports = createJestConfig({
  rootDir: path.resolve(__dirname, '..'),
  testEnvironment: 'node',
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/$1' },
  testMatch: ['<rootDir>/server/test/**/*.test.ts'],
  modulePathIgnorePatterns: ['<rootDir>/tmp/', '<rootDir>/server/dist/'],
});

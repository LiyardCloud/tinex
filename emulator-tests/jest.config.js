// Client SDK tests on the Firestore + Auth emulators: run by `npm run test:emu` (scripts/test-server.mjs), not in CI.
const path = require('path');
const nextJest = require('next/jest');

const root = path.resolve(__dirname, '..');
const createJestConfig = nextJest({ dir: root });

module.exports = createJestConfig({
  rootDir: root,
  testEnvironment: 'node',
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/$1' },
  testMatch: ['<rootDir>/emulator-tests/**/*.test.ts'],
  modulePathIgnorePatterns: ['<rootDir>/tmp/', '<rootDir>/server/dist/'],
  testTimeout: 30000,
});

/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testMatch: ['**/*.test.ts'],
  // Solver tests must run without the tsconfig `strict`/`exclude` quirks
  // (tsconfig.json excludes **/*.test.ts from `tsc` builds; ts-jest compiles
  // test files independently via this config, unaffected by that exclude).
  // The first test in a file pays the cold ts-jest compile of its router graph; under load (parallel
  // workers, --coverage) that can pass 5s. Generous so it only fails on a real hang.
  testTimeout: 30000,
  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/**/*.test.ts',
    '!src/**/*.d.ts',
    '!src/test-utils/**',
    '!src/**/migrations/**',
    '!src/**/scripts/**'
  ],
  coverageReporters: ['text-summary', 'lcov'],
  // Ratchet floors, a few points BELOW the measured baseline so CI fails on regressions, not today.
  // Measured 2026-12-03 (164 suites): global statements 24.72, branches 18.55, functions 31.13,
  // lines 24.44 (before the new auth/2FA/messaging/public-route tests: 23.44 / 17.59 / 30.32 / 23.00).
  // src/middlewares measured: lines 65.7, branches 62.4, functions 83.3 (security-critical: auth,
  // roles, rate limits, scope guards). Raise these as coverage grows; never lower them.
  coverageThreshold: {
    global: { statements: 21, branches: 15, functions: 28, lines: 21 },
    './src/middlewares/': { statements: 60, branches: 55, functions: 78, lines: 60 }
  },
  transform: {
    '^.+\\.ts$': ['ts-jest', {}]
  }
}

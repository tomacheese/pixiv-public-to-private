import path from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    setupFiles: ['test/setup.ts'],
    // Keep the logger hermetic: no Sentry reporting, no log files in the repository.
    env: {
      SENTRY_DSN: '',
      LOG_DIR: path.resolve('node_modules/.cache/test-logs'),
    },
    coverage: {
      provider: 'v8',
      include: ['src/**'],
      // Ratchet: a coverage regression fails CI.
      thresholds: { statements: 97, branches: 90, functions: 96, lines: 97 },
    },
  },
})

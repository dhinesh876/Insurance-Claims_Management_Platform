import { defineConfig } from 'vitest/config'

// Keep the test runner rooted in the backend workspace.
export default defineConfig({ test: { include: ['tests/{unit,integration}/**/*.test.ts'] } })

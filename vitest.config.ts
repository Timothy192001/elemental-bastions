import { defineConfig } from 'vitest/config'

// Vitest runs only `tests/**/*.vitest.ts`. Every `*.test.ts` in this repository is a plain node script (`npm test`) with no
// `describe` in it: Vitest's own default pattern would pick up hundreds of them and fail each one.
// This file is used in place of vite.config.ts, so a test run does not read the character export.
export default defineConfig({
  test: { include: ['tests/**/*.vitest.ts'], environment: 'node' },
})

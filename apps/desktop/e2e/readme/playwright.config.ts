import { defineConfig } from '@playwright/test'

/** `pnpm readme:shots`: rewrites `docs/screenshots/readme*` from the real app. Not part of the E2E suite. */
export default defineConfig({
  testDir: '.',
  outputDir: '../../test-results/readme',
  timeout: 240_000,
  expect: { timeout: 20_000 },
  workers: 1,
  retries: 0,
  reporter: [['list']],
})

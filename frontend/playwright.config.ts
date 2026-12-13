import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  outputDir: process.env.DIRECTOR_TEST_OUTPUT ?? join(tmpdir(), 'director-playwright-results'),
  use: {
    baseURL: process.env.DIRECTOR_TEST_URL ?? 'http://127.0.0.1:5173',
    launchOptions: { executablePath: process.env.DIRECTOR_CHROME },
  },
})

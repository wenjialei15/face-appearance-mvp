import { defineConfig } from '@playwright/test';

const port = Number(process.env.E2E_PORT ?? 4179);

export default defineConfig({
  testDir: './tests',
  globalSetup: './tests/serve.ts',
  timeout: 35_000,
  expect: { timeout: 12_000 },
  use: {
    baseURL: `http://localhost:${port}`,
    launchOptions: { executablePath: process.env.CHROME_PATH },
  },
});

import { defineConfig, devices } from '@playwright/test'

const PORT = 4179
/** Most tests start with the cookie question answered, as a returning visitor would. */
const answered = { cookies: [], origins: [{ origin: `http://localhost:${PORT}`, localStorage: [{ name: 'rc-analytics-consent', value: 'denied' }] }] }
export default defineConfig({
  testDir: 'e2e',
  timeout: 40_000,
  expect: { timeout: 12_000 },
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : 4,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'line',
  use: { baseURL: `http://localhost:${PORT}`, storageState: answered, trace: 'retain-on-failure', colorScheme: 'dark' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'ipad', use: { ...devices['iPad Pro 11 landscape'], deviceScaleFactor: 1 } },
    { name: 'phone', use: { ...devices['iPhone 15'], deviceScaleFactor: 1 }, grep: /@phone/ },
  ],
  webServer: {
    command: `vite build --outDir dist-e2e && vite preview --outDir dist-e2e --port ${PORT} --strictPort`,
    env: { VITE_DATA_DIR: '../fixtures/publish', VITE_EXPOSE_MAP: '1' },
    port: PORT,
    timeout: 60_000,
    reuseExistingServer: false,
  },
})

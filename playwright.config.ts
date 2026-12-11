import { defineConfig } from '@playwright/test'

// e2e проверяет собранную версию: npm run build && npm run e2e
export default defineConfig({
  testDir: 'e2e',
  timeout: 120_000,
  use: {
    baseURL: 'http://localhost:4179/',
    viewport: { width: 1366, height: 900 },
    locale: 'ru-RU',
  },
  webServer: {
    command: 'npx vite preview --port 4179 --strictPort',
    url: 'http://localhost:4179/',
    reuseExistingServer: false,
  },
})

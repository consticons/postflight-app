import { defineConfig } from '@playwright/test';

// The built app, served from a subfolder, because that is where it will live.
const url = 'http://localhost:4173/some/folder/';

export default defineConfig({
  testDir: 'tests/browser',
  workers: '100%',
  fullyParallel: true,
  // The whole story has pauses for the eye, and a full page picture can take two seconds without a graphics card.
  timeout: 60_000,
  expect: { timeout: 10_000 },
  forbidOnly: !!process.env.CI,
  use: { baseURL: url },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'phone', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
  webServer: {
    command: 'npm run build && npx vite preview --base /some/folder/ --port 4173 --strictPort',
    url,
    reuseExistingServer: false,
  },
});

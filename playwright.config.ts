import { defineConfig } from '@playwright/test';

// The built app, served from a subfolder, because that is where it will live.
const url = 'http://localhost:4173/some/folder/';
// Two previews of one project run side by side on their own ports and folders, hence --bypass-lock.
// The same app, connected to a Supabase that does not exist. The tests answer in its place (tests/browser/connected.ts).
// With TEST_SUPABASE_URL it is a real one, and accounts.spec.ts runs against that.
const connected = 'http://localhost:4174/some/folder/';
const { TEST_SUPABASE_URL = 'http://supabase.test', TEST_SUPABASE_KEY = 'sb_publishable_test' } = process.env;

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
  webServer: [{
    command: 'npm run build && npx vite preview --base /some/folder/ --port 4173 --strictPort --bypass-lock',
    url,
    reuseExistingServer: false,
  }, {
    command: 'npx vite build --outDir dist-connected && npx vite preview --outDir dist-connected --base /some/folder/ --port 4174 --strictPort --bypass-lock',
    env: { VITE_SUPABASE_URL: TEST_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY: TEST_SUPABASE_KEY },
    url: connected,
    reuseExistingServer: false,
  }],
});

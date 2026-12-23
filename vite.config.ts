import { defineConfig, loadEnv } from 'vite';

/** Everything that starts with VITE_ ends up in the browser. The secret key of Supabase must never get there. */
const refuseSecret = (key = ''): void => {
  let role: unknown;
  try { role = JSON.parse(Buffer.from(key.split('.')[1] ?? '', 'base64url').toString()).role; } catch { /* not one of the old keys */ }
  if (key.startsWith('sb_secret_') || role === 'service_role') {
    throw new Error('VITE_SUPABASE_PUBLISHABLE_KEY holds a secret key. Use the publishable one, and replace the secret key if it was ever published.');
  }
};

export default defineConfig(({ mode }) => {
  refuseSecret(loadEnv(mode, import.meta.dirname).VITE_SUPABASE_PUBLISHABLE_KEY);
  // Relative paths only: the app will live in a subfolder or on a subdomain.
  return { base: './' };
});

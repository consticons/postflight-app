import { createInterface } from 'node:readline/promises';
import { companies } from '../src/companies/index.ts';
import { checkAi } from './ai-run.ts';

/* `npm run check:ai` measures the uploaded function with the real AI. This costs money, so it asks first.
   `npm run check:ai -- support` takes the other company. */

for (const file of ['.env.local', '.env']) {
  try { process.loadEnvFile(file); } catch { /* not there */ }
}
const { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key } = process.env;
const [name = 'orders'] = process.argv.slice(2), choice = companies.find(one => one.name.toLowerCase() === name.toLowerCase());

const sure = async () => {
  if (!process.stdin.isTTY) {
    console.log('Bitte direkt in einem Terminal starten, damit niemand aus Versehen Geld ausgibt.');
    return false;
  }
  const line = createInterface({ input: process.stdin, output: process.stdout });
  try { return /^(j|ja)$/i.test((await line.question('Starten? Tippe j und Enter: ')).trim()); } finally { line.close(); }
};

if (!choice) {
  console.log(`Diese Firma gibt es nicht. Zur Wahl stehen: ${companies.map(one => one.name).join(', ')}.`);
  process.exitCode = 1;
} else if (!url || !key) {
  console.log('In der Datei .env fehlen VITE_SUPABASE_URL oder VITE_SUPABASE_PUBLISHABLE_KEY.');
  process.exitCode = 1;
} else if (!await checkAi({ url, key, choice, budget: 2, say: line => console.log(line), sure })) process.exitCode = 1;

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { build, type Rollup } from 'vite';

// Puts the whole app into one HTML file that opens with a double click: no server, no Node, no internet.
const root = join(import.meta.dirname, '..'), folder = join(root, 'dist-demo');
const dataUrl = (type: string, content: string | Uint8Array) => `data:${type};base64,${Buffer.from(content).toString('base64')}`;

// Without Supabase, whatever .env says: a file has no address a confirmation link could lead back to.
process.env.VITE_SUPABASE_URL = process.env.VITE_SUPABASE_PUBLISHABLE_KEY = '';
const { output } = await build({
  root,
  logLevel: 'warn',
  build: { write: false, rolldownOptions: { output: { codeSplitting: false } }, assetsInlineLimit: Infinity, cssCodeSplit: false, modulePreload: false },
}) as Rollup.RollupOutput;

/** The one file of this kind. A second one would be missing in the demo, so that is an error. */
function only(kind: string, fits: (file: Rollup.OutputAsset | Rollup.OutputChunk) => boolean): string {
  const [file, ...more] = output.filter(fits);
  if (!file || more.length) throw new Error(`Expected one ${kind}, found ${more.length + (file ? 1 : 0)}.`);
  return file.type === 'chunk' ? file.code : String(file.source);
}
const app = only('script', file => file.type === 'chunk');
const styles = only('stylesheet', file => file.fileName.endsWith('.css'));
const worker = only('worker', file => file.type === 'asset' && file.fileName.endsWith('.js'));
const logo = dataUrl('image/svg+xml', await readFile(join(root, 'public/logo.svg')));

/** Replaces and fails if there was nothing to replace. */
function swap(text: string, what: RegExp, by: string): string {
  if (!what.test(text)) throw new Error(`Not found: ${what}`);
  return text.replace(what, () => by);
}
// A page opened as a file may not load a second file as a worker.
const script = swap(app, /new URL\([^()]*networker[^()]*import\.meta\.url\)/, `new URL("${dataUrl('text/javascript', worker)}")`);
let page = await readFile(join(root, 'index.html'), 'utf8');
page = swap(page, /<script type="module"[^>]*><\/script>/, `<script type="module">${script.replaceAll('</script', '<\\/script')}</script>`);
page = swap(page, /<\/head>/, `<style>${styles}</style>\n</head>`);
page = swap(page, /\.\/logo\.svg/g, logo);

await mkdir(folder, { recursive: true });
await writeFile(join(folder, 'Postflight-Demo.html'), page);
console.log(`dist-demo/Postflight-Demo.html, ${Math.round(page.length / 1024)} KB. Open it with a double click.`);

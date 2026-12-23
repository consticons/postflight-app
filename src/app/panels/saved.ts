import { account } from '../../account/index.ts';
import { FullError, type Item, LargeError, RUNS, runs, store, type Store } from '../../storage/index.ts';
import { el } from '../dom.ts';
import { seal } from '../keep.ts';
import type { Story } from '../story.ts';
import { count } from '../text.ts';
import { button } from './panel.ts';

/** `runs/break/support/0a1b…` was saved on the screen `break/support`. */
const screenOf = (id: string): string => id.slice(RUNS.length, id.lastIndexOf('/'));

/** What the list calls a run: `Orders, quote changed, repaired`. */
export const runTitle = (company: string, { own, mistake, allRight, cause }: Pick<Story, 'own' | 'mistake' | 'allRight' | 'cause'>): string =>
  [company, own ? mistake ? `${mistake.step} changed` : 'no mistake' : 'example', allRight ? 'repaired' : cause ? 'cause found' : ''].filter(Boolean).join(', ');

/** Saves a copy of a visit. The visit goes on, the copy stays as it is. */
export const saveRun = async (screen: string, title: string, text: string): Promise<void> =>
  runs().put(`${RUNS}${screen}/${crypto.randomUUID()}`, await seal(text), title);

export const whySaveFailed = (error: unknown): string => error instanceof LargeError ? 'This run is too large for your account.' : error instanceof FullError
  ? 'Your account is full. Delete a saved run first.' : account?.user
    ? 'Not saved. Check your connection and try again.' : 'Not saved. This browser does not allow it.';

const when = (at: number): string => new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/**
 * The saved runs beside a company that has not run yet. A click opens a copy of the run, on the screen it was saved on.
 * `reopen` draws the current screen again. Empty until `refresh` is called, and hidden while there is nothing to say.
 */
export function savedRuns(current: string, reopen: () => void, signal: AbortSignal): { element: HTMLElement; refresh(): void } {
  const box = el('section', { class: 'saved', 'aria-label': 'Saved runs', hidden: true });
  let latest = 0, problem = '', asking: { id: string; what: 'open' | 'delete' | 'rename' } | undefined;

  /** Does something with a list that may be gone by the time it is done. */
  const attempt = async (work: () => Promise<void>, sorry: string) => {
    problem = '';
    try {
      await work();
    } catch (error) { problem = error instanceof FullError || error instanceof LargeError ? whySaveFailed(error) : sorry; }
    await draw();
  };

  const open = async (id: string, sure = false) => {
    const screen = screenOf(id);
    await attempt(async () => {
      const text = await runs().get(id);
      if (text === undefined) throw new Error('gone');
      if (!sure && await store.get(screen) !== undefined) {
        asking = { id, what: 'open' };
        return;
      }
      if (signal.aborted) return; // left meanwhile, perhaps to sign out
      asking = undefined;
      await store.put(screen, text);
      if (signal.aborted) return;
      if (screen === current) reopen();
      else location.hash = `#/${screen}`;
    }, 'This run could not be opened. Try again.');
  };

  const move = (from: Item[], to: Store) => attempt(async () => {
    let large: LargeError | undefined;
    for (const { id, title } of from.toReversed()) { // the oldest first, so that the order stays
      const text = await store.get(id);
      try {
        if (text !== undefined) await to.put(id, text, title);
      } catch (error) {
        if (!(error instanceof LargeError)) throw error;
        large = error; // it stays here, the others still go
        continue;
      }
      await store.remove(id);
    }
    if (large) throw large;
  }, 'Not everything could be moved. Try again.');

  const row = ({ id, title, at }: Item): HTMLElement => {
    if (asking?.id === id && asking.what === 'rename') {
      const name = el('input', { type: 'text', value: title, maxlength: 80, autocomplete: 'off', 'aria-label': 'Name' });
      const note = el('p', { class: 'error', role: 'alert' }), yes = el('button', { type: 'submit', class: 'btn' }, 'Rename');
      let busy = false;
      const close = () => {
        asking = undefined;
        problem = '';
        void draw();
      };
      const form = el('form', { class: 'sure', 'aria-label': `Rename ${title}` }, name, note, button('Cancel', close, 'quiet'), yes);
      form.addEventListener('keydown', event => { if (event.key === 'Escape') close(); });
      form.addEventListener('submit', async event => {
        event.preventDefault();
        const next = name.value.trim();
        note.textContent = next ? '' : 'A run needs a name.';
        if (!next) return name.focus();
        if (busy) return;
        busy = true;
        try { // what was typed stays there if it fails
          const place = runs(), text = next === title ? undefined : await place.get(id); // never into the place of whoever comes next
          if (signal.aborted) return; // left meanwhile, perhaps to sign out
          if (next !== title && text === undefined) throw new Error('gone');
          if (text !== undefined) await place.put(id, text, next);
          close();
        } catch {
          note.textContent = 'This run could not be renamed. Try again.';
          busy = false;
        }
      });
      return el('li', {}, form);
    }
    if (asking?.id === id) {
      const { what } = asking, no = button('Cancel', () => { asking = undefined; void draw(); }, 'quiet');
      const yes = what === 'open' ? button('Open it', () => open(id, true)) : button('Delete', () => {
        asking = undefined;
        return attempt(() => runs().remove(id), 'This run could not be deleted. Try again.');
      });
      return el('li', {}, el('div', { class: 'sure', role: 'group', 'aria-label': title },
        el('p', {}, what === 'open' ? 'Another run is still open there. This one takes its place.' : `Delete “${title}” for good?`), no, yes));
    }
    const main = el('button', { type: 'button', class: 'run' }, el('b', {}, title || 'Run'), el('span', { class: 'agent' }, when(at)));
    main.addEventListener('click', () => void open(id));
    const drop = el('button', { type: 'button', class: 'drop-it', 'aria-label': `Delete ${title}` }, 'Delete');
    drop.addEventListener('click', () => { asking = { id, what: 'delete' }; void draw(); });
    const rename = el('button', { type: 'button', class: 'drop-it', 'aria-label': `Rename ${title}` }, 'Rename');
    rename.addEventListener('click', () => { asking = { id, what: 'rename' }; void draw(); });
    return el('li', {}, main, rename, drop);
  };

  const draw = async (): Promise<void> => {
    const mine = ++latest, { user } = account ?? {};
    let all: Item[] = [], here: Item[] = [], sorry = '';
    try {
      all = await runs().list(RUNS);
    } catch { sorry = user ? 'Your saved runs could not be loaded.' : ''; } // the screen says already that this browser cannot save
    if (user) here = await store.list(RUNS).catch(() => []);
    if (mine !== latest || signal.aborted) return;
    const focused = box.contains(document.activeElement);
    box.hidden = !user && !all.length && !problem;
    box.replaceChildren(
      el('h2', {}, 'Saved runs'),
      el('p', {}, sorry ? '' : !all.length ? 'Nothing saved yet.' : user ? 'In your account.' : 'In this browser.'),
      ...[problem, sorry].filter(Boolean).map(text => el('p', { class: 'error', role: 'alert' }, text)),
      ...(sorry ? [button('Try again', () => void draw(), 'quiet')] : []),
      ...(all.length ? [el('ul', {}, ...all.map(row))] : []),
      ...(user && here.length && !sorry ? [button(`Move ${count(here.length, 'run')} from this browser to your account`, () => move(here, user.runs), 'quiet')] : []));
    if (focused) (box.querySelector<HTMLElement>('.sure input') ?? box.querySelector<HTMLElement>('.sure .btn') ?? box.querySelector<HTMLElement>('button'))?.focus();
  };
  const refresh = () => {
    asking = undefined;
    problem = '';
    void draw();
  };
  account?.watch(refresh, signal);
  return { element: box, refresh };
}

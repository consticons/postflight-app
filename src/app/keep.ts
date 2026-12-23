import { sha } from '../core/index.ts';
import { store } from '../storage/index.ts';

/** `sealed` is false if the text is not the one that was saved. */
export interface Kept { text: string; sealed: boolean }

/** One saved thing of a screen. */
export interface Keep {
  load(): Promise<Kept | undefined>;
  /** Settles once the text is written, or nothing can be written. It may never settle if the store does not answer. */
  save(text: string): Promise<unknown>;
  clear(): void;
}

/** A store that does not answer must not keep the screen empty. */
const PATIENCE = 3000;

/** A text behind its own hash. */
export const seal = async (text: string): Promise<string> => `${await sha(text)}\n${text}`;

/**
 * Saves in the background, each text behind its own hash. A browser that cannot save is no reason to stop: `onFail`
 * hears about it, and nothing is written any more, so that a save that could not be read is not overwritten.
 */
export function keep(id: string, onFail: () => void): Keep {
  let failed = false, cleared = 0, last: Promise<unknown> = Promise.resolve();
  const fail = () => { failed = true; onFail(); };
  /** One after the other, so that the latest text wins. */
  const then = (work: () => Promise<void>) => { last = last.then(() => (failed ? undefined : work())).catch(fail); };
  return {
    async load() {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('no answer')), PATIENCE); });
      try {
        const saved = await Promise.race([store.get(id), late]);
        if (saved === undefined) return undefined;
        const end = saved.indexOf('\n'), text = saved.slice(end + 1);
        return { text, sealed: saved.slice(0, Math.max(end, 0)) === await sha(text) };
      } catch {
        fail();
        return undefined;
      } finally { clearTimeout(timer); }
    },
    save(text) {
      const before = cleared;
      then(async () => {
        const sealed = await seal(text);
        if (before === cleared) await store.put(id, sealed);
      });
      return last;
    },
    /** At once, not after a save that is still under way. That one is dropped, or removed because it was there first. */
    clear() {
      cleared++;
      const removed = failed ? undefined : store.remove(id);
      removed?.catch(() => {}); // `then` hears about it
      then(async () => removed);
    },
  };
}

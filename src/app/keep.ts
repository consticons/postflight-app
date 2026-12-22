import { store } from '../storage/index.ts';

/** One saved thing of a screen. */
export interface Keep {
  load(): Promise<string | undefined>;
  save(text: string): void;
  clear(): void;
}

/** Saves in the background. A browser that cannot save is no reason to stop, `onFail` only hears about it. */
export function keep(id: string, onFail: () => void): Keep {
  return {
    load: () => store.get(id).catch(() => { onFail(); return undefined; }),
    save: text => { store.put(id, text).catch(onFail); },
    clear: () => { store.remove(id).catch(onFail); },
  };
}

import type { Item, Store } from './store.ts';

/** The texts, and beside them a title and a time for each. */
const TEXTS = 'saved', ABOUT = 'about';
type About = Omit<Item, 'id'>;

/**
 * A page that is left stops what it has not finished writing, `commit` or not. After "Start over" and a reload at once,
 * the old run would be back. So the time of a removal is noted in `localStorage` first, which is written at once, and
 * the next page finishes it. A browser without `localStorage` goes on without notes.
 */
function removals(name: string) {
  const start = `${name}/remove/`;
  const attempt = <T>(work: () => T, otherwise: T): T => { try { return work(); } catch { return otherwise; } };
  return {
    note: (id: string, at: number) => attempt(() => localStorage.setItem(start + id, String(at)), undefined),
    /** Takes a note away, unless a later removal has written its own meanwhile. */
    done: (id: string, at: number) => attempt(() => { if (localStorage.getItem(start + id) === String(at)) localStorage.removeItem(start + id); }, undefined),
    left: () => attempt(() => Object.keys(localStorage).filter(key => key.startsWith(start))
      .map(key => ({ id: key.slice(start.length), at: Number(localStorage.getItem(key)) })), []),
  };
}

/**
 * Removes what was there at this time. What another tab has saved since then stays. A time that has not come yet is
 * from a clock that was wrong, and says nothing.
 */
function removeUntil(texts: IDBObjectStore, table: IDBObjectStore, id: string, at: number): IDBRequest {
  const about: IDBRequest<About | undefined> = table.get(id);
  about.onsuccess = () => {
    if (about.result && about.result.at >= at && about.result.at < Date.now() + 1000) return;
    texts.delete(id);
    table.delete(id);
  };
  return about;
}

/** Keeps everything in this browser (IndexedDB). */
export function localStore(name = 'postflight'): Store {
  const removing = removals(name);
  let opening: Promise<IDBDatabase> | undefined, last = 0;

  const open = () => opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(name, 2);
    request.onupgradeneeded = () => {
      const { result: db } = request;
      for (const table of [TEXTS, ABOUT]) if (!db.objectStoreNames.contains(table)) db.createObjectStore(table);
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); opening = undefined; }; // a newer version of the app in another tab
      db.onclose = () => { opening = undefined; }; // the visitor cleared the data of the browser
      const left = removing.left();
      if (left.length) { // before anything else is asked for
        const work = db.transaction([TEXTS, ABOUT], 'readwrite'), texts = work.objectStore(TEXTS), table = work.objectStore(ABOUT);
        for (const { id, at } of left) {
          removeUntil(texts, table, id, at);
        }
        work.oncomplete = () => left.forEach(({ id, at }) => removing.done(id, at));
      }
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  }).catch(error => {
    opening = undefined;
    throw error;
  });

  /** Asks for several things at once and answers when all of it is really written. */
  const ask = async <T>(mode: IDBTransactionMode, requests: (texts: IDBObjectStore, about: IDBObjectStore) => IDBRequest[], answer: (results: any[]) => T, commit = false): Promise<T> => {
    const db = await open();
    return new Promise<T>((resolve, reject) => {
      const work = db.transaction([TEXTS, ABOUT], mode), all = requests(work.objectStore(TEXTS), work.objectStore(ABOUT));
      work.oncomplete = () => resolve(answer(all.map(request => request.result)));
      work.onabort = () => reject(work.error);
      if (commit) work.commit(); // at once, so that a reload right after a click undoes as little as possible
    });
  };

  /** Never twice the same, so that the order stays clear. */
  const now = () => last = Math.max(last + 1, Date.now());

  return {
    get: id => ask('readonly', texts => [texts.get(id)], ([text]) => text as string | undefined),
    put: (id, text, title = '') => {
      const about: About = { title, at: now() };
      return ask('readwrite', (texts, table) => [texts.put(text, id), table.put(about, id)], () => undefined, true);
    },
    remove: id => {
      const at = now();
      removing.note(id, at);
      return ask('readwrite', (texts, about) => [removeUntil(texts, about, id, at)], () => undefined).finally(() => removing.done(id, at));
    },
    list: (start = '') => ask('readonly', (texts, about) => [texts.getAllKeys(), about.getAllKeys(), about.getAll()], ([ids, keys, abouts]) => {
      const known = new Map((keys as string[]).map((id, i) => [id, abouts[i] as About]));
      return (ids as string[]).filter(id => id.startsWith(start))
        .map(id => ({ id, title: '', at: 0, ...known.get(id) }))
        .sort((a, b) => b.at - a.at);
    }),
  };
}

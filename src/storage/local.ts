import type { Item, Store } from './store.ts';

/** The texts, and beside them a title and a time for each. */
const TEXTS = 'saved', ABOUT = 'about';
type About = Omit<Item, 'id'>;

/** Keeps everything in this browser (IndexedDB). */
export function localStore(name = 'postflight'): Store {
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
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  }).catch(error => {
    opening = undefined;
    throw error;
  });

  /** Asks for several things at once and answers when all of it is really written. */
  const ask = async <T>(mode: IDBTransactionMode, requests: (texts: IDBObjectStore, about: IDBObjectStore) => IDBRequest[], answer: (results: any[]) => T): Promise<T> => {
    const db = await open();
    return new Promise<T>((resolve, reject) => {
      const work = db.transaction([TEXTS, ABOUT], mode), all = requests(work.objectStore(TEXTS), work.objectStore(ABOUT));
      work.oncomplete = () => resolve(answer(all.map(request => request.result)));
      work.onabort = () => reject(work.error);
      if (mode === 'readwrite') work.commit(); // at once, otherwise a reload right after a click would undo it
    });
  };

  return {
    get: id => ask('readonly', texts => [texts.get(id)], ([text]) => text as string | undefined),
    put: (id, text, title = '') => {
      last = Math.max(last + 1, Date.now()); // never twice the same, so that the order stays clear
      const about: About = { title, at: last };
      return ask('readwrite', (texts, table) => [texts.put(text, id), table.put(about, id)], () => undefined);
    },
    remove: id => ask('readwrite', (texts, about) => [texts.delete(id), about.delete(id)], () => undefined),
    list: (start = '') => ask('readonly', (texts, about) => [texts.getAllKeys(), about.getAllKeys(), about.getAll()], ([ids, keys, abouts]) => {
      const known = new Map((keys as string[]).map((id, i) => [id, abouts[i] as About]));
      return (ids as string[]).filter(id => id.startsWith(start))
        .map(id => ({ id, title: '', at: 0, ...known.get(id) }))
        .sort((a, b) => b.at - a.at);
    }),
  };
}

import type { Store } from './store.ts';

const TABLE = 'saved';

/** Keeps everything in this browser (IndexedDB). */
export function localStore(name = 'postflight'): Store {
  let opening: Promise<IDBDatabase> | undefined;

  const open = () => opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => { request.result.createObjectStore(TABLE); };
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

  /** Runs one request and answers once it is really written. */
  const ask = async <T>(mode: IDBTransactionMode, request: (table: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
    const db = await open();
    return new Promise<T>((resolve, reject) => {
      const work = db.transaction(TABLE, mode), answer = request(work.objectStore(TABLE));
      work.oncomplete = () => resolve(answer.result);
      work.onabort = () => reject(work.error);
      if (mode === 'readwrite') work.commit(); // at once, otherwise a reload right after a click would undo it
    });
  };

  return {
    get: id => ask<string | undefined>('readonly', table => table.get(id)),
    put: async (id, text) => { await ask('readwrite', table => table.put(text, id)); },
    remove: id => ask<undefined>('readwrite', table => table.delete(id)),
  };
}

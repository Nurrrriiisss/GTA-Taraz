// The player's own MP3s are kept in this browser, so they only have to be added once.
export interface SavedSong {
  id: number;
  name: string;
  file: Blob;
}
const STORE = 'songs';
function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('No storage'));
    const req = indexedDB.open('taraz_explorer_music', 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = tx.onerror = () => reject(tx.error ?? req.error);
    });
  } finally {
    db.close();
  }
}
export const listSongs = () => run<SavedSong[]>('readonly', (s) => s.getAll());
export const saveSong = (name: string, file: Blob) =>
  run<IDBValidKey>('readwrite', (s) => s.add({ name, file })).then(Number);
export const removeSong = (id: number) => run<undefined>('readwrite', (s) => s.delete(id));

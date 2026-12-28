/**
 * The browser's large store (IndexedDB) for the living world, which is too big for the small one in storage.ts.
 * Holds the last save and the one before it. Everything answers with null or false instead of an error.
 */
export interface Kept { text: string; /** For the menu, so that it need not open the whole world. */ era: number; minutes: number }
const NOW = 'world', BEFORE = 'world.before';
let db: Promise<IDBDatabase> | null = null;
const open = (): Promise<IDBDatabase> => (db ??= new Promise((done, fail) => { const r = indexedDB.open('fordhold', 1); r.onupgradeneeded = () => { r.result.createObjectStore('saves'); }; r.onsuccess = () => done(r.result); r.onerror = () => fail(r.error); }));
/** Runs `work` in one transaction. Either all of it is stored or nothing. */
async function within<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore, give: (v: T) => void) => void): Promise<T | null> {
  try { const d = await open(); return await new Promise<T | null>((done, fail) => { const t = d.transaction('saves', mode); let out: T | null = null; t.oncomplete = () => done(out); t.onerror = t.onabort = () => fail(t.error); work(t.objectStore('saves'), v => { out = v; }); }); } catch { db = null; return null; }
}
const isKept = (v: unknown): v is Kept => typeof (v as Kept | null)?.text === 'string';
/** The last save and the one before, newest first. */
export const worlds = async (): Promise<Kept[]> => (await within<Kept[]>('readonly', (s, give) => { const a = s.get(NOW), b = s.get(BEFORE); b.onsuccess = () => give([a.result, b.result].filter(isKept)); })) ?? [];
export const keepWorld = async (k: Kept): Promise<boolean> => (await within<boolean>('readwrite', (s, give) => { const a = s.get(NOW); a.onsuccess = () => { if (isKept(a.result)) s.put(a.result, BEFORE); s.put(k, NOW); give(true); }; })) ?? false;

import { EMPTY, shelve, swap, type Kept, type Shelf } from './worldCopy';

/**
 * The browser's large store (IndexedDB) for the living world, which is too big for the small one in storage.ts.
 * Which saves it holds is decided in worldCopy.ts. Everything answers with null instead of an error.
 */
const NOW = 'world', BEFORE = 'world.before', MID = 'world.mid', ASIDE = 'world.aside', SLOTS = [[NOW, 'now'], [MID, 'mid'], [BEFORE, 'before'], [ASIDE, 'aside']] as const;
let db: Promise<IDBDatabase> | null = null;
const open = (): Promise<IDBDatabase> => (db ??= new Promise((done, fail) => { const r = indexedDB.open('fordhold', 1); r.onupgradeneeded = () => { r.result.createObjectStore('saves'); }; r.onsuccess = () => done(r.result); r.onerror = () => fail(r.error); }));
/** Runs `work` in one transaction. Either all of it is stored or nothing. */
async function within<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore, give: (v: T) => void) => void): Promise<T | null> {
  try { const d = await open(); return await new Promise<T | null>((done, fail) => { const t = d.transaction('saves', mode); let out: T | null = null; t.oncomplete = () => done(out); t.onerror = t.onabort = () => fail(t.error); work(t.objectStore('saves'), v => { out = v; }); }); } catch { db = null; return null; }
}
const isKept = (v: unknown): Kept | null => (typeof (v as Kept | null)?.text === 'string' ? (v as Kept) : null);
/** Reads all saves, lets `change` rearrange them and stores what is different, in one go. */
const shelf = (mode: IDBTransactionMode, change: (s: Shelf) => Shelf): Promise<Shelf | null> => within<Shelf>(mode, (s, give) => {
  const a = s.get(NOW), m = s.get(MID), b = s.get(BEFORE), c = s.get(ASIDE);
  c.onsuccess = () => { const old: Shelf = { now: isKept(a.result), mid: isKept(m.result), before: isKept(b.result), aside: isKept(c.result) }, next = change(old); for (const [key, slot] of SLOTS) if (next[slot] !== old[slot]) { if (next[slot]) s.put(next[slot], key); else s.delete(key); } give(next); };
});
export const worlds = async (): Promise<Shelf> => (await shelf('readonly', s => s)) ?? EMPTY;
/** `other`: this is no continuation of the last save but a copy from outside. */
export const keepWorld = (k: Kept, other = false): Promise<Shelf | null> => shelf('readwrite', s => shelve(s, k, other));
/** For the moment the page closes: nothing can be read any more, so the shelf comes from memory and is written right away. */
export const keepAtOnce = async (old: Shelf, k: Kept): Promise<Shelf | null> => { const next = shelve(old, k); return within<Shelf>('readwrite', (s, give) => { for (const [key, slot] of SLOTS) if (next[slot] !== old[slot]) { if (next[slot]) s.put(next[slot], key); else s.delete(key); } s.transaction.commit?.(); give(next); }); };
export const swapWorld = (slot: 'before' | 'aside'): Promise<Shelf | null> => shelf('readwrite', s => swap(s, slot));

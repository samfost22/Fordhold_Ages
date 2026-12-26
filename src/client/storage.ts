/** Browser storage as JSON. Reading damaged data or a blocked store gives null instead of an error. */
export const read = (k: string): unknown => { try { return JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { return null; } };
export const write = (k: string, v: unknown): boolean => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
export const remove = (k: string): void => { try { localStorage.removeItem(k); } catch { /* storage blocked */ } };
/** Asks the browser not to clear this page's data when space runs low. It may say no, and nothing depends on it. */
export const persist = (): void => { try { void navigator.storage?.persist?.().catch(() => false); } catch { /* not offered here */ } };
/** The text itself, to tell damaged data from none at all. */
export const raw = (k: string): string | null => { try { return localStorage.getItem(k); } catch { return null; } };
export const keep = (k: string, text: string): void => { try { localStorage.setItem(k, text); } catch { /* storage full or blocked */ } };

/** Browser storage as JSON. Reading damaged data or a blocked store gives null instead of an error. */
export const read = (k: string): unknown => { try { return JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { return null; } };
export const write = (k: string, v: unknown): boolean => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
export const remove = (k: string): void => { try { localStorage.removeItem(k); } catch { /* storage blocked */ } };
/** The text itself, to tell damaged data from none at all. */
export const raw = (k: string): string | null => { try { return localStorage.getItem(k); } catch { return null; } };
export const keep = (k: string, text: string): void => { try { localStorage.setItem(k, text); } catch { /* storage full or blocked */ } };

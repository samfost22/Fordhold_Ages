import type { ResourceKind } from '../sim/types';

export const GLYPH: Record<ResourceKind, string> = {
  food: '<svg viewBox="0 0 20 20"><path d="M10 6q3-5 7-4-1 4-7 4" fill="#69ae5c"/><circle cx="7" cy="12" r="5" fill="#ef5a80"/><circle cx="14" cy="13" r="4.4" fill="#c42f55"/></svg>',
  wood: '<svg viewBox="0 0 20 20"><path d="M2 9l12-5 4 4-12 8z" fill="#a87a4c"/><circle cx="5" cy="12" r="4.4" fill="#ecd0a2"/><circle cx="5" cy="12" r="1.8" fill="#b98f5c"/></svg>',
  gold: '<svg viewBox="0 0 20 20"><path d="M3 14l3-6h8l3 6z" fill="#f0b92e"/><path d="M6 8h8l-2-3H8z" fill="#ffe39a"/></svg>',
  stone: '<svg viewBox="0 0 20 20"><path d="M2 15l3-9 6-3 6 5 1 8-8 2z" fill="#a9adb8"/><path d="M5 6l6-3 1 7-5 2z" fill="#d5d8df"/></svg>' };

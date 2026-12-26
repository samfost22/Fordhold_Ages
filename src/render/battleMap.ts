import { ONE, type PlayerId } from '../sim/types';
import { GAP } from '../sim/systems/blocks';
import { HEADINGS } from '../sim/math';
import type { Battlefield } from '../sim/battlefield';
import type { Pt } from './camera';
import { Pen } from './pen';
import { TEAMS } from './sprites';

const R = Math.SQRT1_2;
/** The field as the player sees it: tiles to the right of the middle and down from it. */
const flat = ([x, y]: readonly [number, number]): Pt => [(x - 31.5 - (y - 31.5)) * R, (x - 31.5 + y - 31.5) * R];

/** A plan of the field with both armies where they stand. Names go on the blocks of the chosen side. */
export function drawBattleMap(canvas: HTMLCanvasElement, f: Battlefield, side: PlayerId): void {
  const r = canvas.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); canvas.width = r.width * d; canvas.height = r.height * d;
  const g = canvas.getContext('2d')!, p = new Pen(g), pts = f.blocks.map(b => flat(b.at)), wide = Math.max(...pts.map(q => Math.abs(q[0]))) + 13, high = Math.max(...pts.map(q => Math.abs(q[1]))) + 9;
  const k = Math.min(r.width / (2 * wide), r.height / (2 * high)), to = (q: readonly [number, number]): Pt => [r.width / 2 + q[0] * k, r.height / 2 + q[1] * k];
  g.scale(d, d); g.lineJoin = 'round'; g.lineCap = 'round'; g.fillStyle = '#93b069'; g.fillRect(0, 0, r.width, r.height);
  for (let i = 0; i < 260; i++) { const x = (i * 7919) % r.width, y = (i * 104729) % r.height; p.line([[x, y], [x + 5, y - 2]], '#84a05c', 2); }
  const river = new Path2D(); for (const s of f.ground) if (s.kind === 'water') { const a = to(flat(s.from)), b = to(flat(s.to)), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = ((b[1] - a[1]) / l) * (s.wide / 2) * k, ny = ((a[0] - b[0]) / l) * (s.wide / 2) * k; river.moveTo(a[0] + nx, a[1] + ny); river.lineTo(b[0] + nx, b[1] + ny); river.lineTo(b[0] - nx, b[1] - ny); river.lineTo(a[0] - nx, a[1] - ny); river.closePath(); }
  for (const s of f.ground) {
    const a = to(flat(s.from)), b = to(flat(s.to));
    if (s.kind === 'water') { p.line([a, b], '#e3cf9b', (s.wide + 1.4) * k); p.line([a, b], '#3f7da3', s.wide * k); }
    else if (s.kind === 'ford') { g.save(); g.clip(river); g.lineCap = 'butt'; p.line([a, b], '#a9cdd6', s.wide * k); g.restore(); }
    else if (s.kind === 'trees') { const n = Math.max(3, Math.floor(Math.hypot(b[0] - a[0], b[1] - a[1]) / 13)); for (let i = 0; i <= n; i++) for (const o of [-1, 0, 1]) { const x = a[0] + ((b[0] - a[0]) * i) / n + o * 11, y = a[1] + ((b[1] - a[1]) * i) / n + ((i * 5 + o * 7) % 9); p.dot(x, y + 3, 8, '#3f5c34'); p.dot(x - 1, y, 7, '#5f8547'); } }
  }
  for (const b of f.blocks) {
    const t = TEAMS[b.owner], n = b.ranks.reduce((s, q) => s + q[1], 0), gap = (b.gap ?? GAP) / ONE, w = Math.max(8, Math.min(n, b.files) * gap * k), h = Math.max(9, Math.ceil(n / b.files) * gap * k), [x, y] = to(flat(b.at)), [hx, hy] = HEADINGS[b.heading]!, len = Math.hypot(hx, hy);
    // The front rank stands at the block's own point, the others behind it.
    g.save(); g.translate(x, y); g.rotate(Math.atan2((hx + hy) / len, (hx - hy) / len) + Math.PI / 2); g.lineWidth = 2;
    p.poly([[-w / 2 + 2, 3], [w / 2 + 2, 3], [w / 2 + 2, h + 3], [-w / 2 + 2, h + 3]], '#0000002e'); p.poly([[-w / 2, 0], [w / 2, 0], [w / 2, h], [-w / 2, h]], t.base, b.owner === side ? '#ffffff' : t.dark); p.poly([[-6, -3], [6, -3], [0, -11]], t.dark);
    if (b.gap) p.line([[-w / 2, h], [w / 2, 0]], t.light, 2); g.restore();
  }
  // Names last and outside the lines. Neighbors take turns in height, or they would run into each other. A narrow screen gets the numbers on the standards instead.
  const small = r.width < 700; g.font = '600 15px Barlow, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; const taken: [number, number, number][] = [];
  for (const [i, b] of f.blocks.filter(b => b.owner === side).entries()) {
    const name = small ? String(i + 1) : b.name;
    const n = b.ranks.reduce((s, q) => s + q[1], 0), [x0, y0] = to(flat(b.at)), out = b.owner ? -1 : 1, half = g.measureText(name).width / 2 + 6, x = Math.max(half + 2, Math.min(r.width - half - 2, x0)); let y = y0 + out * (Math.ceil(n / b.files) * ((b.gap ?? GAP) / ONE) * k + 14);
    while (taken.some(([tx, ty, th]) => Math.abs(tx - x) < th + half && Math.abs(ty - y) < 20)) y += out * 20; taken.push([x, y, half]);
    p.poly([[x - half, y - 10], [x + half, y - 10], [x + half, y + 10], [x - half, y + 10]], '#1c2338d9'); g.fillStyle = '#ffffff'; g.fillText(name, x, y + 1);
  }
}

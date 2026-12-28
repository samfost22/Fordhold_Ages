import { valueNoise } from '../sim/math';
import { Terrain, type World } from '../sim/types';
import { HX, HY, iso } from './camera';
import { Pen } from './pen';

/** Painted once per match. `flat` is the unskewed texture the minimap reuses. */
export interface Ground { image: HTMLCanvasElement; flat: HTMLCanvasElement; water: number[] }

/** Blurs the tile grid into continuous fields: how wet a point is (0.5 = shoreline), and how much of that is ford. */
function wetness(w: World): (x: number, y: number) => [number, number] {
  const N = w.size;
  const blur = (test: (t: number) => boolean): Float32Array => {
    const out = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let s = 0, k = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const a = Math.max(0, Math.min(N - 1, x + i)), b = Math.max(0, Math.min(N - 1, y + j)), g = (2 - Math.abs(i)) * (2 - Math.abs(j)); k += g; if (test(w.terrain[b * N + a]!)) s += g; } out[y * N + x] = s / k; }
    return out;
  };
  const wet = blur(t => t !== Terrain.Grass), ford = blur(t => t === Terrain.Ford);
  const at = (f: Float32Array, x: number, y: number): number => { const u = Math.max(0, Math.min(N - 1.001, x - 0.5)), v = Math.max(0, Math.min(N - 1.001, y - 0.5)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, o = j * N + i; return (f[o]! * (1 - a) + f[o + 1]! * a) * (1 - b) + (f[o + N]! * (1 - a) + f[o + N + 1]! * a) * b; };
  return (x, y) => { const v = at(wet, x, y); return [v, v > 0.02 ? at(ford, x, y) / v : 0]; };
}
export function paintGround(w: World): Ground {
  const N = w.size, Q = 8, W = N * Q, flat = document.createElement('canvas'); flat.width = flat.height = W;
  const g = flat.getContext('2d')!, im = g.createImageData(W, W), d = im.data, a = valueNoise(w.seed + 1), b = valueNoise(w.seed + 2), field = wetness(w);
  const cl = (v: number): number => Math.max(0, Math.min(1, v)), mix = (p: number[], q: number[], k: number): number[] => p.map((v, i) => v + (q[i]! - v) * k);
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
    const x = i / Q, y = j / Q, f = b(x * 2.5, y * 2.5), n = a(x / 7, y / 7) * 0.65 + a(x / 2, y / 2) * 0.35, [wet, ford] = field(x, y), r = 2.4 + (0.5 - wet) * 3.2 + (wet > 0 ? (f - 0.5) * 0.4 : 0);
    let c = mix([118, 168, 96], [158, 190, 104], cl((n - 0.3) * 2)); const dry = b(x / 9, y / 9); if (dry > 0.62) c = mix(c, [205, 187, 122], cl((dry - 0.62) * 5) * 0.7);
    if (r < 4) c = mix([228, 209, 160], c, cl((r - 2.7) / 1.3));
    if (r < 2.6) c = mix(mix([206, 210, 172], [140, 190, 190], cl((2.4 - r) / 2)), mix([92, 172, 200], [40, 104, 158], cl((2.6 - r) / 2)), cl((0.5 - ford) * 3 + 0.5 + (f - 0.5) * 0.5));
    // Nobody can walk on the outermost row in a town match, so it shows as dense scrub.
    if (!w.battle && r >= 2.6) { const rim = Math.min(x, y, N - x, N - y); if (rim < 1.3) c = mix(c, [58, 88, 66], cl((1.3 - rim + (f - 0.5) * 0.5) * 3) * 0.85); }
    const k = (j * W + i) * 4, s = (f - 0.5) * 12; d[k] = c[0]! + s; d[k + 1] = c[1]! + s; d[k + 2] = c[2]! + s; d[k + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  const image = document.createElement('canvas'); image.width = N * HX * 2; image.height = N * HY * 2; const c = image.getContext('2d')!, p = new Pen(c);
  c.setTransform(HX / Q, HY / Q, -HX / Q, HY / Q, N * HX, 0); c.drawImage(flat, 0, 0); c.setTransform(1, 0, 0, 1, N * HX, 0);
  let s = w.seed | 1; const rnd = (): number => { s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5; return (s >>> 0) / 4294967296; };
  for (let i = 0; i < 5000; i++) {
    const x = rnd() * N, y = rnd() * N, [v, ford] = field(x, y), [q, r] = iso(x, y), k = rnd();
    if (v < 0.02) { if (k < 0.8) { const col = k < 0.45 ? '#5f9a55' : '#c9d988'; p.line([[q - 2, r - 5], [q, r], [q + 3, r - 6]], col, 1.2); } else if (k < 0.93) p.dot(q, r, 1.7, ['#ffffff', '#f7b5c4', '#ffe08a'][i % 3]!); else { p.dot(q, r, 3, '#8f9092', 2); p.dot(q - 1, r - 1, 1.8, '#c0c1c2', 1.2); } }
    else if (v > 0.15 && v < 0.42 && ford < 0.1) { p.line([[q, r], [q - 1, r - 12]], '#7f9a50', 1.5); p.line([[q + 3, r], [q + 4, r - 15]], '#94a95b', 1.5); }
  }
  if (!w.battle) for (let side = 0; side < 4; side++) for (let i = 0; i < N * 2; i++) {
    const a = (i + rnd() * 0.8) / 2, b = 0.25 + rnd() * 0.5, x = side === 0 ? a : side === 1 ? b : side === 2 ? N - b : a, y = side === 0 ? b : side === 3 ? N - b : a, [v] = field(x, y), [q, r] = iso(x, y), size = 7 + rnd() * 5; if (v > 0.1) continue;
    p.dot(q, r, size, '#1b233a40', size * 0.5); p.dot(q, r - size * 0.6, size, i % 3 ? '#3c6a4c' : '#476f48', size * 0.75); p.dot(q - 2, r - size * 0.9, size * 0.55, i % 3 ? '#588a5a' : '#6d8f58', size * 0.4);
  }
  const water: number[] = []; for (let t = 0; t < N * N; t++) if (w.terrain[t] === Terrain.Water) water.push(t);
  return { image, flat, water };
}

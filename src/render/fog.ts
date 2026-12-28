import { Vis } from '../sim/types';
/** Rows eased in one picture. A larger map takes turns, with bigger steps to match. */
const ROWS = 128;
/** One texel per tile, scaled up with smoothing, eased so edges melt instead of popping. */
export class Fog {
  readonly canvas = document.createElement('canvas'); private readonly g; private readonly im; private readonly a: Float32Array; private band = 0;
  constructor(private readonly N: number) { this.a = new Float32Array(N * N).fill(1); this.canvas.width = this.canvas.height = N; this.g = this.canvas.getContext('2d')!; this.im = this.g.createImageData(N, N); for (let i = 0; i < N * N; i++) this.im.data.set([22, 27, 45, 255], i * 4); this.g.putImageData(this.im, 0, 0); }
  update(vis: Uint8Array): void {
    const { N, a, im } = this, bands = Math.ceil(N / ROWS), y0 = this.band * ROWS, y1 = Math.min(N, y0 + ROWS), ease = 1 - 0.85 ** bands; this.band = (this.band + 1) % bands;
    for (let i = y0 * N; i < y1 * N; i++) { const t = vis[i] === Vis.Visible ? 0 : vis[i] === Vis.Explored ? 0.48 : 1; a[i]! += (t - a[i]!) * ease; im.data[i * 4 + 3] = a[i]! * 255; }
    this.g.putImageData(im, 0, 0, 0, y0, N, y1 - y0);
  }
}

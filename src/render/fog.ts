import { Vis } from '../sim/types';
/** One texel per tile, scaled up with smoothing, eased so edges melt instead of popping. */
export class Fog {
  readonly canvas = document.createElement('canvas'); private readonly g; private readonly im; private readonly a: Float32Array;
  constructor(N: number) { this.a = new Float32Array(N * N).fill(1); this.canvas.width = this.canvas.height = N; this.g = this.canvas.getContext('2d')!; this.im = this.g.createImageData(N, N); for (let i = 0; i < N * N; i++) this.im.data.set([22, 27, 45, 255], i * 4); }
  update(vis: Uint8Array): void {
    for (let i = 0; i < vis.length; i++) { const t = vis[i] === Vis.Visible ? 0 : vis[i] === Vis.Explored ? 0.48 : 1; this.a[i]! += (t - this.a[i]!) * 0.15; this.im.data[i * 4 + 3] = this.a[i]! * 255; }
    this.g.putImageData(this.im, 0, 0);
  }
}

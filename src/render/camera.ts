export const HX = 32, HY = 16;
export type Pt = [number, number];
/** Tile coordinates (float) to flat isometric plane. */
export const iso = (x: number, y: number, z = 0): Pt => [(x - y) * HX, (x + y) * HY - z];

/** Calls `visit` for every tile of an N by N map that touches the window, back to front. */
export function tilesIn(N: number, l: number, t: number, r: number, b: number, visit: (tile: number, x: number, y: number) => void): void {
  const d0 = Math.floor(l / HX) - 1, d1 = Math.ceil(r / HX) + 1;
  for (let s = Math.max(0, Math.floor(t / HY) - 2); s <= Math.min(2 * N - 2, Math.ceil(b / HY)); s++) for (let d = Math.max(d0, -s, s - 2 * N + 2) + ((Math.max(d0, -s, s - 2 * N + 2) + s) & 1); d <= Math.min(d1, s, 2 * N - 2 - s); d += 2) { const x = (s + d) / 2, y = (s - d) / 2; visit(y * N + x, x, y); }
}
export class Camera {
  x = 0; y = 0; zoom = 1.2; /** Tiles along the edge of the map in view. */ size = 64; /** How far one may zoom out and in. */ least = 0.5; most = 2.4; width = 1; height = 1;
  lookAt(tx: number, ty: number): void { [this.x, this.y] = iso(tx, ty); this.clamp(); }
  clamp(): void { const N = this.size; this.x = Math.max(-N * HX, Math.min(N * HX, this.x)); this.y = Math.max(0, Math.min(N * HX, this.y)); }
  toPlane(sx: number, sy: number): Pt { return [(sx - this.width / 2) / this.zoom + this.x, (sy - this.height / 2) / this.zoom + this.y]; }
  toTile(sx: number, sy: number): Pt { const [a, b] = this.toPlane(sx, sy); return [(a / HX + b / HY) / 2, (b / HY - a / HX) / 2]; }
  toScreen(tx: number, ty: number, z = 0): Pt { const [a, b] = iso(tx, ty, z); return [(a - this.x) * this.zoom + this.width / 2, (b - this.y) * this.zoom + this.height / 2]; }
  zoomAt(f: number, sx: number, sy: number): void {
    const [a, b] = this.toPlane(sx, sy); this.zoom = Math.max(this.least, Math.min(this.most, this.zoom * f));
    this.x = a - (sx - this.width / 2) / this.zoom; this.y = b - (sy - this.height / 2) / this.zoom; this.clamp();
  }
}

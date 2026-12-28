/** Smallest first. Ties go to the lower number, so the order never depends on how the heap is built. */
export class Heap {
  private readonly key: number[] = []; private readonly item: number[] = [];
  get size(): number { return this.key.length; }
  clear(): void { this.key.length = this.item.length = 0; }
  push(f: number, t: number): void {
    const { key, item } = this; let k = key.length; key.push(f); item.push(t);
    while (k > 0) { const q = (k - 1) >> 1, g = key[q]!; if (!(f < g || (f === g && t < item[q]!))) break; key[k] = g; item[k] = item[q]!; k = q; }
    key[k] = f; item[k] = t;
  }
  pop(): number {
    const { key, item } = this, top = item[0]!, f = key.pop()!, t = item.pop()!, m = key.length;
    if (m > 0) {
      let k = 0;
      for (;;) { let c = 2 * k + 1; if (c >= m) break; if (c + 1 < m && (key[c + 1]! < key[c]! || (key[c + 1] === key[c] && item[c + 1]! < item[c]!))) c++; if (!(key[c]! < f || (key[c] === f && item[c]! < t))) break; key[k] = key[c]!; item[k] = item[c]!; k = c; }
      key[k] = f; item[k] = t;
    }
    return top;
  }
}

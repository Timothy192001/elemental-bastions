/** Uniform hash grid of circles on the XZ plane. */
export class CircleIndex {
  private readonly cell: number;
  private readonly cells = new Map<number, number[]>();
  private readonly data: number[] = [];
  private largest = 0;

  constructor(cell = 6) {
    this.cell = cell;
  }

  get size(): number {
    return this.data.length / 3;
  }

  insert(x: number, z: number, radius: number): void {
    const index = this.size;
    this.data.push(x, z, radius);
    this.largest = Math.max(this.largest, radius);
    const key = this.key(Math.floor(x / this.cell), Math.floor(z / this.cell));
    const bucket = this.cells.get(key);
    if (bucket) bucket.push(index);
    else this.cells.set(key, [index]);
  }

  /** True when any stored circle comes within `distance` of the point. */
  touches(x: number, z: number, distance: number): boolean {
    const reach = distance + this.largest;
    const c = this.cell;
    for (let j = Math.floor((z - reach) / c); j <= Math.floor((z + reach) / c); j++) {
      for (let i = Math.floor((x - reach) / c); i <= Math.floor((x + reach) / c); i++) {
        for (const k of this.cells.get(this.key(i, j)) ?? []) {
          const dx = this.data[k * 3] - x;
          const dz = this.data[k * 3 + 1] - z;
          const r = this.data[k * 3 + 2] + distance;
          if (dx * dx + dz * dz < r * r) return true;
        }
      }
    }
    return false;
  }

  private key(i: number, j: number): number {
    return (i + 0x100000) * 0x200000 + (j + 0x100000);
  }
}

import { BufferAttribute, BufferGeometry, Matrix3, Matrix4, Vector3 } from 'three';
import { clamp } from './noise.ts';

export type Rgb = readonly [number, number, number];
export type ColorFn = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => Rgb;

export const WHITE: Rgb = [1, 1, 1];

/** Growable indexed mesh: position, normal, uv and linear vertex colour. */
export class MeshData {
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  readonly uvs: number[] = [];
  readonly colors: number[] = [];
  readonly indices: number[] = [];

  get vertexCount(): number {
    return this.positions.length / 3;
  }

  get triangleCount(): number {
    return this.indices.length / 3;
  }

  vertex(
    x: number, y: number, z: number,
    nx: number, ny: number, nz: number,
    u: number, v: number, color: Rgb = WHITE,
  ): number {
    this.positions.push(x, y, z);
    this.normals.push(nx, ny, nz);
    this.uvs.push(u, v);
    this.colors.push(color[0], color[1], color[2]);
    return this.vertexCount - 1;
  }

  triangle(a: number, b: number, c: number): void {
    this.indices.push(a, b, c);
  }

  /** Append another mesh, transformed. `tint` multiplies its vertex colours. */
  append(other: MeshData, matrix: Matrix4 = new Matrix4(), tint: Rgb = WHITE): void {
    const base = this.vertexCount;
    const normalMatrix = new Matrix3().getNormalMatrix(matrix);
    const p = new Vector3();
    const n = new Vector3();
    for (let i = 0; i < other.vertexCount; i++) {
      p.fromArray(other.positions, i * 3).applyMatrix4(matrix);
      n.fromArray(other.normals, i * 3).applyMatrix3(normalMatrix).normalize();
      this.positions.push(p.x, p.y, p.z);
      this.normals.push(n.x, n.y, n.z);
      this.uvs.push(other.uvs[i * 2], other.uvs[i * 2 + 1]);
      for (let k = 0; k < 3; k++) this.colors.push(other.colors[i * 3 + k] * tint[k]);
    }
    for (const index of other.indices) this.indices.push(base + index);
  }

  /** Multiply colours by a function of position, e.g. moss or contact shading. */
  shade(fn: ColorFn): this {
    const { positions: p, normals: n, colors: c } = this;
    for (let i = 0; i < p.length; i += 3) {
      const m = fn(p[i], p[i + 1], p[i + 2], n[i], n[i + 1], n[i + 2]);
      for (let k = 0; k < 3; k++) c[i + k] *= m[k];
    }
    return this;
  }

  toGeometry(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.positions), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.normals), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uvs), 2));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.colors), 3));
    const Index = this.vertexCount > 65535 ? Uint32Array : Uint16Array;
    g.setIndex(new BufferAttribute(new Index(this.indices), 1));
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

/** Welded positions and triangles, before normals and UVs exist. */
export interface Shell {
  positions: number[];
  indices: number[];
}

/**
 * Turn a welded shell into a shaded mesh. Edges sharper than `creaseDegrees`
 * stay hard, which is what keeps stone and timber silhouettes crisp. UVs are
 * box-projected in metres divided by `tile`, so texel density is constant.
 */
export function shadeShell(shell: Shell, creaseDegrees: number, tile: number, uvOffset: readonly [number, number] = [0, 0]): MeshData {
  const { positions: p, indices: idx } = shell;
  const faceCount = idx.length / 3;
  const area = new Float64Array(faceCount * 3);
  const unit = new Float64Array(faceCount * 3);
  const facesOf: number[][] = Array.from({ length: p.length / 3 }, () => []);
  for (let f = 0; f < faceCount; f++) {
    const [a, b, c] = [idx[f * 3] * 3, idx[f * 3 + 1] * 3, idx[f * 3 + 2] * 3];
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const len = Math.hypot(n[0], n[1], n[2]);
    if (len < 1e-10) continue; // collapsed sliver: drop it
    for (let k = 0; k < 3; k++) {
      area[f * 3 + k] = n[k];
      unit[f * 3 + k] = n[k] / len;
      facesOf[idx[f * 3 + k]].push(f);
    }
  }
  const cos = Math.cos((creaseDegrees * Math.PI) / 180);
  const out = new MeshData();
  const seen = new Map<string, number>();
  for (let f = 0; f < faceCount; f++) {
    const fx = unit[f * 3], fy = unit[f * 3 + 1], fz = unit[f * 3 + 2];
    if (fx === 0 && fy === 0 && fz === 0) continue;
    const ax = Math.abs(fx), ay = Math.abs(fy), az = Math.abs(fz);
    const axis = ay >= ax && ay >= az ? 1 : ax >= az ? 0 : 2;
    const corners = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      const vi = idx[f * 3 + k];
      let nx = 0, ny = 0, nz = 0;
      for (const g of facesOf[vi]) {
        if (fx * unit[g * 3] + fy * unit[g * 3 + 1] + fz * unit[g * 3 + 2] < cos) continue;
        nx += area[g * 3];
        ny += area[g * 3 + 1];
        nz += area[g * 3 + 2];
      }
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;
      const key = `${vi},${axis},${Math.round(nx * 64)},${Math.round(ny * 64)},${Math.round(nz * 64)}`;
      let index = seen.get(key);
      if (index === undefined) {
        const x = p[vi * 3], y = p[vi * 3 + 1], z = p[vi * 3 + 2];
        const u = (axis === 0 ? z : x) / tile + uvOffset[0];
        const v = (axis === 1 ? z : y) / tile + uvOffset[1];
        index = out.vertex(x, y, z, nx, ny, nz, u, v);
        seen.set(key, index);
      }
      corners[k] = index;
    }
    out.triangle(corners[0], corners[1], corners[2]);
  }
  return out;
}

/** Unit icosphere, welded, with `detail` extra subdivisions per edge. */
export function icosphere(detail: number): Shell {
  const t = (1 + Math.sqrt(5)) / 2;
  const v = [
    [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t],
    [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
  ];
  const faces = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2],
    [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5],
    [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];
  const positions: number[] = [];
  const indices: number[] = [];
  const seen = new Map<string, number>();
  const n = detail + 1;
  const point = (f: number[], i: number, j: number): number => {
    const w = [n - i - j, i, j];
    const q = [0, 1, 2].map((k) => (v[f[0]][k] * w[0] + v[f[1]][k] * w[1] + v[f[2]][k] * w[2]) / n);
    const len = Math.hypot(q[0], q[1], q[2]);
    const key = q.map((c) => Math.round((c / len) * 1e5)).join();
    let index = seen.get(key);
    if (index === undefined) {
      index = positions.length / 3;
      positions.push(q[0] / len, q[1] / len, q[2] / len);
      seen.set(key, index);
    }
    return index;
  };
  for (const f of faces) {
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n - i; j++) {
        indices.push(point(f, i, j), point(f, i + 1, j), point(f, i, j + 1));
        if (j < n - i - 1) indices.push(point(f, i + 1, j), point(f, i + 1, j + 1), point(f, i, j + 1));
      }
    }
  }
  return { positions, indices };
}

/** Welded box with `segments` cuts per edge, centred on the origin. */
export function boxShell(sx: number, sy: number, sz: number, segments: number, radius: number): Shell {
  const positions: number[] = [];
  const indices: number[] = [];
  const seen = new Map<string, number>();
  const half = [sx / 2, sy / 2, sz / 2];
  // Put the outer cuts on the bevel line so the flats stay flat.
  const cut = (i: number, h: number): number => {
    if (i === 0) return -h;
    if (i === segments) return h;
    const inner = h - radius;
    return segments === 2 ? 0 : -inner + (2 * inner * (i - 1)) / (segments - 2);
  };
  const point = (g: number[]): number => {
    const key = g.join();
    const known = seen.get(key);
    if (known !== undefined) return known;
    const q = g.map((i, k) => cut(i, half[k]));
    if (radius > 0) {
      const core = q.map((c, k) => clamp(c, -(half[k] - radius), half[k] - radius));
      const d = q.map((c, k) => c - core[k]);
      const len = Math.hypot(d[0], d[1], d[2]);
      if (len > 1e-9) for (let k = 0; k < 3; k++) q[k] = core[k] + (d[k] / len) * radius;
    }
    const index = positions.length / 3;
    positions.push(q[0], q[1], q[2]);
    seen.set(key, index);
    return index;
  };
  for (let axis = 0; axis < 3; axis++) {
    const u = (axis + 1) % 3;
    const v = (axis + 2) % 3;
    for (const side of [0, segments]) {
      for (let i = 0; i < segments; i++) {
        for (let j = 0; j < segments; j++) {
          const at = (a: number, b: number): number => {
            const g = [0, 0, 0];
            g[axis] = side;
            g[u] = a;
            g[v] = b;
            return point(g);
          };
          const q = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
          if (side === 0) q.reverse();
          indices.push(q[0], q[1], q[2], q[0], q[2], q[3]);
        }
      }
    }
  }
  return { positions, indices };
}

export interface TubeOptions {
  sides: number;
  /** Texture repeats around the trunk. Kept whole so the seam is invisible. */
  uRepeat?: number;
  /** Metres of length per texture repeat. */
  vTile?: number;
  /** Per-vertex radius multiplier, for flutes, flares and knots. */
  profile?: (ring: number, angle: number) => number;
  capEnd?: boolean;
  capStart?: boolean;
  color?: Rgb;
}

/** Sweep a circle along `path`. Bark V runs along the length. */
export function addTube(out: MeshData, path: Vector3[], radii: number[], options: TubeOptions): void {
  const { sides, uRepeat = 1, vTile = 1, profile, color = WHITE } = options;
  const tangent = new Vector3();
  const normal = new Vector3();
  const binormal = new Vector3();
  const radial = new Vector3();
  const rings: number[] = [];
  const base = new Vector3();
  let length = 0;
  const directionAt = (r: number, target: Vector3): Vector3 =>
    target.subVectors(path[Math.min(r + 1, path.length - 1)], path[Math.max(r - 1, 0)]).normalize();
  directionAt(0, tangent);
  normal.set(Math.abs(tangent.x) > 0.8 ? 0 : 1, 0, Math.abs(tangent.x) > 0.8 ? 1 : 0);
  for (let r = 0; r < path.length; r++) {
    directionAt(r, tangent);
    normal.addScaledVector(tangent, -normal.dot(tangent)).normalize();
    binormal.crossVectors(tangent, normal);
    if (r > 0) length += path[r].distanceTo(path[r - 1]);
    const slope = (radii[Math.max(r - 1, 0)] - radii[Math.min(r + 1, path.length - 1)]) /
      Math.max(1e-4, path[Math.min(r + 1, path.length - 1)].distanceTo(path[Math.max(r - 1, 0)]));
    rings.push(out.vertexCount);
    for (let s = 0; s <= sides; s++) {
      const angle = ((s % sides) / sides) * Math.PI * 2;
      radial.copy(normal).multiplyScalar(Math.cos(angle)).addScaledVector(binormal, Math.sin(angle));
      const radius = radii[r] * (profile ? profile(r, angle) : 1);
      base.copy(path[r]).addScaledVector(radial, radius);
      radial.addScaledVector(tangent, clamp(slope, -1, 1)).normalize();
      out.vertex(base.x, base.y, base.z, radial.x, radial.y, radial.z, (s / sides) * uRepeat, length / vTile, color);
    }
  }
  for (let r = 0; r + 1 < rings.length; r++) {
    for (let s = 0; s < sides; s++) {
      const a = rings[r] + s;
      const b = rings[r + 1] + s;
      out.triangle(a, a + 1, b + 1);
      out.triangle(a, b + 1, b);
    }
  }
  const cap = (r: number, sign: number): void => {
    directionAt(r, tangent).multiplyScalar(sign);
    const center = out.vertex(path[r].x, path[r].y, path[r].z, tangent.x, tangent.y, tangent.z, 0.5, 0.5, color);
    const first = out.vertexCount;
    for (let s = 0; s < sides; s++) {
      const src = (rings[r] + s) * 3;
      const angle = (s / sides) * Math.PI * 2;
      out.vertex(
        out.positions[src], out.positions[src + 1], out.positions[src + 2],
        tangent.x, tangent.y, tangent.z, 0.5 + Math.cos(angle) * 0.2, 0.5 + Math.sin(angle) * 0.2, color,
      );
    }
    for (let s = 0; s < sides; s++) {
      const a = first + s;
      const b = first + ((s + 1) % sides);
      if (sign > 0) out.triangle(center, a, b);
      else out.triangle(center, b, a);
    }
  };
  if (options.capStart) cap(0, -1);
  if (options.capEnd) cap(path.length - 1, 1);
}

import type { HeightmapData, RectBounds, Vec3 } from './types.ts'

/** Anything with x, y, z that can be written to: a THREE.Vector3 or a plain object. */
export interface MutableVec3 {
  x: number
  y: number
  z: number
}

const STEPS = 65535

/** Ground heights on a grid. Queries never allocate (pass a target to `normalAt`) and cost the same anywhere. */
export class Heightfield implements RectBounds {
  readonly minX: number
  readonly maxX: number
  readonly minZ: number
  readonly maxZ: number
  readonly columns: number
  readonly rows: number
  /** Row by row from (minX, minZ), x fastest. */
  readonly heights: Float32Array
  readonly cellX: number
  readonly cellZ: number

  constructor(bounds: RectBounds, columns: number, rows: number, heights: Float32Array) {
    if (columns < 2 || rows < 2 || heights.length !== columns * rows) {
      throw new Error(`Map Forge: a ${columns} x ${rows} heightmap needs ${columns * rows} heights, got ${heights.length}`)
    }
    this.minX = bounds.minX
    this.maxX = bounds.maxX
    this.minZ = bounds.minZ
    this.maxZ = bounds.maxZ
    this.columns = columns
    this.rows = rows
    this.heights = heights
    this.cellX = (bounds.maxX - bounds.minX) / (columns - 1)
    this.cellZ = (bounds.maxZ - bounds.minZ) / (rows - 1)
  }

  /** Bake a height function. */
  static sample(bounds: RectBounds, columns: number, rows: number, heightAt: (x: number, z: number) => number): Heightfield {
    const heights = new Float32Array(columns * rows)
    for (let row = 0; row < rows; row++) {
      const z = bounds.minZ + ((bounds.maxZ - bounds.minZ) * row) / (rows - 1)
      for (let column = 0; column < columns; column++) {
        const x = bounds.minX + ((bounds.maxX - bounds.minX) * column) / (columns - 1)
        heights[row * columns + column] = heightAt(x, z)
      }
    }
    return new Heightfield(bounds, columns, rows, heights)
  }

  static decode(data: HeightmapData): Heightfield {
    const bytes = base64ToBytes(data.data)
    const count = data.columns * data.rows
    if (bytes.length !== count * 2) {
      throw new Error(`Map Forge: heightmap data is ${bytes.length} bytes, expected ${count * 2}`)
    }
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const heights = new Float32Array(count)
    const step = (data.maxHeight - data.minHeight) / STEPS
    for (let i = 0; i < count; i++) heights[i] = data.minHeight + view.getUint16(i * 2, true) * step
    return new Heightfield(data, data.columns, data.rows, heights)
  }

  encode(): HeightmapData {
    const { min, max } = this.range()
    const bytes = new Uint8Array(this.heights.length * 2)
    const view = new DataView(bytes.buffer)
    const scale = max > min ? STEPS / (max - min) : 0
    for (let i = 0; i < this.heights.length; i++) view.setUint16(i * 2, Math.round((this.heights[i] - min) * scale), true)
    return {
      minX: this.minX,
      maxX: this.maxX,
      minZ: this.minZ,
      maxZ: this.maxZ,
      columns: this.columns,
      rows: this.rows,
      minHeight: min,
      maxHeight: max,
      encoding: 'uint16-base64',
      data: bytesToBase64(bytes),
    }
  }

  range(): { min: number; max: number } {
    let min = Infinity
    let max = -Infinity
    for (const h of this.heights) {
      if (h < min) min = h
      if (h > max) max = h
    }
    return { min, max }
  }

  /** Height of the drawn ground at (x, z). Past the edge it is the height at the edge. */
  heightAt(x: number, z: number): number {
    const gx = clamp((x - this.minX) / this.cellX, 0, this.columns - 1)
    const gz = clamp((z - this.minZ) / this.cellZ, 0, this.rows - 1)
    const column = Math.min(Math.floor(gx), this.columns - 2)
    const row = Math.min(Math.floor(gz), this.rows - 2)
    const fx = gx - column
    const fz = gz - row
    const h = this.heights
    const i = row * this.columns + column
    const right = h[i + 1]
    const below = h[i + this.columns]
    if (fx + fz <= 1) return h[i] + (right - h[i]) * fx + (below - h[i]) * fz
    const corner = h[i + this.columns + 1]
    return corner + (below - corner) * (1 - fx) + (right - corner) * (1 - fz)
  }

  /**
   * Unit normal of the ground at (x, z), written into `target`. By default it is the exact normal of the triangle
   * there; `smooth` blends between grid points instead, so feet and bodies do not snap when they cross an edge.
   */
  normalAt<T extends MutableVec3>(x: number, z: number, target: T, smooth = false): T {
    const gx = clamp((x - this.minX) / this.cellX, 0, this.columns - 1)
    const gz = clamp((z - this.minZ) / this.cellZ, 0, this.rows - 1)
    const column = Math.min(Math.floor(gx), this.columns - 2)
    const row = Math.min(Math.floor(gz), this.rows - 2)
    const fx = gx - column
    const fz = gz - row
    let slopeX: number
    let slopeZ: number
    if (smooth) {
      const top = 1 - fz
      const left = 1 - fx
      slopeX =
        (this.gridSlopeX(column, row) * left + this.gridSlopeX(column + 1, row) * fx) * top +
        (this.gridSlopeX(column, row + 1) * left + this.gridSlopeX(column + 1, row + 1) * fx) * fz
      slopeZ =
        (this.gridSlopeZ(column, row) * left + this.gridSlopeZ(column + 1, row) * fx) * top +
        (this.gridSlopeZ(column, row + 1) * left + this.gridSlopeZ(column + 1, row + 1) * fx) * fz
    } else {
      const h = this.heights
      const i = row * this.columns + column
      const right = h[i + 1]
      const below = h[i + this.columns]
      if (fx + fz <= 1) {
        slopeX = (right - h[i]) / this.cellX
        slopeZ = (below - h[i]) / this.cellZ
      } else {
        const corner = h[i + this.columns + 1]
        slopeX = (corner - below) / this.cellX
        slopeZ = (corner - right) / this.cellZ
      }
    }
    const scale = 1 / Math.hypot(slopeX, 1, slopeZ)
    target.x = -slopeX * scale
    target.y = scale
    target.z = -slopeZ * scale
    return target
  }

  /** Steepness at (x, z) in radians: 0 is flat. */
  slopeAt(x: number, z: number): number {
    return Math.acos(clamp(this.normalAt(x, z, scratch).y, -1, 1))
  }

  contains(x: number, z: number): boolean {
    return x >= this.minX && x <= this.maxX && z >= this.minZ && z <= this.maxZ
  }

  /** (x, z) put on the ground. */
  ground(x: number, z: number): Vec3 {
    return [x, this.heightAt(x, z), z]
  }

  private gridSlopeX(column: number, row: number): number {
    const a = Math.max(0, column - 1)
    const b = Math.min(this.columns - 1, column + 1)
    const i = row * this.columns
    return (this.heights[i + b] - this.heights[i + a]) / ((b - a) * this.cellX)
  }

  private gridSlopeZ(column: number, row: number): number {
    const a = Math.max(0, row - 1)
    const b = Math.min(this.rows - 1, row + 1)
    return (this.heights[b * this.columns + column] - this.heights[a * this.columns + column]) / ((b - a) * this.cellZ)
  }
}

const scratch: MutableVec3 = { x: 0, y: 1, z: 0 }

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function bytesToBase64(bytes: Uint8Array): string {
  let text = ''
  // in pieces: String.fromCharCode takes only so many arguments
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(text)
}

function base64ToBytes(base64: string): Uint8Array {
  const text = atob(base64)
  const bytes = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i)
  return bytes
}

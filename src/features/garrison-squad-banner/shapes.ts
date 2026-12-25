// The three meshes' geometry and their one material. A vertex knows where it lies in the first squad's part of the picture
// and how far the next squad's part is (`aCell`); an instance knows whose it is and where its wave stands (`aSquad`).
import * as THREE from 'three'
import { ATLAS, PLAIN, type Plain } from './paint.ts'

const { width: W, height: H, banner: B, shield: S, dyes: D } = ATLAS

/** A standard: its pole's height, the bar, and the cloth (m). */
export const STANDARD = { height: 4.1, bar: 3.8, width: 1.08, length: 2.16, out: 0.08 } as const

class Heap {
  private readonly pos: number[] = []
  private readonly nor: number[] = []
  private readonly uv: number[] = []
  private readonly cell: number[] = []
  private readonly cloth: number[] = []
  private readonly index: number[] = []

  private vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, px: number, py: number, dx: number, dy: number, across = 0, down = 0, moves = 0): void {
    this.pos.push(x, y, z)
    this.nor.push(nx, ny, nz)
    // (v = 0 is the bottom of a canvas)
    this.uv.push(px / W, 1 - py / H)
    this.cell.push(dx / W, -dy / H)
    this.cloth.push(across, down, moves)
  }

  /** Something in one plain dye. */
  plain(g: THREE.BufferGeometry, dye: Plain): this {
    const from = this.pos.length / 3
    const p = g.getAttribute('position')
    const n = g.getAttribute('normal')
    for (let i = 0; i < p.count; i++) this.vertex(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), D.x + (PLAIN.indexOf(dye) + 0.5) * D.w, D.y + D.h / 2, 0, D.h)
    if (g.index) for (const i of g.index.array) this.index.push(from + i)
    else for (let i = 0; i < p.count; i++) this.index.push(from + i)
    g.dispose()
    return this
  }

  /** The waving cloth, hung from y, facing +z. */
  hang(y: number, z: number, wide: number, long: number, cols: number, rows: number): this {
    const from = this.pos.length / 3
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      const [u, d] = [i / cols, j / rows]
      this.vertex((u - 0.5) * wide, y - d * long, z, 0, 0, 1, B.x + u * B.w, B.y + d * B.h, B.step, 0, u, d, 1)
    }
    return this.grid(from, cols, rows)
  }

  /** A shield 1 wide and 1.2 high about the origin, bulging to +z. */
  shield(at: THREE.Matrix4, cols: number, rows: number): this {
    const from = this.pos.length / 3
    const p = new THREE.Vector3()
    const n = new THREE.Vector3()
    const turn = new THREE.Matrix3().getNormalMatrix(at)
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      const [u, d] = [i / cols, j / rows]
      const [x, y] = [u - 0.5, (0.5 - d) * 1.2]
      p.set(x, y, 0.16 - 0.52 * x * x - 0.13 * y * y).applyMatrix4(at)
      n.set(1.04 * x, 0.26 * y, 1).applyMatrix3(turn).normalize()
      this.vertex(p.x, p.y, p.z, n.x, n.y, n.z, S.x + u * S.w, S.y + d * S.h, 0, S.step)
    }
    return this.grid(from, cols, rows)
  }

  private grid(from: number, cols: number, rows: number): this {
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const a = from + j * (cols + 1) + i
      const b = a + cols + 1
      this.index.push(a, b, b + 1, a, b + 1, a + 1)
    }
    return this
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.setAttribute('aCell', new THREE.Float32BufferAttribute(this.cell, 2))
    g.setAttribute('aCloth', new THREE.Float32BufferAttribute(this.cloth, 3))
    g.setIndex(this.index)
    return g
  }
}

/** The standard on its foot, facing +z; also carried, smaller, on a soldier's back. */
export function standardGeometry(fine: boolean): THREE.BufferGeometry {
  const { height, bar, width, length, out } = STANDARD
  return new Heap()
    .hang(bar - 0.02, out, width, length, fine ? 6 : 4, fine ? 12 : 8)
    .plain(new THREE.CylinderGeometry(0.035, 0.05, height, 6, 1).translate(0, height / 2, 0), 'wood')
    .plain(new THREE.CylinderGeometry(0.03, 0.03, width + 0.2, 6, 1).rotateZ(Math.PI / 2).translate(0, bar, out / 2), 'wood')
    .plain(new THREE.OctahedronGeometry(0.12).scale(0.7, 1.35, 0.7).translate(0, height + 0.1, 0), 'trim')
    .build()
}

export const shieldGeometry = (fine: boolean): THREE.BufferGeometry => new Heap().shield(new THREE.Matrix4(), fine ? 8 : 6, fine ? 8 : 6).build()

/** What a soldier of the wall's garrison wears over the armour of `wall-defense` (its measures: feet at 0, facing +z). */
export function trimGeometry(): THREE.BufferGeometry {
  // a panel that hangs a little out from the body, from (y0, z0) to (y1, z1)
  const panel = (wide: number, y0: number, z0: number, y1: number, z1: number): THREE.BufferGeometry => {
    const g = new THREE.PlaneGeometry(wide, y0 - y1, 1, 1)
    const p = g.getAttribute('position')
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i), p.getY(i) > 0 ? y0 : y1, p.getY(i) > 0 ? z0 : z1)
    if (z0 < 0) g.index!.array.reverse()
    g.computeVertexNormals()
    return g
  }
  const h = new Heap()
    // helm crest, belt
    .plain(new THREE.BoxGeometry(0.036, 0.17, 0.27).translate(0, 1.875, -0.03), 'trim')
    .plain(new THREE.CylinderGeometry(0.176, 0.182, 0.075, 12, 1, true).scale(1, 1, 0.78).translate(0, 1.07, 0), 'trim')
    // the cape, and the tabard in front, each with its hem
    .plain(panel(0.46, 1.5, -0.165, 0.68, -0.31), 'cape')
    .plain(panel(0.462, 0.75, -0.302, 0.66, -0.318), 'trim')
    .plain(panel(0.21, 1.36, 0.165, 0.66, 0.235), 'field')
    .plain(panel(0.212, 0.72, 0.232, 0.64, 0.242), 'trim')
  // a band over each shoulder
  for (const s of [-1, 1]) h.plain(new THREE.TorusGeometry(0.103, 0.017, 5, 10, Math.PI).rotateY(Math.PI / 2).scale(1, 0.84, 1.05).translate(s * 0.235, 1.45, 0), 'trim')
  return h.build()
}

// ---------- the material ----------

const CLOTH = /* glsl */ `
attribute vec2 aSquad;
attribute vec2 aCell;
attribute vec3 aCloth; // across, down, and 0 for what does not wave
uniform float uTime;
vec3 ebqOut(vec3 c, float phase) { // out, and its slope across and down
  float w1 = uTime * 2.2 - c.y * 4.2 + c.x * 1.4 + phase;
  float w2 = uTime * 3.6 - c.y * 7.5 - c.x * 2.1 + phase * 1.7;
  float k = 0.3 * (0.75 + 0.25 * sin(uTime * 0.43 + phase * 0.3)) * c.z;
  float e = pow(c.y, 1.4);
  float s = 0.5 + 0.32 * sin(w1) + 0.18 * sin(w2);
  float c1 = 0.32 * cos(w1), c2 = 0.18 * cos(w2);
  return k * vec3(e * s, e * (c1 * 1.4 - c2 * 2.1), 1.4 * pow(c.y, 0.4) * s - e * (c1 * 4.2 + c2 * 7.5));
}
`

/** A standard material, so the city's sun, night, shadows and fog hold for it. One program for all three meshes. */
export function squadMaterial(map: THREE.Texture, time: THREE.IUniform<number>): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ name: 'garrison-squad', map, roughness: 0.74, metalness: 0.06, side: THREE.DoubleSide, alphaTest: 0.5 })
  material.onBeforeCompile = (s) => {
    s.uniforms.uTime = time
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${CLOTH}`)
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n vMapUv += aCell * aSquad.x;')
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        vec3 ebqO = ebqOut(aCloth, aSquad.y);
        if (aCloth.z > 0.5) objectNormal = normalize(vec3(-ebqO.y / ${STANDARD.width.toFixed(2)}, ebqO.z / ${STANDARD.length.toFixed(2)}, 1.0));`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.z += ebqO.x;')
  }
  material.customProgramCacheKey = () => 'eb-garrison-squad'
  return material
}

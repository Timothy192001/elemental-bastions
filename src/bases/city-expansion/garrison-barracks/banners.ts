// The banners on their poles and the colours nailed up in the armory: four squads' cloth in one picture, one draw for all.
import * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import { BANNER_ASPECT, paintBanner } from './colors.ts'
import { joined, placed, pole, turned } from './pieces.ts'
import { RACK } from './yard-set.ts'
import { YARD, type Place } from './plan.ts'
import { SQUAD_KINDS, type BannerDesign } from './rules.ts'
import type { Surfaces } from './surfaces.ts'

const N = SQUAD_KINDS.length
const CLOTH = { w: 0.92, top: 2.98, pole: 3.3, plaque: 0.5, planted: 0.45 } as const

export class Banners {
  readonly group = new THREE.Group()
  private readonly cloth: THREE.InstancedMesh
  private readonly poles: THREE.InstancedMesh
  private readonly material: THREE.MeshStandardMaterial
  private readonly depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide })
  private readonly color: THREE.DataTexture
  private readonly normal: THREE.DataTexture
  private readonly clock = { value: 0 }
  private readonly cell: number
  private readonly painted: string[] = []
  private readonly spots: { at: (Place & { y: number }) | null; to: (Place & { y: number }) | null; up: number }[] = SQUAD_KINDS.map(() => ({ at: null, to: null, up: 0 }))
  private readonly m = new THREE.Matrix4()
  private readonly faction: FactionId

  constructor(faction: FactionId, surfaces: Surfaces, cell: number) {
    this.faction = faction
    this.cell = cell
    this.group.name = 'garrison-banners'
    const w = cell * N
    const h = cell * BANNER_ASPECT
    const texture = (srgb: boolean): THREE.DataTexture => {
      const t = new THREE.DataTexture(new Uint8Array(w * h * 4), w, h)
      t.magFilter = THREE.LinearFilter
      t.minFilter = THREE.LinearMipmapLinearFilter
      t.generateMipmaps = true
      t.anisotropy = 4
      if (srgb) t.colorSpace = THREE.SRGBColorSpace
      return t
    }
    this.color = texture(true)
    this.normal = texture(false)
    this.material = new THREE.MeshStandardMaterial({ map: this.color, normalMap: this.normal, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.9, side: THREE.DoubleSide, alphaTest: 0.5, name: 'garrison-banner' })
    flies(this.material, this.clock)

    // the cloth hangs in folds from its bar, deeper toward the hem
    const g = new THREE.PlaneGeometry(CLOTH.w, CLOTH.w * BANNER_ASPECT, 12, 16).translate(0, -CLOTH.w, 0)
    const pos = g.getAttribute('position')
    const uv = g.getAttribute('uv')
    for (let i = 0; i < pos.count; i++) {
      const down = 1 - uv.getY(i)
      pos.setZ(i, (Math.sin(uv.getX(i) * 15 + down * 1.3) * 0.028 + Math.sin(uv.getX(i) * 6.2 + 1) * 0.03) * down ** 0.6)
    }
    g.computeVertexNormals()
    g.setAttribute('aCell', new THREE.InstancedBufferAttribute(Float32Array.from({ length: N * 2 }, (_, i) => i % N), 1))
    g.setAttribute('aFree', new THREE.InstancedBufferAttribute(Float32Array.from({ length: N * 2 }, (_, i) => (i < N ? 1 : 0)), 1))
    this.cloth = new THREE.InstancedMesh(g, this.material, N * 2)
    this.cloth.name = 'garrison-banner-cloth'
    this.cloth.castShadow = this.cloth.receiveShadow = true
    this.cloth.customDepthMaterial = this.depth
    this.cloth.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 2, 0), 20)

    const bar = CLOTH.top + 0.02
    const p = joined([
      pole(0.026, CLOTH.pole, 9, 0.02).toNonIndexed(),
      new THREE.CylinderGeometry(0.014, 0.014, CLOTH.w + 0.12, 7).rotateZ(Math.PI / 2).translate(0, bar, 0.09).toNonIndexed(),
      new THREE.CylinderGeometry(0.012, 0.012, 0.1, 6).rotateX(Math.PI / 2).translate(0, bar, 0.05).toNonIndexed(),
      turned([[0.001, 0.2], [0.03, 0.1], [0.014, 0.04], [0.032, 0.02], [0.028, 0], [0.001, -0.01]], 9).translate(0, CLOTH.pole, 0).toNonIndexed(),
      // a stone to stand in
      turned([[0.24, 0], [0.23, 0.12], [0.16, 0.17], [0.05, 0.2]], 10).toNonIndexed(),
    ])
    p.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(p.getAttribute('position').count * 3).fill(0.72), 3))
    this.poles = new THREE.InstancedMesh(p, surfaces.materials.timber, N)
    this.poles.name = 'garrison-banner-poles'
    this.poles.castShadow = this.poles.receiveShadow = true
    this.poles.boundingSphere = this.cloth.boundingSphere
    this.group.add(this.cloth, this.poles)

    const k = CLOTH.plaque / CLOTH.w
    YARD.armory.bays.forEach((z, i) => {
      this.m.copy(placed(RACK.plaque.x + 0.012, RACK.plaque.y + 0.1, z + RACK.plaque.z, 0, Math.PI / 2)).scale(new THREE.Vector3(k, k * 0.72, 0.1))
      this.cloth.setMatrixAt(N + i, this.m)
    })
    for (let i = 0; i < N; i++) this.place(i)
  }

  /** Paint a kind's cloth; does nothing while the design is the same. */
  paint(i: number, d: BannerDesign): void {
    const key = JSON.stringify(d)
    if (this.painted[i] === key) return
    this.painted[i] = key
    const { cell } = this
    const { color, normal, height } = paintBanner(d, this.faction, cell)
    for (const [t, from] of [[this.color, color], [this.normal, normal]] as const) {
      const to = t.image.data as Uint8Array
      for (let y = 0; y < height; y++) to.set(from.subarray(y * cell * 4, (y + 1) * cell * 4), (y * cell * N + i * cell) * 4)
      t.needsUpdate = true
    }
  }

  /** Where a kind's banner should stand; it is struck there and set up again here. Null: nobody to stand under it. */
  plant(i: number, spot: (Place & { y: number }) | null, now = false): void {
    const s = this.spots[i]
    if (now) {
      s.at = s.to = spot
      s.up = spot ? 1 : 0
      this.place(i)
      return
    }
    s.to = spot
  }

  update(dt: number, clock: number): void {
    this.clock.value = clock
    this.spots.forEach((s, i) => {
      const same = s.at === s.to || (!!s.at && !!s.to && s.at.x === s.to.x && s.at.z === s.to.z)
      if (same && s.up === (s.to ? 1 : 0)) return
      if (!same) {
        s.up = Math.max(0, s.up - dt / CLOTH.planted)
        if (s.up === 0) s.at = s.to
      } else s.up = Math.min(1, s.up + dt / CLOTH.planted)
      this.place(i)
    })
  }

  private place(i: number): void {
    const { at, up } = this.spots[i]
    // (lowered, not shrunk: the pole goes down behind the squad and comes up again at the new post)
    const k = at ? up * up * (3 - 2 * up) : 0
    if (!at || k <= 0) this.m.makeScale(0, 0, 0)
    else this.m.makeRotationY(at.yaw).multiply(new THREE.Matrix4().makeRotationX((1 - k) * -1.45)).setPosition(at.x, at.y, at.z)
    this.poles.setMatrixAt(i, this.m)
    this.m.multiply(new THREE.Matrix4().makeTranslation(0, CLOTH.top, 0.105))
    this.cloth.setMatrixAt(i, this.m)
    this.poles.instanceMatrix.needsUpdate = this.cloth.instanceMatrix.needsUpdate = true
  }

  get triangles(): number {
    return (this.cloth.geometry.index!.count / 3) * N * 2 + (this.poles.geometry.getAttribute('position').count / 3) * N
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const m of [this.cloth, this.poles]) {
      m.geometry.dispose()
      m.dispose()
    }
    this.material.dispose()
    this.depth.dispose()
    this.color.dispose()
    this.normal.dispose()
  }
}

/** Each instance shows its own part of the picture; free cloth moves more the further down. */
function flies(m: THREE.Material, clock: { value: number }): void {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uBannerClock = clock
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aCell;\nattribute float aFree;\nuniform float uBannerClock;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>
  {
    float bU = (aCell + clamp(uv.x, 0.004, 0.996)) / ${N.toFixed(1)};
    vMapUv = vec2(bU, uv.y);
    vNormalMapUv = vec2(bU, uv.y);
  }`)
      .replace('#include <begin_vertex>', `vec3 transformed = vec3(position);
  {
    float bLow = 1.0 - uv.y;
    float bAt = uBannerClock * 1.6 + aCell * 1.9;
    float bWave = sin(bAt - uv.y * 5.0 + uv.x * 1.5) * 0.6 + sin(bAt * 0.43 + uv.x * 2.4) * 0.4;
    transformed.z += (0.05 + bWave * 0.15) * bLow * bLow * aFree;
  }`)
  }
  m.customProgramCacheKey = () => 'garrison-banner'
}

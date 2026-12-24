// Puts a planned Flame city together: one instanced mesh per kind of piece, in named groups that can be hidden or moved.
import * as THREE from 'three'
import { makeRng } from '../../core/index.ts'
import * as geo from './geometry.ts'
import { makeFlameMaterials, type FlameMaterialOverrides, type FlameMaterials } from './materials.ts'
import { planFlameCity, type FlameCityConfig, type FlameCityPlan, type Place } from './plan.ts'

export const PART_IDS = ['ramparts', 'channels', 'ironwork', 'banners', 'smokestacks', 'atmosphere'] as const
export type PartId = (typeof PART_IDS)[number]

export interface FlameCitySkin {
  /** The whole city round its own origin, the gate toward +z. Move or turn it freely. */
  group: THREE.Group
  /** Its modules. Hide `ramparts` where another module draws the walls. */
  parts: Readonly<Record<PartId, THREE.Group>>
  materials: FlameMaterials
  /** For parts from other modules: see `applyFlameOverrides`. */
  materialOverrides: FlameMaterialOverrides
  /** Where everything stands: colliders, spots for lights, smoke. */
  plan: FlameCityPlan
  stats: { drawCalls: number; triangles: number }
  /** Every frame, with the seconds since the last one. */
  update(dt: number): void
  /** Takes the city out of its scene and frees everything it made. */
  dispose(): void
}

const isTouch = (): boolean => typeof globalThis.matchMedia === 'function' && globalThis.matchMedia('(pointer: coarse)').matches

/** The clock starts over after this long, so a phone's shader numbers stay exact. */
const CLOCK_LOOP = 3600

export function buildFlameCitySkin(config: FlameCityConfig): FlameCitySkin {
  const plan = planFlameCity({ ...config, detail: config.detail ?? (isTouch() ? 'lite' : 'full') })
  const { pieces, look, theme } = plan
  const lite = plan.config.detail === 'lite'
  const seed = plan.config.seed
  const asked = config.textureSize ?? (lite ? 256 : 512)
  const size = 2 ** Math.round(Math.log2(Math.min(1024, Math.max(32, Number.isFinite(asked) ? asked : 256))))
  const mats = makeFlameMaterials(theme, seed, size)
  const rnd = makeRng(seed + 977)

  const group = new THREE.Group()
  group.name = 'flame-city-skin'
  const parts = Object.fromEntries(
    PART_IDS.map((id) => {
      const g = new THREE.Group()
      g.name = `flame-${id}`
      group.add(g)
      return [id, g]
    }),
  ) as Record<PartId, THREE.Group>
  const stats = { drawCalls: 0, triangles: 0 }
  const made = new Set<THREE.BufferGeometry>()
  const instanced: THREE.InstancedMesh[] = []

  const count = (g: THREE.BufferGeometry, n: number): void => {
    made.add(g)
    stats.drawCalls++
    stats.triangles += ((g.index ? g.index.count : g.getAttribute('position').count) / 3) * n
  }
  const M = new THREE.Matrix4()
  const Q = new THREE.Quaternion()
  const E = new THREE.Euler(0, 0, 0, 'YXZ')
  const V = new THREE.Vector3()
  const S = new THREE.Vector3()
  const C = new THREE.Color()
  const many = (part: PartId, name: string, g: THREE.BufferGeometry, mat: THREE.Material, at: readonly Place[], shadow = true, tinted = true): THREE.InstancedMesh | null => {
    if (at.length === 0) {
      g.dispose()
      return null
    }
    const mesh = new THREE.InstancedMesh(g, mat, at.length)
    mesh.name = `flame-${name}`
    at.forEach((p, i) => {
      mesh.setMatrixAt(i, M.compose(V.set(p.x, p.y, p.z), Q.setFromEuler(E.set(p.rx, p.yaw, p.rz)), S.set(p.sx, p.sy, p.sz)))
      if (tinted) mesh.setColorAt(i, C.setRGB(p.tint, p.tint, p.tint))
    })
    mesh.castShadow = shadow
    mesh.receiveShadow = shadow
    mesh.computeBoundingSphere()
    parts[part].add(mesh)
    instanced.push(mesh)
    count(g, at.length)
    return mesh
  }
  const one = (part: PartId, name: string, g: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh => {
    const mesh = new THREE.Mesh(g, mat)
    mesh.name = `flame-${name}`
    mesh.receiveShadow = true
    parts[part].add(mesh)
    count(g, 1)
    return mesh
  }

  const H = look.wallHeight
  many('ramparts', 'wall', geo.wallGeometry(H, look.moat), mats.masonry, pieces.wall)
  many('ramparts', 'merlon', geo.merlonGeometry(lite), mats.masonry, pieces.merlon)
  many('ramparts', 'tower', geo.drumGeometry(H, look.moat), mats.masonry, pieces.drum)
  const arch = one('ramparts', 'arch', geo.archGeometry(H), mats.masonry)
  arch.position.z = plan.config.halfDepth + 1.5
  arch.castShadow = true
  many('ramparts', 'column', geo.columnGeometry(seed + 5), mats.basalt, pieces.column)
  many('ramparts', 'blade-a', geo.bladeGeometry(seed + 11), mats.obsidian, pieces.bladeA)
  many('ramparts', 'blade-b', geo.bladeGeometry(seed + 23), mats.obsidian, pieces.bladeB)

  one('channels', 'lava', geo.poolsGeometry(plan.lava), mats.lava).receiveShadow = false
  one('channels', 'paving', geo.poolsGeometry([plan.paving], 'paver'), mats.paver)
  many('channels', 'kerb', geo.kerbGeometry(seed + 31, lite), mats.masonry, pieces.kerb)
  many('channels', 'grate', geo.grateGeometry(lite), mats.iron, pieces.grate, false)
  many('channels', 'spout', geo.spoutGeometry(), mats.iron, pieces.spout)
  many('channels', 'lavafall', geo.fallGeometry(lite), mats.lava, pieces.spout, false)

  many('ironwork', 'pike', geo.pikeGeometry(lite), mats.iron, pieces.pike)
  many('ironwork', 'band', geo.bandGeometry(lite), mats.iron, pieces.band, false)
  many('ironwork', 'brazier', geo.brazierGeometry(lite), mats.iron, pieces.brazier)
  many('ironwork', 'coals', geo.coalsGeometry(seed + 41), mats.lava, pieces.brazier, false)

  many('banners', 'silk', geo.bannerGeometry(lite), mats.banner, pieces.banner)
  many('banners', 'rod', geo.rodGeometry(lite), mats.iron, pieces.banner, false)

  many('smokestacks', 'stack-stone', geo.stackStoneGeometry(look.stackHeight, lite), mats.masonry, pieces.stack)
  many('smokestacks', 'stack-iron', geo.stackIronGeometry(look.stackHeight, lite), mats.iron, pieces.stack)
  many('smokestacks', 'stack-fire', geo.stackGlowGeometry(look.stackHeight), mats.lava, pieces.stack, false)

  const seeds = (n: number): THREE.InstancedBufferAttribute => new THREE.InstancedBufferAttribute(Float32Array.from({ length: n * 4 }, rnd), 4)
  const flat = (p: { x: number; y: number; z: number }, sx = 1): Place => ({ ...p, yaw: 0, rx: 0, rz: 0, sx, sy: sx, sz: sx, tint: 1 })

  const fire = new THREE.PlaneGeometry(1, 1)
  fire.translate(0, 0.5, 0)
  fire.setAttribute('aSeed', seeds(pieces.brazier.length))
  many('atmosphere', 'fire', fire, mats.flame, pieces.brazier.map((b) => flat({ x: b.x, y: b.y + 1.2 * b.sy, z: b.z }, 1.5 * b.sy)), false, false)

  const pool = new THREE.PlaneGeometry(1, 1)
  pool.rotateX(-Math.PI / 2)
  many('atmosphere', 'halo', pool, mats.halo, pieces.glow, false)

  const perStack = theme.cinders > 0 ? Math.round((lite ? 9 : 16) * Math.min(1, 0.5 + theme.cinders * 0.5)) : 0
  if (perStack > 0) {
    const g = new THREE.PlaneGeometry(1, 1)
    const n = perStack * plan.smoke.length
    const s = seeds(n)
    // Evenly spaced in time, so a column never breaks.
    for (let i = 0; i < n; i++) s.setX(i, ((i % perStack) + s.getX(i) * 0.5) / perStack)
    g.setAttribute('aSeed', s)
    const mesh = many('atmosphere', 'smoke', g, mats.smoke, Array.from({ length: n }, (_, i) => flat(plan.smoke[Math.floor(i / perStack)])), false, false)
    if (mesh?.boundingSphere) mesh.boundingSphere.radius += 32
    if (mesh) mesh.renderOrder = 1
  }

  const cinders = Math.round((lite ? 260 : 700) * theme.cinders * (0.4 + plan.config.tier * 0.15))
  if (cinders > 0) {
    // From the lava by its size, and from the braziers and stacks.
    const area = plan.lava.map((p) => (p.maxX - p.minX) * (p.maxZ - p.minZ))
    const whole = area.reduce((a, b) => a + b, 0)
    const hot = [...pieces.brazier.map((b) => ({ x: b.x, y: b.y + 1.3 * b.sy, z: b.z })), ...plan.smoke, ...plan.smoke]
    const pos = new Float32Array(cinders * 3)
    for (let i = 0; i < cinders; i++) {
      if (rnd() < 0.55) {
        let at = rnd() * whole
        let k = 0
        while (k < area.length - 1 && at > area[k]) at -= area[k++]
        const p = plan.lava[k]
        pos.set([p.minX + rnd() * (p.maxX - p.minX), p.y, p.minZ + rnd() * (p.maxZ - p.minZ)], i * 3)
      } else {
        const p = hot[Math.floor(rnd() * hot.length)]
        pos.set([p.x + (rnd() - 0.5) * 0.8, p.y, p.z + (rnd() - 0.5) * 0.8], i * 3)
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('aSeed', new THREE.BufferAttribute(Float32Array.from({ length: cinders * 4 }, rnd), 4))
    g.computeBoundingSphere()
    if (g.boundingSphere) g.boundingSphere.radius += 14
    const points = new THREE.Points(g, mats.cinder)
    points.name = 'flame-cinders'
    points.renderOrder = 2
    const px = new THREE.Vector2()
    points.onBeforeRender = (renderer) => {
      const target = renderer.getRenderTarget()
      mats.cinder.uniforms.uHeight.value = target ? target.height : renderer.getDrawingBufferSize(px).y
    }
    parts.atmosphere.add(points)
    made.add(g)
    stats.drawCalls++
  }

  let gone = false
  return {
    group,
    parts,
    materials: mats,
    materialOverrides: mats.overrides,
    plan,
    stats,
    update(dt) {
      if (gone || !(dt > 0)) return
      const { uTime, uGlow } = mats.clock
      uTime.value = (uTime.value + Math.min(dt, 0.1)) % CLOCK_LOOP
      // The whole city breathes slowly; each pool and seam adds its own beat in the shader.
      uGlow.value = theme.glow * (1 + 0.08 * Math.sin(uTime.value * 0.7) + 0.03 * Math.sin(uTime.value * 2.3))
    },
    dispose() {
      if (gone) return
      gone = true
      group.removeFromParent()
      for (const mesh of instanced) mesh.dispose()
      for (const g of made) g.dispose()
      mats.dispose()
      group.clear()
    },
  }
}

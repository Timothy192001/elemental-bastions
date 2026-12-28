// Sculpted fighter gear (src/features/astra-sculpted-fighter-gear): what each body takes, the crests, the gear built on
// the real exported fighters (fitted, bound to the right bones, clear of the body at rest and in a sprinting stride), the
// plugin's hooks on and off again, the level of detail, and what a frame costs.
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { beforeAll, describe, expect, it } from 'vitest'
import { sculpt, type Sculpted } from '../src/features/astra-sculpted-fighter-gear/build.ts'
import { area, crestOf } from '../src/features/astra-sculpted-fighter-gear/crest.ts'
import plugin from '../src/features/astra-sculpted-fighter-gear/register.ts'
import { CROWD_LEVEL, GEAR, NO_PLAN, PALETTE, anyPiece, castsShadow, detailFor, planFor, planKey, readDesign, type GearElement, type Plan } from '../src/features/astra-sculpted-fighter-gear/rules.ts'
import { Armoury, surfaceMap, type LodLike } from '../src/features/astra-sculpted-fighter-gear/wear.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { CaptainAnimator, CaptainLod, makeCaptainState } from '../src/game/captain.ts'
import { BodyShape } from '../src/game/gear-shape.ts'

// The words are put together from pieces so this file never spells them out.
const BANNED = new RegExp(['ava', 'tar'].join('') + '|' + ['be', 'nd'].join(''), 'i')

describe('rules', () => {
  it('gives robes the whole set and never doubles what a body already wears', () => {
    const robes = planFor(new Set(['Skin', 'Coat', 'Tunic', 'Sash', 'Boots', 'Trousers', 'HandWraps', 'Wraps']), null)
    expect(robes).toEqual({ pauldrons: true, belt: 'strap', bracers: 'shell', cuffs: true, collar: true, blade: true })
    // a hood covers the neck: a collar would only come through it
    expect(planFor(new Set(['Skin', 'Coat', 'Hood', 'Sash', 'Boots']), null).collar).toBe(false)
    // fire's robe: its own shoulder guard, belt and bracers
    const fire = planFor(new Set(['Skin', 'Coat', 'Hood', 'Sash', 'Belt', 'Boots', 'Bracers', 'ShoulderGuard']), null)
    expect(fire.pauldrons).toBe(false)
    expect(fire.belt).toBe('over')
    expect(fire.bracers).toBe('splint')
    // battlegear: its own metal arm guards stay as they are
    expect(planFor(new Set(['Tunic', 'Bracers', 'Plates', 'Belt', 'ShoulderGuard', 'Boots']), null).bracers).toBeNull()
    // a samurai outfit: no belt or collar over the cuirass, no cuffs under the greaves
    const samurai = planFor(new Set(['Cuirass', 'Greaves', 'Boots', 'ShoulderGuard', 'Belt', 'Bracers']), null)
    expect(samurai).toMatchObject({ pauldrons: false, belt: null, cuffs: false, collar: false })
    // the designer's plates, gauntlets and cloak take precedence
    const designed = planFor(new Set(['Coat', 'Boots', 'Sash']), readDesign('battlegear|kote|cloak+pauldrons|earth|true'))
    expect(designed).toMatchObject({ pauldrons: false, bracers: null, cuffs: false, collar: false, blade: false })
    expect(planFor(new Set(['Coat', 'Boots']), readDesign('samurai|kote||fire|true')).pauldrons).toBe(false)
    expect(readDesign('')).toBeNull()
    expect(anyPiece(NO_PLAN)).toBe(false)
    expect(planKey(robes)).not.toBe(planKey(fire))
  })

  it('draws everything close, the silhouette far off or on Low, nothing at the crowd level', () => {
    expect(detailFor('high', 0)).toBe('full')
    expect(detailFor('auto', 1)).toBe('full')
    expect(detailFor('medium', 2)).toBe('lite')
    expect(detailFor('low', 0)).toBe('lite')
    expect(detailFor('high', CROWD_LEVEL)).toBe('none')
    expect(castsShadow('low')).toBe(false)
    expect(castsShadow('high')).toBe(true)
  })

  it('has four original crests inside their circle, wound one way', () => {
    for (const el of ['earth', 'water', 'fire', 'air', 'black'] as GearElement[]) {
      const outlines = crestOf(el)
      expect(outlines.length).toBeGreaterThan(0)
      for (const o of outlines) {
        expect(area(o)).toBeGreaterThan(0.02)
        for (const [x, y] of o) expect(Math.sqrt(x * x + y * y)).toBeLessThanOrEqual(1.02)
        // a triangulation exists for it
        expect(THREE.ShapeUtils.triangulateShape(o.map(([x, y]) => new THREE.Vector2(x, y)), []).length).toBeGreaterThan(0)
      }
    }
    expect(Object.keys(PALETTE)).toEqual(['earth', 'water', 'fire', 'air', 'black'])
  })

  it('names nothing with a banned word', () => {
    for (const f of ['register.ts', 'rules.ts', 'build.ts', 'crest.ts', 'wear.ts', 'README.md', 'lab/lab.ts', 'lab/shots.cjs', 'lab/index.html']) {
      expect(readFileSync(`src/features/astra-sculpted-fighter-gear/${f}`, 'utf8')).not.toMatch(BANNED)
    }
    expect(readFileSync('tests/astra-sculpted-fighter-gear.vitest.ts', 'utf8')).not.toMatch(BANNED)
  })
})

// ---- real bodies --------------------------------------------------------------------------------------------------

interface Fighter {
  root: THREE.Group
  parts: { mesh: THREE.SkinnedMesh; geo: THREE.BufferGeometry }[]
  first: THREE.SkinnedMesh
}

const files: Record<string, THREE.Group> = {}

beforeAll(async () => {
  // the real skin weights and shapes, without the pictures
  const loader = new GLTFLoader().register((parser) => {
    parser.json.materials = parser.json.materials.map(({ name }: { name: string }) => ({ name }))
    return { name: 'geometry-only' }
  })
  for (const id of ['air', 'fire', 'earth', 'earth_battlegear']) {
    const file = readFileSync(`public/models/forge/fighters/${id}.glb`)
    files[id] = (await loader.parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), '')).scene
  }
}, 60_000)

function fighter(id: string): Fighter {
  const root = files[id]
  root.updateMatrixWorld(true)
  const parts: Fighter['parts'] = []
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (m.isSkinnedMesh) parts.push({ mesh: m, geo: m.geometry })
  })
  const first = parts.reduce((a, b) => (b.mesh.skeleton.bones.length > a.mesh.skeleton.bones.length ? b : a)).mesh
  return { root, parts, first }
}

const names = (shape: BodyShape): Set<string> => new Set(shape.skin.map((s) => s.part))

function built(id: string, el: GearElement): { f: Fighter; shape: BodyShape; plan: Plan; g: Sculpted } {
  const f = fighter(id)
  const shape = new BodyShape(f.parts)
  const plan = planFor(names(shape), null)
  const g = sculpt(shape, el, plan, f.first.skeleton.bones.map((b) => b.name))
  expect(g).not.toBeNull()
  return { f, shape, plan, g: g! }
}

/** Where a corner of `geo` is drawn with the skeleton as it stands now. */
function skinned(geo: THREE.BufferGeometry, bones: readonly THREE.Bone[], inverses: readonly THREE.Matrix4[], bind: THREE.Matrix4, i: number, out: THREE.Vector3): THREE.Vector3 {
  const p = geo.getAttribute('position')
  const si = geo.getAttribute('skinIndex')
  const sw = geo.getAttribute('skinWeight')
  const v = new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i)).applyMatrix4(bind)
  const m = new THREE.Matrix4()
  out.set(0, 0, 0)
  for (let k = 0; k < 4; k++) {
    const w = sw.getComponent(i, k)
    if (!w) continue
    const b = si.getComponent(i, k)
    m.multiplyMatrices(bones[b].matrixWorld, inverses[b])
    out.addScaledVector(v.clone().applyMatrix4(m), w)
  }
  return out
}

describe('the gear on the exported fighters', () => {
  it('fits the robes of Gale with every piece, inside the triangle budget', () => {
    const { plan, g } = built('air', 'air')
    expect(plan).toMatchObject({ pauldrons: true, belt: 'over', cuffs: true, blade: true })
    expect(g.pieces).toEqual(expect.arrayContaining(['pauldrons', 'belt-mounts', 'bracers', 'boot-cuffs', 'blade']))
    expect(g.pieces).not.toContain('collar')
    expect(g.triangles.full).toBeLessThanOrEqual(GEAR.most.full)
    expect(g.triangles.lite).toBeLessThanOrEqual(GEAR.most.lite)
    expect(g.triangles.lite).toBeGreaterThan(g.triangles.full * 0.3)
    expect(g.triangles.lite).toBeLessThan(g.triangles.full)
    // both share their corners; only the triangles differ
    expect(g.lite.getAttribute('position')).toBe(g.full.getAttribute('position'))
    console.info('Gale robes triangles', g.triangles, JSON.stringify(g.costs))
  })

  it('binds every corner to bones that sum to one, with nothing undefined', () => {
    for (const [id, el] of [['air', 'air'], ['fire', 'fire'], ['earth_battlegear', 'earth']] as const) {
      const { g } = built(id, el)
      const p = g.full.getAttribute('position')
      const sw = g.full.getAttribute('skinWeight')
      const uv = g.full.getAttribute('uv')
      for (let i = 0; i < p.count; i++) {
        expect(Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i))).toBe(true)
        const w = sw.getX(i) + sw.getY(i) + sw.getZ(i) + sw.getW(i)
        expect(Math.abs(w - 1)).toBeLessThan(1e-4)
        expect(uv.getX(i)).toBeGreaterThan(0)
        expect(uv.getX(i)).toBeLessThan(1)
      }
    }
  })

  it('hangs each piece on the bones it belongs to', () => {
    const { f, g } = built('air', 'air')
    const bones = f.first.skeleton.bones.map((b) => b.name)
    const p = g.full.getAttribute('position')
    const si = g.full.getAttribute('skinIndex')
    const sw = g.full.getAttribute('skinWeight')
    const main = (i: number): string => {
      let best = 0
      for (let k = 1; k < 4; k++) if (sw.getComponent(i, k) > sw.getComponent(i, best)) best = k
      return bones[si.getComponent(i, best)]
    }
    for (let i = 0; i < p.count; i++) {
      const x = Math.abs(p.getX(i)), y = p.getY(i)
      const bone = main(i)
      // a forearm corner goes with the forearm, a boot cuff with the calf, the belt and blade with the hips and back
      if (x > 0.5 && x < 0.69 && Math.abs(y - 1.455) < 0.12) expect(bone).toMatch(/^lowerarm_[lr]$/)
      if (y < 0.55) expect(bone).toMatch(/^calf_[lr]$/)
      if (y > 0.75 && y < 1.15 && x < 0.3) expect(bone).toMatch(/^(pelvis|spine_0[12])$/)
      if (x > 0.3 && x < 0.45 && Math.abs(y - 1.455) < 0.15) expect(bone).toMatch(/^upperarm_[lr]$/)
    }
  })

  it('stands clear of the body at rest', () => {
    for (const [id, el] of [['air', 'air'], ['fire', 'fire'], ['earth_battlegear', 'earth']] as const) {
      const { shape, g } = built(id, el)
      // the body's corners in 3 cm boxes
      const box = (v: number): number => Math.floor(v / 0.03)
      const cells = new Map<string, number[][]>()
      for (const s of shape.skin) {
        if (/^(Hair|Brows|Lashes|Eyes)/.test(s.part)) continue
        const k = `${box(s.p[0])},${box(s.p[1])},${box(s.p[2])}`
        const l = cells.get(k)
        if (l) l.push(s.p as number[])
        else cells.set(k, [s.p as number[]])
      }
      const p = g.full.getAttribute('position')
      let inside = 0
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
        let near = Infinity
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
          for (const q of cells.get(`${box(x) + a},${box(y) + b},${box(z) + c}`) ?? []) near = Math.min(near, Math.sqrt((q[0] - x) ** 2 + (q[1] - y) ** 2 + (q[2] - z) ** 2))
        }
        if (near < 0.0015) inside++
      }
      // (a strap's inner face lies on what it straps; a few corners may touch, none may sink in numbers)
      expect(inside / p.count, id).toBeLessThan(0.02)
    }
  })

  it('wears the belt and the collar on the body, never inside it', () => {
    // (round the body's upright axis: at its own height and angle, a piece's corners stand at least as far out as the body
    // does there, less its own thickness)
    for (const [id, el, piece] of [['earth', 'earth', 'belt'], ['earth_battlegear', 'earth', 'collar'], ['fire', 'fire', 'belt-mounts']] as const) {
      const { shape, g } = built(id, el)
      expect(g.corners[piece], `${id} ${piece}`).toBeTruthy()
      const [a0, a1] = g.corners[piece]
      // (a collar's foot tucks into what the neck wears, as a real one does: its standing part is what must be outside)
      const from = piece === 'collar' ? shape.joints.get('neck_01')![1] : -1
      // (round the neck only what the neck wears: a shoulder guard farther out to the side is beside a collar, not over it)
      const near = piece === 'collar' ? 0.15 : 0.3
      const body = shape.skin.filter((s) => !/^(Hair|Brows|Lashes|Eyes|Head)/.test(s.part) && Math.sqrt(s.p[0] * s.p[0] + s.p[2] * s.p[2]) < near && Math.abs(s.p[0]) < 0.3)
      const p = g.full.getAttribute('position')
      let sunk = 0, n = 0
      for (let i = a0; i < a1; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
        if (y < from) continue
        const r = Math.sqrt(x * x + z * z), a = Math.atan2(x, z)
        let reach = 0
        for (const s of body) {
          if (Math.abs(s.p[1] - y) > 0.012) continue
          const d = Math.atan2(s.p[0], s.p[2]) - a
          if (Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) > 0.2) continue
          reach = Math.max(reach, Math.sqrt(s.p[0] * s.p[0] + s.p[2] * s.p[2]))
        }
        if (!reach) continue
        n++
        if (r < reach - 0.009) sunk++
      }
      expect(n, `${id} ${piece}`).toBeGreaterThan(50)
      expect(sunk / n, `${id} ${piece}`).toBeLessThan(0.08)
    }
  })

  it('keeps the blade and belt off the legs through a sprinting stride, knee driven past the hip', () => {
    const { f, g } = built('air', 'air')
    const sk = f.first.skeleton
    const thighL = f.root.getObjectByName('thigh_l')!, thighR = f.root.getObjectByName('thigh_r')!
    const calfL = f.root.getObjectByName('calf_l')!
    const restL = thighL.quaternion.clone(), restR = thighR.quaternion.clone(), restC = calfL.quaternion.clone()
    const leg = f.parts.find((p) => p.mesh.name.startsWith('Trousers'))!
    const out = new THREE.Vector3()
    // gear corners well behind and above the legs: the blade and the belt's back half
    const pos = g.full.getAttribute('position')
    const back: number[] = []
    for (let i = 0; i < pos.count; i++) if (pos.getZ(i) < -0.12 && pos.getY(i) > 0.8 && pos.getY(i) < 1.15 && Math.abs(pos.getX(i)) < 0.25) back.push(i)
    expect(back.length).toBeGreaterThan(200)
    // the whole stride: flexed 95 degrees forward, extended 35 back, the shin folded behind
    let closest = Infinity
    try {
      for (const [flex, ext] of [[95, -35], [60, -20], [-35, 95], [0, 0]]) {
        thighL.quaternion.copy(restL).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), (-flex * Math.PI) / 180))
        thighR.quaternion.copy(restR).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), (-ext * Math.PI) / 180))
        calfL.quaternion.copy(restC).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), (100 * Math.PI) / 180))
        f.root.updateMatrixWorld(true)
        const gearAt = back.map((i) => skinned(g.full, sk.bones, sk.boneInverses, f.first.bindMatrix, i, new THREE.Vector3()).clone())
        const lp = leg.geo.getAttribute('position')
        const legBones = leg.mesh.skeleton
        for (let i = 0; i < lp.count; i += 3) {
          skinned(leg.geo, legBones.bones, legBones.boneInverses, leg.mesh.bindMatrix, i, out)
          if (out.y > 0.95) continue // (the trousers' waistband goes with the hips, as the belt does)
          for (const q of gearAt) closest = Math.min(closest, out.distanceTo(q))
        }
      }
    } finally {
      thighL.quaternion.copy(restL)
      thighR.quaternion.copy(restR)
      calfL.quaternion.copy(restC)
      f.root.updateMatrixWorld(true)
    }
    expect(closest).toBeGreaterThan(0.01)
  })
})

// ---- the plugin --------------------------------------------------------------------------------------------------

function fakeLod(parts: Fighter['parts']): CaptainLod {
  const lod = Object.create(CaptainLod.prototype) as CaptainLod
  Object.assign(lod, { level: 0, meshes: parts.map((p) => ({ mesh: p.mesh, geos: [p.geo] })), lids: [], cells: [0], crowd: new THREE.Object3D(), crowdMat: null, body: null, extras: [], lodSet: null, crowdTried: true, swap: null, p: new THREE.Vector3() })
  return lod
}

describe('the plugin', () => {
  it('wraps the animator and the level of detail while on, and puts them back', () => {
    const update = CaptainAnimator.prototype.update
    const set = CaptainLod.prototype.set
    const ctx = { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), renderer: null, mode: 'city' } as unknown as FeatureContext
    const off = plugin.mount!(ctx)
    expect(CaptainAnimator.prototype.update).not.toBe(update)
    expect(CaptainLod.prototype.set).not.toBe(set)
    expect(plugin.armoury).not.toBeNull()
    if (off) off()
    expect(CaptainAnimator.prototype.update).toBe(update)
    expect(CaptainLod.prototype.set).toBe(set)
    expect(plugin.armoury).toBeNull()
  })

  it('dresses a fighter met by its animator and its level, then follows the level and the quality', () => {
    const scene = new THREE.Scene()
    const f = fighter('air')
    const holder = new THREE.Group()
    holder.add(f.root)
    scene.add(holder)
    const ctx = { scene, camera: new THREE.PerspectiveCamera(), renderer: null, mode: 'duel', paused: false } as unknown as FeatureContext
    const off = plugin.mount!(ctx)
    try {
      const armoury = plugin.armoury!
      const animator = new CaptainAnimator(f.root, [], 'air')
      const lod = fakeLod(f.parts)
      lod.set(0)
      plugin.update!(ctx, 1 / 60)
      expect(armoury.info().fighters).toBe(0) // (no animator has stepped yet: it waits)
      // (no clips here: the step itself may give up, the plugin has met the root before it)
      try {
        animator.update(1 / 60, makeCaptainState())
      } catch {
        // nothing to play
      }
      for (let i = 0; i < 90; i++) plugin.update!(ctx, 1 / 60)
      const info = armoury.info()
      expect(info.fighters).toBe(1)
      expect(info.worn[0].el).toBe('air')
      expect(info.worn[0].detail).toBe('full')
      const gear = f.root.getObjectByName('sculpted-gear') as THREE.SkinnedMesh
      expect(gear).toBeTruthy()
      expect(gear.skeleton).toBe(f.first.skeleton)
      expect(gear.geometry.index!.count / 3).toBe(info.worn[0].triangles.full)
      lod.set(2)
      expect(armoury.info().worn[0].detail).toBe('lite')
      expect(gear.geometry.index!.count / 3).toBe(info.worn[0].triangles.lite)
      lod.set(CROWD_LEVEL)
      expect(gear.visible).toBe(false)
      lod.set(0)
      expect(gear.visible).toBe(true)
      armoury.quality = 'low'
      armoury.refresh()
      expect(armoury.info().worn[0].detail).toBe('lite')
      expect(gear.castShadow).toBe(false)
    } finally {
      if (off) off()
    }
    expect(f.root.getObjectByName('sculpted-gear')).toBeUndefined()
    holder.remove(f.root)
  })

  it('costs well under 2,000 bytes a tick once everyone is dressed', () => {
    const armoury = new Armoury()
    const scene = new THREE.Scene()
    const lods: LodLike[] = []
    for (const id of ['air', 'fire']) {
      const f = fighter(id)
      scene.add(f.root)
      armoury.meet(f.root, id)
      const lod = { level: 0, parts: () => f.parts }
      lods.push(lod)
      armoury.level(lod)
    }
    const stage = { renderer: null, camera: null, scene }
    for (let i = 0; i < 10; i++) armoury.tick(1 / 60, stage)
    expect(armoury.info().fighters).toBe(2)
    let n = 0
    const tick = (): void => {
      n++
      for (const lod of lods) {
        lod.level = (n >> 6) & 1 ? 2 : 0
        armoury.level(lod)
      }
      armoury.tick(1 / 60, stage)
    }
    for (let i = 0; i < 20_000; i++) tick()
    const samples: number[] = []
    for (let attempt = 0; samples.length < 11 && attempt < 40; attempt++) {
      const start = process.memoryUsage().heapUsed
      for (let i = 0; i < 600; i++) tick()
      const bytes = process.memoryUsage().heapUsed - start
      if (bytes >= 0) samples.push(bytes / 600)
    }
    expect(samples.length).toBe(11)
    const median = samples.sort((a, b) => a - b)[5]
    console.info('sculpted gear bytes/tick', median.toFixed(1))
    expect(median).toBeLessThan(2000)
    armoury.dispose()
    for (const id of ['air', 'fire']) scene.remove(files[id])
  })

  it('reads one surface per texel: leather, metal, lacquer, cord', () => {
    const t = surfaceMap()
    const d = t.image.data as Uint8Array
    expect(d.length).toBe(16)
    expect(d[1 * 4 + 2]).toBeGreaterThan(200) // metal is metallic
    expect(d[0 * 4 + 2]).toBe(0) // leather is not
    expect(d[3 * 4 + 1]).toBeGreaterThan(d[1 * 4 + 1]) // cord is rougher than metal
    t.dispose()
  })
})

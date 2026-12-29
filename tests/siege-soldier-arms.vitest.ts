// What the soldiers of a base siege carry (src/features/siege-soldier-arms): the right thing in the right hand, never under the
// ground, beside them when they fall; both sides and the walk-up, not the champions; a siege's drawing given back; no garbage.
import * as THREE from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { FACTION_COLORS } from '../src/bases/core/index.ts'
import { Stage3, type Figure } from '../src/bases/integration/stage3/index.ts'
import { TROOP_ROLES, type TroopRole } from '../src/bases/army/roster/index.ts'
import { CROWD_CLIPS, type ClipSpan, type CrowdClip } from '../src/game/army.ts'
import { Crowd, GRIPS } from '../src/game/crowd.ts'
import type { Baked } from '../src/features/ai-soldier-realism-armies/refit.ts'
import { Arms, HOW, strikingHand } from '../src/features/siege-soldier-arms/arms.ts'
import plugin, { arm } from '../src/features/siege-soldier-arms/register.ts'
import { BLOW, KITS, SPEAR, THINGS, cutFor, fallen, leanFor, rankRole } from '../src/features/siege-soldier-arms/rules.ts'
import { shapeOf } from '../src/features/siege-soldier-arms/shapes.ts'

/** A soldier as crowd.ts bakes them, with fists and head where this file says: standing, striking with the left, lying. */
function baked(): Baked {
  const spans = {} as Record<CrowdClip, ClipSpan>
  const dur = {} as Record<CrowdClip, number>
  let frames = 0
  for (const c of CROWD_CLIPS) {
    spans[c] = { start: frames, frames: 10, loop: c !== 'punch' && c !== 'death' }
    dur[c] = 0.5
    frames += 10
  }
  const grips = new Float32Array(frames * GRIPS * 16)
  const put = (f: number, w: number, x: number, y: number, z: number): void => grips.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1], (f * GRIPS + w) * 16)
  for (const c of CROWD_CLIPS) for (let i = 0; i < 10; i++) {
    const f = spans[c].start + i
    const down = c === 'death' ? i / 9 : 0
    put(f, 0, -0.3, 1.2 - down * 1.1, 0.2)
    put(f, 1, 0.3, 1.2 - down * 1.1, c === 'punch' ? 0.2 + 0.5 * Math.sin((i / 9) * Math.PI) : 0.2)
    put(f, 2, 0, 1.75 - down * 1.55, 0)
  }
  const attr = (n: number) => new THREE.InstancedBufferAttribute(new Float32Array(320 * n), n)
  const bands = [0, 1].map(() => ({ meshes: [], matrix: attr(16), anim: attr(4), glow: attr(3), fade: attr(1), count: 0, tris: 0 }))
  return { spans, dur, bands, verts: 0, vatBytes: 0, grips } as unknown as Baked
}
function field() {
  const scene = new THREE.Scene()
  const crowd = new Crowd(scene)
  const els = (crowd as unknown as { els: Map<string, Baked> }).els
  for (const el of ['fire', 'earth']) els.set(el, baked())
  const camera = new THREE.PerspectiveCamera(70, 2, 0.1, 400)
  camera.position.set(0, 8, -30)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  return { scene, crowd, camera }
}
const man = (o: Partial<Figure> = {}): Figure => ({ key: 5, side: 'attacker', squad: 's', role: 'vanguard', tier: 1, x: 3, z: 4, lift: 0, yaw: 0.8, scale: 1, pace: 0, swing: -1, hitT: 9, alive: true, deadT: 0, soldier: null, ...o })

/** A siege with only what drawing it reads. */
function siege(figures: Figure[], cut: ((c: Crowd) => void) | null = null) {
  const f = field()
  const s = Object.create(Stage3.prototype) as Record<string, unknown>
  const nothing = (): void => {}
  Object.assign(s, {
    h: { ...f, heightAt: () => 0, tier: () => 'high' }, match: { o: { attacker: 'flame', defender: 'stone' }, figures: () => figures, hero: null },
    world: { update: nothing, setTier: nothing, dispose: nothing }, hud: { shown: false, show: nothing, destroy: nothing }, followers: [], strides: new Map(), time: 0,
    look: { alive: true, deadT: 0, downT: -1, fall: 1, lie: 1, rise: 1, sinceStagger: 99, staggerLen: 0, hitT: 9, swing: -1, speed: 0, stride: 0, idle: 0 },
    cut: cut && { draw: () => cut(f.crowd), dispose: nothing },
  })
  return { ...f, s: s as unknown as Stage3 }
}
const init = Stage3.prototype.init
let undo: (() => void) | null = null
/** The plugin over a siege that does not build its world. */
function mount(): () => Arms {
  Stage3.prototype.init = () => {}
  const a = arm()
  undo = () => {
    a.undo()
    Stage3.prototype.init = init
    undo = null
  }
  return () => a.arms()!
}
afterEach(() => undo?.())
const picture = (q: ReturnType<typeof siege>, dt = 1 / 60): void => {
  q.crowd.begin(q.camera)
  q.s.draw(dt, q.camera, false, () => {})
}
/** Where a point of the last thing of a kind is. */
const at = (a: Arms, thing: Parameters<Arms['last']>[0], y: number): THREE.Vector3 => new THREE.Vector3(0, y, 0).applyMatrix4(a.last(thing))

describe('the rules', () => {
  it('give every role a thing for the hand, and each a shape of its own', () => {
    expect(new Set(TROOP_ROLES.map((r) => KITS[r].main)).size).toBe(4)
    for (const t of THINGS) {
      const g = shapeOf(t)
      const n = g.getAttribute('position').count
      expect(g.getAttribute('aDye').count).toBe(n)
      expect(n / 3, `${t}: triangles`).toBeLessThan(200)
      g.computeBoundingBox()
      expect(Number.isFinite(g.boundingBox!.min.y)).toBe(true)
    }
    const spear = shapeOf('spear')
    spear.computeBoundingBox()
    expect(spear.boundingBox!.min.y).toBeCloseTo(SPEAR.foot, 3)
    expect(spear.boundingBox!.max.y).toBeCloseTo(SPEAR.tip, 3)
  })
  it('bring a spear down for the fight and cut in one flow', () => {
    expect(leanFor('spear', 0, 0)).toBeLessThan(0.1)
    expect(leanFor('spear', 5, 0)).toBeGreaterThan(leanFor('spear', 1, 0))
    expect(leanFor('spear', 5, 1)).toBeGreaterThan(1.2)
    let was = cutFor('maul', 0)
    for (let t = 0; t <= BLOW.time + 0.1; t += 1 / 60) {
      const now = cutFor('maul', t)
      expect(Math.abs(now - was)).toBeLessThan(0.32)
      was = now
    }
    expect(was).toBe(0)
    expect(cutFor('bow', 0.2)).toBe(0)
  })
  it('know the fallen by their head, and give the walk-up every role', () => {
    expect(fallen(1.75)).toBe(0)
    expect(fallen(0.2)).toBe(1)
    const roles = Array.from({ length: 30 }, (_, i) => rankRole((i * 0.6180339) % 1))
    for (const r of TROOP_ROLES) expect(roles).toContain(r)
  })
})

describe('in a siege', () => {
  it('puts it in the hand that strikes, with the foot of an upright spear on the ground', () => {
    const arms = mount()
    const f = man()
    const q = siege([f])
    expect(strikingHand((q.crowd as unknown as { els: Map<string, Baked> }).els.get('fire')!)).toBe(1)
    q.s.init()
    picture(q)
    const a = arms()
    expect(q.scene.children).toContain(a.group)
    expect(a.count('spear')).toBe(1)
    const foot = at(a, 'spear', SPEAR.foot)
    const tip = at(a, 'spear', SPEAR.tip)
    expect(foot.y).toBeGreaterThan(0)
    expect(foot.y).toBeLessThan(0.12)
    expect(tip.y - foot.y).toBeGreaterThan(2.2)
    // the shaft goes through the left fist
    const fist = new THREE.Vector3(0.3, 1.2, 0.2).applyAxisAngle(new THREE.Vector3(0, 1, 0), f.yaw).add(new THREE.Vector3(f.x, 0, f.z))
    expect(new THREE.Line3(foot, tip).closestPointToPoint(fist, true, new THREE.Vector3()).distanceTo(fist)).toBeLessThan(0.03)
  })
  it('levels at the foe, gently, and lies beside the fallen', () => {
    const arms = mount()
    const f = man()
    const q = siege([f])
    q.s.init()
    picture(q)
    let was = at(arms(), 'spear', SPEAR.tip)
    let most = 0
    const go = (n: number, each: () => void = () => {}): void => {
      for (let i = 0; i < n; i++) {
        each()
        picture(q)
        const now = at(arms(), 'spear', SPEAR.tip)
        most = Math.max(most, now.distanceTo(was))
        was = now
      }
    }
    go(36, () => (f.swing = Math.max(0, f.swing) + 1 / 60))
    const ahead = at(arms(), 'spear', SPEAR.tip).sub(at(arms(), 'spear', 0)).normalize()
    expect(ahead.dot(new THREE.Vector3(Math.sin(f.yaw), 0, Math.cos(f.yaw)))).toBeGreaterThan(0.9)
    f.alive = false
    go(60, () => (f.deadT += 1 / 60))
    for (const y of [SPEAR.foot, 0, SPEAR.tip]) {
      expect(at(arms(), 'spear', y).y).toBeGreaterThan(0)
      expect(at(arms(), 'spear', y).y).toBeLessThan(0.15)
    }
    expect(most, 'the point never jumps in one picture').toBeLessThan(0.6)
  })
  it('arms both sides in their colours, every role, and not the champions', () => {
    const arms = mount()
    const list = TROOP_ROLES.flatMap((role: TroopRole, i) => [man({ key: 10 + i, role, x: i * 2 }), man({ key: 20 + i, role, x: i * 2, z: 9, side: 'defender' })])
    const q = siege([...list, man({ key: -1, x: -5 })])
    q.s.init()
    picture(q)
    const a = arms()
    expect(a.armed).toBe(8)
    for (const t of THINGS) expect(a.count(t), t).toBe(2)
    const spears = a.group.children.find((m) => m.name === 'siege-spears') as THREE.InstancedMesh
    const c = new THREE.Color()
    spears.getColorAt(0, c)
    expect(c.getHex()).toBe(FACTION_COLORS.flame.main)
    spears.getColorAt(1, c)
    expect(c.getHex()).toBe(FACTION_COLORS.stone.main)
    // whoever is behind the camera is not drawn, and neither is what they carry
    for (const f of list) f.z = -200
    picture(q)
    expect(a.armed).toBe(0)
    expect(spears.count).toBe(0)
  })
  it('arms the ranks of the walk-up, and nobody else who uses the crowd', () => {
    const arms = mount()
    const ranks = (c: Crowd): void => {
      for (let i = 0; i < 30; i++) c.add('fire', (i % 6) * 2 - 5, 0, Math.floor(i / 6) * 3, 0, 1, i % 2 ? 'idle' : 'walk', 0.1, 0, 0, 0, 0, (i * 0.6180339) % 1)
    }
    const q = siege([], ranks)
    q.s.init()
    picture(q)
    expect(arms().armed).toBe(30)
    q.crowd.begin(q.camera)
    ranks(q.crowd)
    expect(arms().armed).toBe(30)
    const { group } = arms()
    q.s.dispose()
    expect(group.parent).toBeNull()
  })
  it('leaves the siege and the crowd as they were', () => {
    const was = [Stage3.prototype.draw, Stage3.prototype.dispose, (Stage3.prototype as unknown as { figure: unknown }).figure, Crowd.prototype.add]
    const leave = plugin.mount!(null as never) as () => void
    expect(Stage3.prototype.draw).not.toBe(was[0])
    leave()
    expect([Stage3.prototype.draw, Stage3.prototype.dispose, (Stage3.prototype as unknown as { figure: unknown }).figure, Crowd.prototype.add]).toEqual(was)
    expect(Stage3.prototype.init).toBe(init)
  })
  it('costs next to no garbage for 120 soldiers', () => {
    const a = new Arms()
    const b = baked()
    const band = b.bands[0]
    const n = 120
    band.count = n
    const dye = new Float32Array([1, 0, 0])
    for (let i = 0; i < n; i++) {
      new THREE.Matrix4().makeTranslation(i, 0, 0).toArray(band.matrix.array as Float32Array, i * 16)
      band.anim.setXYZW(i, b.spans.idle.start + (i % 9), b.spans.idle.start + (i % 9) + 1, 0.4, 0)
    }
    const run = (from: number, to: number): void => {
      for (let t = from; t < to; t++) {
        a.begin(1 / 60)
        for (let i = 0; i < n; i++) {
          a.how[HOW.pace] = 2 + Math.sin(t / 40 + i)
          a.how[HOW.swing] = (t + i) % 90 < 36 ? ((t + i) % 90) / 60 : -1
          a.how[HOW.struck] = 9
          a.carry(b, band, i, i + 1, TROOP_ROLES[i & 3], dye)
        }
        a.end()
      }
    }
    run(0, 3000)
    const heap = (): number => process.memoryUsage().heapUsed
    const runs: number[] = []
    for (let k = 0; k < 41; k++) {
      const h = heap()
      run(3000 + k * 100, 3100 + k * 100)
      // (a batch the collector ran in says nothing)
      if (heap() >= h) runs.push((heap() - h) / 100)
    }
    runs.sort((p, q) => p - q)
    const bytes = runs[runs.length >> 1]
    console.log(`siege-soldier-arms: ${bytes.toFixed(0)} bytes a picture for ${n}`)
    expect(runs.length).toBeGreaterThan(10)
    expect(bytes).toBeLessThan(1500)
  })
})

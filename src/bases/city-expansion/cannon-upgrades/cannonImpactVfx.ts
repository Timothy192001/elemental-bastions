// What a shot and its burst throw up: the blast at the mouth and the vent, the smoke that hangs there after, the tail
// behind a shell, and for each ammunition its own burst, mark and splinters. Flame, smoke, spray and wind are cards of
// the game's own pool (`plumes()`); without it the shells, marks and splinters still show.
import * as THREE from 'three'
import { plumes } from '../../../game/plumes.ts'
import type { Plumes } from '../../../game/plume-visuals.ts'
import type { FactionId } from '../../core/index.ts'
import { marksGround, type CannonEvent, type Pool, type Vec3 } from './cannonBattery.ts'
import { splinterShape } from './cannonGeometry.ts'
import type { AmmoId } from './elementalAmmoTypes.ts'
import { GroundMarks, type MarkKind } from './groundMarks.ts'
import { Splinters } from './shellVisuals.ts'

export type VfxTier = 'low' | 'medium' | 'high'

const VFX = {
  /** Cards a second behind all the shells together; splinters of a burst that are thrown. */
  tail: { low: 22, medium: 45, high: 80 },
  share: { low: 0.45, medium: 0.75, high: 1 },
  /** Seconds smoke goes on coming out of the mouth after a shot. */
  linger: 1.5,
} as const

const TAU = Math.PI * 2
const rnd = (a = 1): number => (Math.random() - 0.5) * 2 * a

/** What each ammunition leaves: its mark, as a share of its blast, how long, and how far the ring runs (radii). */
const MARKS: Readonly<Record<AmmoId, { kind: MarkKind; k: number; life: number; ring: number }>> = {
  // (its life is the pool's own, see `impact`)
  'magma-mortar': { kind: 'melt', k: 0.86, life: 0, ring: 1.9 },
  'ember-scattershot': { kind: 'scorch', k: 0.62, life: 6, ring: 0 },
  'frost-lance': { kind: 'frost', k: 1.25, life: 9, ring: 1.6 },
  'surge-wave': { kind: 'wet', k: 1.1, life: 9, ring: 1.6 },
  'shatter-boulder': { kind: 'crater', k: 1, life: 14, ring: 2.1 },
  'quake-mortar': { kind: 'quake', k: 0.95, life: 12, ring: 1.35 },
  'cyclone-push': { kind: 'swept', k: 0.95, life: 5, ring: 1.35 },
  'razor-volley': { kind: 'swept', k: 0.9, life: 3, ring: 0 },
}

/** The mouth's smoke: colour, how thick. */
const SMOKE: Readonly<Record<FactionId, readonly [number, number]>> = {
  flame: [0x5d544d, 0.6],
  tide: [0xd6ecf4, 0.5],
  stone: [0x9a8f7c, 0.6],
  gale: [0xdfe4e2, 0.36],
}

export class CannonImpactVfx {
  readonly marks: GroundMarks
  private readonly rocks: Splinters
  private readonly ice: Splinters
  private readonly ground: (x: number, z: number) => number
  private readonly n = new THREE.Vector3()
  private share = 1
  private rate: number = VFX.tail.high
  private tails = 0
  private time = 0
  /** Bursts still to come: a quake's rings run outward. */
  private readonly later: { at: number; go: () => void }[] = []

  constructor(root: THREE.Object3D, solid: THREE.Material, ground: (x: number, z: number) => number) {
    this.ground = ground
    this.marks = new GroundMarks(root)
    this.rocks = new Splinters(root, splinterShape(false), solid)
    this.ice = new Splinters(root, splinterShape(true), solid)
  }

  setTier(t: VfxTier): void {
    this.share = VFX.share[t]
    this.rate = VFX.tail[t]
  }

  update(dt: number, time: number): void {
    this.time = time
    this.tails = Math.min(this.rate * 0.25, this.tails + this.rate * dt)
    this.marks.update(time)
    for (let i = this.later.length - 1; i >= 0; i--) if (this.later[i].at <= time) this.later.splice(i, 1)[0].go()
    this.rocks.update(dt)
    this.ice.update(dt)
  }

  // ---- at the cannon ----

  /** The shot leaves: flash, a cone of smoke, a jet from the vent (`vent`: the breech's top). */
  muzzle(e: CannonEvent & { type: 'fired' }, vent: Vec3): void {
    const c = plumes()
    if (!c) return
    const { from: p, dir: d, spec } = e
    const f = spec.faction
    const [hex, thick] = SMOKE[f]
    const k = (0.85 + 0.12 * e.tier) * (spec.every > 0 ? 0.6 : 1)
    const air = p.y - 40 // (high up: there is no ground to fade against)
    const flash = { flame: 0xffa550, tide: 0xa9e6ff, stone: 0xffc27a, gale: 0xe6f6f4 }[f]
    c.glow(p.x + d.x * 0.3, p.y + d.y * 0.3, p.z + d.z * 0.3, 0.13, 3.4 * k, flash, f === 'gale' ? 0.4 : 0.9)
    if (f === 'flame' || f === 'stone') {
      // the tongue of the powder: long and gone in a blink
      const n = f === 'flame' ? 6 : 3
      for (let i = c.count(n); i > 0; i--) c.flame(p.x, p.y, p.z, d.x * (7 + i * 3.2) + rnd(1.2), d.y * (7 + i * 3.2) + rnd(1.2), d.z * (7 + i * 3.2) + rnd(1.2), 0.16 + Math.random() * 0.14, (0.75 + i * 0.07) * k, air, 1.9, 0.5)
    }
    if (f === 'gale' || f === 'tide')
      for (let i = c.count(f === 'gale' ? 5 : 3); i > 0; i--) c.wisp(p.x, p.y, p.z, d.x * 14 + rnd(3), d.y * 14 + rnd(3), d.z * 14 + rnd(3), 0.3, 0.6 * k, air, 4.5, hex, 0.55)
    // smoke: a core thrown far ahead, and a collar that rolls out sideways round the mouth
    const jets = spec.every > 0 ? 2 : 7
    for (let i = c.count(jets); i > 0; i--) {
      const v = 3 + i * 2.1
      c.smoke(p.x + d.x * 0.2, p.y + d.y * 0.2, p.z + d.z * 0.2, d.x * v + rnd(1.1), d.y * v + rnd(0.9), d.z * v + rnd(1.1), 1.1 + Math.random() * 1.1, (1 + i * 0.13) * k, air, hex, thick, 0.55)
    }
    if (spec.every > 0) return
    const sx = d.z / (Math.hypot(d.x, d.z) || 1), sz = -d.x / (Math.hypot(d.x, d.z) || 1)
    for (let i = c.count(6); i > 0; i--) {
      const a = (i / 6) * TAU + rnd(0.3), u = Math.cos(a) * 3.2, up = Math.sin(a) * 3.2
      c.smoke(p.x, p.y, p.z, sx * u + d.x, up + d.y, sz * u + d.z, 0.8 + Math.random() * 0.5, 0.8 * k, air, hex, thick * 0.7, 0.5)
    }
    // the vent
    for (let i = c.count(3); i > 0; i--) c.smoke(vent.x, vent.y, vent.z, rnd(0.5) - d.x, 3 + i * 1.3, rnd(0.5) - d.z, 0.8, 0.42, air, hex, thick * 0.9, 0.6)
    if (f === 'flame') c.flame(vent.x, vent.y, vent.z, 0, 5, 0, 0.18, 0.35, air, 2.2, 1)
  }

  /** What still curls out of a hot mouth, `since` seconds after the shot; `due` counts up between puffs. */
  linger(f: FactionId, since: number, p: Vec3, due: number, dt: number): number {
    if (since > VFX.linger || since < 0.12) return 0
    const next = due + dt * 7 * this.share * (1 - since / VFX.linger)
    if (next < 1) return next
    const [hex, thick] = SMOKE[f]
    plumes()?.smoke(p.x, p.y, p.z, rnd(0.25), 0.7, rnd(0.25), 1.5, 0.5 + since * 0.3, p.y - 40, hex, thick * 0.6 * (1 - since / VFX.linger), 0.9)
    return 0
  }

  // ---- in the air ----

  /** The tail of a shell that has come `gone` metres since its last card; what is left of them comes back. */
  tail(id: AmmoId, p: Vec3, v: Vec3, gone: number): number {
    const every = { 'magma-mortar': 0.8, 'ember-scattershot': 2.6, 'frost-lance': 1.5, 'surge-wave': 1.1, 'shatter-boulder': 1.7, 'quake-mortar': 1.5, 'cyclone-push': 1.4, 'razor-volley': 3 }[id]
    if (gone < every) return gone
    const c = plumes()
    if (!c || this.tails < 1) return 0
    this.tails--
    const air = p.y - 40
    switch (id) {
      case 'magma-mortar':
        c.flame(p.x, p.y, p.z, v.x * 0.35, v.y * 0.35, v.z * 0.35, 0.36, 0.95, air, 1.6, 0.6)
        if (Math.random() < 0.6) c.smoke(p.x, p.y, p.z, v.x * 0.06, 0.3, v.z * 0.06, 1.7, 1, air, 0x3f3833, 0.5, 0.8)
        break
      case 'ember-scattershot':
        c.flame(p.x, p.y, p.z, v.x * 0.4, v.y * 0.4, v.z * 0.4, 0.2, 0.4, air, 2, 0.3)
        break
      case 'frost-lance':
        c.smoke(p.x, p.y, p.z, v.x * 0.05, -0.2, v.z * 0.05, 0.9, 0.75, air, 0xd9f1fb, 0.42, -0.4)
        break
      case 'surge-wave':
        c.smoke(p.x, p.y, p.z, v.x * 0.15, v.y * 0.1, v.z * 0.15, 0.6, 0.7, air, 0xc3dfe9, 0.45, -3)
        break
      case 'shatter-boulder':
      case 'quake-mortar':
        c.smoke(p.x, p.y, p.z, v.x * 0.08, 0, v.z * 0.08, 0.9, 0.8, air, 0xa8967a, 0.36, -0.3)
        break
      case 'cyclone-push':
        c.wisp(p.x + rnd(0.5), p.y + rnd(0.5), p.z + rnd(0.5), v.x * 0.5, v.y * 0.5, v.z * 0.5, 0.4, 0.6, air, 4, 0xeaf4f6, 0.5)
        break
      case 'razor-volley':
        c.wisp(p.x, p.y, p.z, v.x * 0.35, v.y * 0.35, v.z * 0.35, 0.25, 0.32, air, 6, 0xeaf4f6, 0.4)
    }
    return 0
  }

  // ---- where it lands ----

  impact(e: CannonEvent & { type: 'impact' }): void {
    const { spec, at, dirX, dirZ } = e
    const r = spec.radius
    const floor = this.ground(at.x, at.z)
    const low = marksGround(at.y - floor, e.wall)
    if (low) {
      const m = MARKS[spec.id]
      const life = spec.zone ? spec.zone.time + 1.6 : m.life
      this.marks.add(m.kind, at.x, floor, at.z, this.slope(at.x, at.z), r * m.k, life, m.ring)
    }
    const c = plumes()
    const y = Math.max(at.y, floor + 0.15)
    BURST[spec.id](this, c, at.x, y, at.z, low ? floor : at.y - 40, r, dirX, dirZ)
  }

  private slope(x: number, z: number): THREE.Vector3 {
    const h = 0.6
    return this.n.set(this.ground(x - h, z) - this.ground(x + h, z), 2 * h, this.ground(x, z - h) - this.ground(x, z + h)).normalize()
  }

  /** `n` pieces thrown out of a burst, most of them the way the shell was going. */
  throwOut(ice: boolean, n: number, x: number, y: number, z: number, dirX: number, dirZ: number, v: number, size: number): void {
    const to = ice ? this.ice : this.rocks
    for (let i = Math.max(1, Math.round(n * this.share)); i > 0; i--) {
      const a = Math.random() * TAU, s = v * (0.35 + Math.random() * 0.75)
      const px = x + Math.cos(a) * 0.4, pz = z + Math.sin(a) * 0.4
      to.add(px, y + 0.15, pz, Math.cos(a) * s + dirX * v * 0.4, v * (0.5 + Math.random() * 0.75), Math.sin(a) * s + dirZ * v * 0.4, 1.4 + Math.random() * 1.6, size * (0.4 + Math.random() ** 2 * 0.9), this.ground(px, pz))
    }
  }

  after(s: number, go: () => void): void {
    this.later.push({ at: this.time + s, go })
  }

  height(x: number, z: number): number {
    return this.ground(x, z)
  }

  /** A blade went through somebody. */
  cut(e: CannonEvent & { type: 'cut' }): void {
    const c = plumes()
    if (!c) return
    const { at, dirX, dirZ } = e
    for (const s of [-1, 1]) c.wisp(at.x, at.y, at.z, dirX * 9 + dirZ * s * 5, 1 + rnd(), dirZ * 9 - dirX * s * 5, 0.24, 0.4, at.y - 40, 4, 0xf2fafa, 0.8)
  }

  // ---- what goes on ----

  /** A pool that burns: low flames over it, smoke from its rim. `due` counts up between them. */
  burning(z: Pool, due: number, dt: number): number {
    const c = plumes()
    const strong = Math.min(1, z.left / 1.5)
    let next = due + dt * (3 + z.radius * 3.2) * this.share * strong
    while (next >= 1) {
      next--
      if (!c) continue
      const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * z.radius * 0.85
      const x = z.x + Math.cos(a) * r, zz = z.z + Math.sin(a) * r, y = this.ground(x, zz)
      if (Math.random() < 0.72) c.burning(x, y + 0.05, zz, 0, 0, 0.55 + Math.random() * 0.5, 1.1 * strong + 0.3, y)
      else c.smoke(x, y + 0.7, zz, rnd(0.3), 1.2, rnd(0.3), 2.2, 1.3, y, 0x3a332e, 0.34 * strong, 1)
    }
    return next
  }

  /** Spray torn off a running wave; `half` its width. */
  spray(x: number, z: number, dirX: number, dirZ: number, half: number, high: number, due: number, dt: number): number {
    const c = plumes()
    let next = due + dt * 26 * this.share
    while (next >= 1) {
      next--
      if (!c) continue
      const u = rnd(half * 0.95), px = x + dirZ * u + dirX * 0.4, pz = z - dirX * u + dirZ * 0.4, y = this.ground(px, pz)
      if (Math.random() < 0.6) c.smoke(px, y + high * (0.6 + Math.random() * 0.4), pz, dirX * 7 + rnd(), 2 + Math.random() * 2, dirZ * 7 + rnd(), 0.6, 0.6, y, 0xe2f1f7, 0.6, -5)
      else c.smoke(px, y + 0.25, pz, dirX * 5 + rnd(), 0.6, dirZ * 5 + rnd(), 0.8, 0.9, y, 0xd4e8f0, 0.5, -0.6)
    }
    return next
  }

  /** Wet ground behind it. */
  wet(x: number, z: number, half: number): void {
    this.marks.add('wet', x, this.ground(x, z), z, this.slope(x, z), half, 7, 0)
  }

  clear(): void {
    this.marks.clear()
    this.rocks.clear()
    this.ice.clear()
    this.later.length = 0
  }

  dispose(): void {
    this.later.length = 0
    this.marks.dispose()
    this.rocks.dispose()
    this.ice.dispose()
  }

  info(): { marks: number; splinters: number } {
    return { marks: this.marks.made, splinters: this.rocks.live + this.ice.live }
  }
}

type Burst = (v: CannonImpactVfx, c: Plumes | null, x: number, y: number, z: number, floor: number, r: number, dirX: number, dirZ: number) => void

/** Dust rolling outward from a ring of radius `at`. */
function dustRing(c: Plumes, n: number, x: number, z: number, floor: number, at: number, speed: number, size: number, hex: number, strength: number): void {
  for (let i = c.count(n); i > 0; i--) {
    const a = (i / n) * TAU + rnd(0.4), s = speed * (0.75 + Math.random() * 0.5)
    c.smoke(x + Math.sin(a) * at, floor + 0.25, z + Math.cos(a) * at, Math.sin(a) * s, 0.7 + Math.random(), Math.cos(a) * s, 1.1 + Math.random() * 0.8, size * (0.8 + Math.random() * 0.4), floor, hex, strength, 0.35)
  }
}

const BURST: Readonly<Record<AmmoId, Burst>> = {
  'magma-mortar'(v, c, x, y, z, floor, r, dx, dz) {
    c?.fireball(x, y + 0.4, z, floor, r * 0.55)
    // gouts of melt thrown up, that fall back round the pool
    if (c) for (let i = c.count(7); i > 0; i--) {
      const a = Math.random() * TAU, s = 2 + Math.random() * 3.5
      c.flame(x, y + 0.2, z, Math.cos(a) * s, 7 + Math.random() * 5, Math.sin(a) * s, 0.55 + Math.random() * 0.3, 0.8, floor, 1.9, -9)
    }
    v.throwOut(false, 6, x, y, z, dx, dz, 6, 0.28)
  },
  'ember-scattershot'(v, c, x, y, z, floor, r, dx, dz) {
    if (!c) return
    c.glow(x, y + 0.2, z, 0.16, 1.9, 0xff9a45, 0.5)
    for (let i = c.count(2); i > 0; i--) c.flame(x, y, z, dx * 3 + rnd(2), 2.5 + Math.random() * 2, dz * 3 + rnd(2), 0.4 + Math.random() * 0.25, 0.55 + r * 0.15, floor, 1.6, 1)
    if (Math.random() < 0.6) c.smoke(x, y + 0.3, z, rnd(0.5), 1, rnd(0.5), 1.2, 0.8, floor, 0x4a423c, 0.4, 0.8)
    if (Math.random() < 0.4) v.throwOut(false, 1, x, y, z, dx, dz, 4, 0.14)
  },
  'frost-lance'(v, c, x, y, z, floor, r, dx, dz) {
    if (c) {
      c.glow(x, y + 0.4, z, 0.2, 4.2, 0x9fe4ff, 0.8)
      dustRing(c, 9, x, z, floor, 0.4, r * 3.2, 1.1, 0xd9f1fb, 0.6)
      for (let i = c.count(4); i > 0; i--) c.smoke(x, y + 0.3, z, rnd(1.5), 3 + i, rnd(1.5), 1.1, 1, floor, 0xe6f6fc, 0.55, -1.2)
    }
    v.throwOut(true, 20, x, y, z, dx, dz, 7.5, 0.34)
  },
  'surge-wave'(_v, c, x, y, z, floor, r) {
    c?.burst(x, y, z, floor, r * 0.8)
    if (c) dustRing(c, 7, x, z, floor, 0.6, r * 2.4, 1.2, 0xdcecf3, 0.55)
  },
  'shatter-boulder'(v, c, x, y, z, floor, r, dx, dz) {
    if (c) {
      c.glow(x, y + 0.2, z, 0.12, 3.6, 0xffd9a0, 0.55)
      dustRing(c, 14, x, z, floor, 0.5, r * 3.6, 1.9, 0xa28c69, 0.7)
      // earth thrown up and on, the way the rock was going
      for (let i = c.count(13); i > 0; i--) c.smoke(x, y + 0.2, z, dx * i * 0.45 + rnd(2.4), 3.5 + i * 0.75, dz * i * 0.45 + rnd(2.4), 1 + Math.random() * 0.7, 1.55, floor, 0x7b6748, 0.72, -3.6)
    }
    v.throwOut(false, 26, x, y, z, dx, dz, 8.5, 0.6)
  },
  'quake-mortar'(v, c, x, y, z, floor, r) {
    if (c) {
      c.glow(x, y + 0.3, z, 0.25, 4, 0xa8ff70, 0.5)
      for (let i = c.count(5); i > 0; i--) c.smoke(x, y + 0.2, z, rnd(1), 4 + i * 1.5, rnd(1), 1.2, 1.2, floor, 0x857250, 0.7, -3)
    }
    // the shock runs outward: the ground jumps in one ring after another
    for (const k of [0.3, 0.6, 0.9])
      v.after(k * 0.36, () => {
        const p = plumes()
        if (p) dustRing(p, 6 + k * 9, x, z, floor, r * k, 1.4, 1.15 + k * 0.4, 0xa28c69, 0.6)
        for (let i = 0; i < 4 + k * 6; i++) {
          const a = Math.random() * TAU, px = x + Math.cos(a) * r * k, pz = z + Math.sin(a) * r * k
          v.throwOut(false, 1, px, v.height(px, pz), pz, 0, 0, 4.2, 0.24)
        }
      })
  },
  'cyclone-push'(v, c, x, y, z, floor, r, dx, dz) {
    if (c) {
      c.gust(x, z, floor, r * 0.75)
      // a whirl that stands a moment and opens
      for (let i = c.count(9); i > 0; i--) c.coil(x, y + 0.2 + i * 0.32, z, 0.6 + i * 0.2, 9 + Math.random() * 3, 1.2, 0.75 + Math.random() * 0.35, 0.8, floor, 2.4, 0xf0f8f8, 0.62, 1.3)
      dustRing(c, 8, x, z, floor, r * 0.3, r * 2.2, 1.4, 0xc9b899, 0.42)
    }
    v.throwOut(false, 5, x, y, z, dx, dz, 7, 0.14)
  },
  'razor-volley'(v, c, x, y, z, floor, _r, dx, dz) {
    if (c) {
      c.smoke(x, y + 0.1, z, dx * 3, 1.6, dz * 3, 0.8, 0.8, floor, 0xbfae8c, 0.5, -0.5)
      c.wisp(x, y + 0.2, z, dx * 8, 2, dz * 8, 0.3, 0.5, floor, 4, 0xf0f8f8, 0.6)
    }
    v.throwOut(false, 1, x, y, z, dx, dz, 5, 0.12)
  },
}

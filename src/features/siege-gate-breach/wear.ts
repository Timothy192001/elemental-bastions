// The gate's wear in one raid: reads the gate's health and who struck it, once a frame, and lays marks, throws bits and
// sounds cues. Nothing of the raid is written. Made with the raid; `dispose` takes everything away again.
import type * as THREE from 'three'
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import { RAMPART } from '../../bases/city-expansion/wall-defense/index.ts'
import { RAID, RAIDERS, type CityDefense, type CityDefenseOptions, type FirePot, type Raider } from '../../bases/integration/city-defense/index.ts'
import { GateBits } from './bits.ts'
import { FRESH, MarkSheet, wearMaterial, wearTexture } from './marks.ts'
import { GATE, GateVoice, SHAPE, SURFACES, WearBook, damageOf, kindOf, onLeaf, onStone, sizeOf, sootAt, type GateCue, type GateShape, type Spot, type Surface, type Tier, type Wear } from './rules.ts'

const GATE_ID = 'war-gate'
/** Raiders told apart by number; more than this are never in a raid at once. */
const SLOTS = 256
/** A tab that was away: no more than this is made up for (s). */
const LONGEST = 1
/** Places tried for a mark; the one furthest from the others is taken. */
const TRIES = 4

/** What of the raid is its own business, and only read. */
type Inside = { o?: Partial<CityDefenseOptions>; time?: number }

export class GateWear {
  readonly raid: CityDefense
  readonly foe: FactionId
  readonly sheets: Readonly<Record<Surface, MarkSheet>>
  readonly books: Readonly<Record<Surface, WearBook<Spot>>>
  readonly soot: MarkSheet
  readonly bits: GateBits
  /** cues given so far, for scripts */
  readonly heard: Record<string, number> = {}
  private readonly shape: GateShape
  private readonly part: { hp: number; maxHp: number }
  private readonly material: THREE.MeshStandardMaterial
  private readonly atlas: THREE.DataTexture
  private readonly rnd: () => number
  private readonly voice: GateVoice
  private readonly inside: Inside
  private readonly ids = new Int32Array(SLOTS).fill(-1)
  private readonly since = new Float32Array(SLOTS)
  private readonly struck: Raider[] = []
  /** the pots in the air at the last look */
  private readonly before: FirePot[] = []
  private hp: number
  private clock: number
  /** while a mark is made: who by, how hard, how bad the gate is, and the last kind laid */
  private by: Raider | null = null
  private force = 0
  private damage = 0
  private made: Wear | null = null
  private loud = false
  /** a layer for each surface, made once: a blow makes none */
  private readonly layers = { left: (n: number) => this.lay('left', n), right: (n: number) => this.lay('right', n), stone: (n: number) => this.lay('stone', n) } satisfies Record<Surface, (n: number) => Spot>

  constructor(raid: CityDefense, picture: Uint8Array<ArrayBuffer>, edge: number) {
    this.raid = raid
    this.inside = raid as unknown as Inside
    const { o } = this.inside
    const tier: Tier = o?.quality ?? 'low'
    const seed = o?.seed ?? 1
    this.foe = RAIDERS[raid.walls.faction]
    const part = raid.city.walls.parts.find((p) => p.id === GATE_ID)
    const hinges = leavesOf(raid)
    if (!part || !hinges) throw new Error('the raid has no War Gate that is known here')
    this.part = part
    const { gate } = raid.walls.space.plan
    this.shape = { half: gate.maxX, clear: RAMPART.gate.clear, face: gate.maxZ }
    this.rnd = makeRng(seed * 211 + 9)
    this.atlas = wearTexture(picture, edge)
    this.material = wearMaterial(this.atlas, edge, raid.walls.faction)
    const sheet = (s: string, most: number, to: THREE.Object3D): MarkSheet => {
      const m = new MarkSheet(s, most, this.material)
      to.add(m.mesh)
      return m
    }
    this.sheets = { left: sheet('left', GATE.leaf[tier], hinges[0]), right: sheet('right', GATE.leaf[tier], hinges[1]), stone: sheet('stone', GATE.stone[tier], raid.group) }
    this.books = { left: new WearBook(GATE.leaf[tier]), right: new WearBook(GATE.leaf[tier]), stone: new WearBook(GATE.stone[tier]) }
    this.soot = sheet('soot', GATE.soot, raid.group)
    this.bits = new GateBits(GATE.bits[tier], seed, FRESH[raid.walls.faction])
    raid.group.add(this.bits.mesh)
    this.hp = part.hp
    this.clock = this.time
    this.damage = damageOf(part.hp, part.maxHp)
    this.voice = new GateVoice(this.foe, seed, this.damage)
    this.watch()
    this.struck.length = 0
    this.follow()
    this.loud = true
  }

  /** The raid's own clock: it stands still when the raid does. */
  private get time(): number {
    return this.inside.time ?? 0
  }

  /** Once a frame, however much of the raid's time has gone by. */
  update(): void {
    const now = this.time
    const dt = Math.min(LONGEST, Math.max(0, now - this.clock))
    this.clock = now
    const { hp, maxHp } = this.part
    this.made = null
    if (dt > 0 || hp !== this.hp) {
      this.watch()
      const lost = (this.hp - hp) / maxHp
      this.damage = damageOf(hp, maxHp)
      if (lost > 0) this.blow(lost)
      if (hp !== this.hp) this.follow()
      this.hp = hp
      this.fires()
      this.voice.update(dt, this.damage, this.made, this.raid.raid.phase === 'wave' && hp > 0, this.tell)
    }
    for (const s of SURFACES) this.sheets[s].step(dt)
    this.soot.step(dt)
    this.bits.step(dt)
  }

  /** Whoever has struck since the last look: his count of seconds since has begun again. */
  private watch(): void {
    this.struck.length = 0
    for (const r of this.raid.raid.raiders) {
      const i = r.id % SLOTS
      if (this.ids[i] === r.id && r.since < this.since[i] && r.kind !== 'torch' && r.arrived && Math.abs(r.x) < SHAPE.turret.from) this.struck.push(r)
      this.ids[i] = r.id
      this.since[i] = r.since
    }
  }

  private blow(lost: number): void {
    let ram: Raider | null = null
    for (const r of this.struck) ram ??= r.kind === 'ram' ? r : null
    this.by = ram
    this.force = ram ? 1 : Math.min(1, lost / 0.04)
    const from = ram ?? this.struck[0]
    if (!from) return
    const x = Math.max(-this.shape.half + 0.4, Math.min(this.shape.half - 0.4, from.x))
    const z = this.raid.walls.space.plan.gate
    this.bits.burst('splinter', x, ram ? 1.6 : 1.3, (z.minZ + z.maxZ) / 2 + SHAPE.plank, 0, 1, ram ? 9 : 2)
  }

  /** The three books to the gate's health; a mark for each blow that made it worse. */
  private follow(): void {
    for (const s of SURFACES) {
      const book = this.books[s]
      book.follow(this.damage, this.layers[s])
      this.sheets[s].show(book.shown)
    }
  }

  private lay(s: Surface, n: number): Spot {
    const { rnd, foe, damage } = this
    const kind = kindOf(s, n, foe)
    const r = sizeOf(kind, this.force, damage, rnd())
    let best: Spot | null = null
    let room = -1
    for (let i = 0; i < TRIES; i++) {
      const spot = this.place(s, kind, r, n)
      let near = Infinity
      for (const o of this.books[s].marks) if (o.yaw === spot.yaw) near = Math.min(near, (o.x - spot.x) ** 2 + (o.y - spot.y) ** 2 + (o.z - spot.z) ** 2)
      if (near > room) [room, best] = [near, spot]
    }
    // (fire licks up, whichever way it is turned)
    best!.flip = Math.floor(rnd() * 4) & (kind === 'scorch' ? 1 : 3)
    this.sheets[s].lay(kind, best!)
    this.made = kind
    // (what flies off the doors is thrown by `blow`, where the blow fell)
    if (s === 'stone' && this.loud) this.bits.burst(kind, best!.x, best!.y, best!.z, Math.sin(best!.yaw), Math.cos(best!.yaw), 5)
    return best!
  }

  private place(s: Surface, kind: Wear, r: number, n: number): Spot {
    const { rnd, shape, foe } = this
    const ram = this.by !== null
    const high = ram ? 1.1 + rnd() * 1.2 : 0.7 + rnd() * 2.1 + rnd() * this.damage * 1.2
    if (s === 'stone') return onStone(shape, rnd() < 0.5 ? -1 : 1, 1.2 + rnd() * 2.6, r, [rnd(), rnd(), kind === 'scorch' ? 0 : rnd()])
    // whoever struck on this side of the middle; without one (a fire, an engine) anywhere
    let hit: Raider | null = null
    for (const o of this.struck) if (o.x < 0 === (s === 'left') && (!hit || rnd() < 0.5)) hit = o
    const x = hit ? shape.half - Math.abs(hit.x) + (rnd() - 0.5) * 1.6 : 0.4 + rnd() * (shape.half - 0.6)
    const inside = kind === 'splinter' && this.damage > GATE.through && n % 4 === 3
    // wind cuts long and thin, along the grain
    const cut = kind === 'splinter' && foe === 'gale'
    const spot = onLeaf(s, shape, x, high, r, inside, kind === 'frost' ? rnd() * 6.28 : (rnd() - 0.5) * 0.2, cut ? 1.5 : kind === 'splinter' ? 1.2 : 1)
    if (cut) spot.rx *= 0.7
    return spot
  }

  /** A pot that is gone from the air has broken where it was thrown. */
  private fires(): void {
    const { pots } = this.raid.raid
    for (const p of this.before) {
      if (pots.includes(p) || p.t < RAID.torch.flight || !p.at.startsWith('front-')) continue
      const spot = sootAt(this.shape, p.toX, p.toY, 0.95 + this.rnd() * 0.35, this.rnd())
      if (spot && this.soot.lay('scorch', spot)) this.made ??= 'scorch'
    }
    this.before.length = 0
    for (const p of pots) this.before.push(p)
  }

  private readonly tell = (c: GateCue): void => {
    this.heard[c.cue] = (this.heard[c.cue] ?? 0) + 1
    this.inside.o?.onSound?.(c, { x: 0, z: this.shape.face })
  }

  /** For scripts. */
  info(): { damage: number; left: number; right: number; stone: number; soot: number; bits: number; step: number; heard: Record<string, number> } {
    const { left, right, stone } = this.sheets
    return { damage: this.damage, left: left.seen, right: right.seen, stone: stone.seen, soot: this.soot.seen, bits: this.bits.live, step: this.voice.step, heard: { ...this.heard } }
  }

  dispose(): void {
    for (const s of SURFACES) this.sheets[s].dispose()
    this.soot.dispose()
    this.bits.dispose()
    this.material.dispose()
    this.atlas.dispose()
  }
}

/** The hinges the two leaves swing on, the left one first. */
function leavesOf(raid: CityDefense): [THREE.Object3D, THREE.Object3D] | null {
  const found: THREE.Object3D[] = []
  raid.walls.group.traverse((o) => {
    if (o.name === 'wall-defense-gate' && o.parent) found.push(o.parent)
  })
  found.sort((a, b) => a.position.x - b.position.x)
  return found.length === 2 ? [found[0], found[1]] : null
}

// What a battered War Gate shows and sounds like (pure): how many marks its lost health is worth, which kind a blow
// leaves, where on the doors or the masonry it goes, and the cues. `damage` is the share of the gate's health that is
// gone, 0 whole .. 1 fallen.
import { clamp, makeRng, type FactionId } from '../../bases/core/index.ts'

export type Tier = 'low' | 'medium' | 'high'
/** Torn planks; soot; cracks white with frost; stone broken away. In the order of the picture's cells. */
export type Wear = 'splinter' | 'scorch' | 'frost' | 'chip'
export const WEAR: readonly Wear[] = ['splinter', 'scorch', 'frost', 'chip']
/** The two leaves, hinged at -x and at +x, and the masonry round them. */
export type Surface = 'left' | 'right' | 'stone'
export const SURFACES: readonly Surface[] = ['left', 'right', 'stone']

export const GATE = {
  /** marks at most: on one leaf, and on the stone */
  leaf: { low: 10, medium: 17, high: 24 } as Readonly<Record<Tier, number>>,
  stone: { low: 9, medium: 16, high: 22 } as Readonly<Record<Tier, number>>,
  /** soot of fire pots on the turrets, on top of those */
  soot: 6,
  /** splinters and chips in the air at once */
  bits: { low: 16, medium: 32, high: 48 } as Readonly<Record<Tier, number>>,
  /** below 1: the first blows show at once, the last ones add less */
  curve: 0.8,
  /** a crew's work takes a mark away only when this many are too many, so one blow and one nail do not flicker */
  slack: 1,
  /** every third mark is the attackers' own */
  own: 3,
  /** from here on some planks are split right through and show it in the yard too */
  through: 0.45,
  /** soot glows this long (s) */
  embers: 7,
  /** a pot that bursts no further than this from the gate's middle soots the turret beside it (m) */
  potNear: 12,
} as const

/** The rampart gate as `rampartVisuals.ts` draws it, in metres; a leaf's x runs from its hinge to the middle. */
export const SHAPE = { spring: 3.3, plank: 0.106, turret: { from: 5.5, to: 8.5, out: 1.7, foot: 1.15 } } as const

const need = (v: number): number => clamp(Number.isFinite(v) ? v : 0, 0, 1)

export const damageOf = (hp: number, maxHp: number): number => (maxHp > 0 ? need(1 - hp / maxHp) : 0)

/** How many of `most` marks this much damage is worth: none on a whole gate, one from the first scratch. */
export const marksFor = (damage: number, most: number): number => (need(damage) <= 0.002 ? 0 : Math.max(1, Math.round(most * need(damage) ** GATE.curve)))

/** The kind of the `n`th mark on a surface, by who strikes. Timber splinters and stone chips under everybody. */
export function kindOf(surface: Surface, n: number, foe: FactionId): Wear {
  if (n % GATE.own === 1) {
    if (foe === 'flame') return 'scorch'
    if (foe === 'tide') return 'frost'
  }
  return surface === 'stone' ? 'chip' : 'splinter'
}

/** Half a mark's width (m). `force` 0 a blade .. 1 a ram. */
export const sizeOf = (kind: Wear, force: number, damage: number, luck: number): number =>
  (kind === 'chip' ? 0.24 : kind === 'splinter' ? 0.34 : 0.42) * (0.7 + luck * 0.65) * (1 + need(force) * 0.7 + need(damage) * 0.35)

/** One mark: its middle on the surface's own frame, which way it faces (yaw), its size, its roll, and how the
 *  picture is turned about: 1 left and right, 2 up and down, 3 both. */
export interface Spot { x: number; y: number; z: number; yaw: number; rx: number; ry: number; roll: number; flip: number }

/** How high a leaf is at `x` from its hinge, as its planks are cut. */
export const leafTop = (x: number, width: number, clear: number): number => SHAPE.spring + Math.sqrt(Math.max(0, 1 - ((width - x) / width) ** 2)) * (clear - SHAPE.spring) - 0.05

export interface GateShape {
  /** half the opening, its height, and the wall's outer face */
  half: number
  clear: number
  face: number
}

/**
 * A place on a leaf for a blow that came in at `across` metres from the hinge and `high` metres up. `inside`: on the
 * yard's side. The leaf's own frame; the right leaf is the left one turned round, so its outer face looks along -z.
 */
export function onLeaf(side: 'left' | 'right', g: GateShape, across: number, high: number, r: number, inside: boolean, roll: number, long = 1): Spot {
  const x = clamp(across, r * 0.6, g.half - r * 0.95)
  const y = clamp(high, r * long + 0.08, Math.max(r * long + 0.08, leafTop(x, g.half, g.clear) - r * long * 0.9))
  const front = (side === 'left') !== inside
  return { x, y, z: front ? SHAPE.plank : -SHAPE.plank, yaw: front ? 0 : Math.PI, rx: r, ry: r * long, roll, flip: 0 }
}

/** A place on the masonry: a turret's front or the side it turns to the passage. `side` -1 or 1; `luck` thrice 0-1. */
export function onStone(g: GateShape, side: number, high: number, r: number, luck: readonly [number, number, number]): Spot {
  const t = SHAPE.turret
  const y = clamp(high, t.foot + r, 4.4)
  const roll = luck[2] * Math.PI * 2
  if (luck[0] < 0.55) return { x: side * (t.from + r + luck[1] * (t.to - t.from - r * 2)), y, z: g.face + t.out + 0.012, yaw: 0, rx: r, ry: r, roll, flip: 0 }
  const k = Math.min(r, t.out * 0.45)
  // (each turret looks across the passage at the other)
  return { x: side * (t.from - 0.012), y, z: g.face + k + luck[1] * (t.out - k * 2), yaw: (-side * Math.PI) / 2, rx: k, ry: k, roll, flip: 0 }
}

/** A fire pot burst beside the gate: soot up the turret's far side, or null when that was too far off. */
export function sootAt(g: GateShape, potX: number, potY: number, r: number, luck: number): Spot | null {
  const t = SHAPE.turret
  if (Math.abs(potX) > GATE.potNear) return null
  const side = potX < 0 ? -1 : 1
  const k = Math.min(r, t.out * 0.5)
  return { x: side * (t.to + 0.012), y: clamp(potY - 0.6 + luck, t.foot + r, 8), z: g.face + t.out * 0.5, yaw: (side * Math.PI) / 2, rx: k, ry: r, roll: 0, flip: 0 }
}

/** The marks of one surface, the newest last. Mending takes the newest away; a new blow opens an old place again. */
export class WearBook<T> {
  readonly marks: T[] = []
  /** how many of them are to be seen */
  shown = 0
  readonly most: number

  constructor(most: number) {
    this.most = most
  }

  /** Brings the book to this much damage. `make` is asked for each mark that has never been there. */
  follow(damage: number, make: (n: number) => T): number {
    const want = marksFor(damage, this.most)
    const was = this.shown
    if (want > this.shown) {
      while (this.marks.length < want) this.marks.push(make(this.marks.length))
      this.shown = want
    } else if (want === 0 || want < this.shown - GATE.slack) this.shown = want
    return this.shown - was
  }
}

// ---- sound ----

export type GateCue = { by: 'siege'; cue: 'splinter' | 'creak' | 'collapse'; size: number } | { by: 'element'; cue: 'crumble' | 'crack' | 'sizzle' | 'ignite' | 'blade' | 'thump' | 'shatter'; size: number }

export const SOUND = {
  /** the gate gives with a sound of its own here; the raid itself sounds at 0.12, 0.4 and 0.72 */
  steps: [0.25, 0.55, 0.85],
  /** and is ready to again once it has been mended this far below */
  back: 0.06,
  /** seconds between two small ones */
  gap: 0.7,
  /** from here on the gate groans by itself while it is fought for, every so many seconds */
  groans: 0.62,
  every: [5, 9],
} as const

const OWN: Readonly<Record<FactionId, (size: number) => GateCue>> = {
  flame: (size) => ({ by: 'element', cue: 'ignite', size }),
  tide: (size) => ({ by: 'element', cue: 'crack', size }),
  stone: (size) => ({ by: 'element', cue: 'crumble', size }),
  gale: (size) => ({ by: 'element', cue: 'blade', size }),
}
const MARKED: Readonly<Record<Wear, GateCue>> = {
  splinter: { by: 'siege', cue: 'splinter', size: 0.35 },
  scorch: { by: 'element', cue: 'sizzle', size: 0.4 },
  frost: { by: 'element', cue: 'crack', size: 0.4 },
  chip: { by: 'element', cue: 'crumble', size: 0.4 },
}

/** Says when the gate is heard. Its clock is the raid's. */
export class GateVoice {
  private readonly foe: FactionId
  private readonly rnd: () => number
  /** how many of the steps are behind it */
  step = 0
  private quiet = 0
  private groan: number = SOUND.every[0]

  constructor(foe: FactionId, seed: number, damage = 0) {
    this.foe = foe
    this.rnd = makeRng(seed * 71 + 5)
    // (come upon a gate that is broken already: nothing breaks now)
    while (this.step < SOUND.steps.length && damage >= SOUND.steps[this.step]) this.step++
  }

  /** `mark`: the kind just made, if any; `fought`: a wave is at the gate. */
  update(dt: number, damage: number, mark: Wear | null, fought: boolean, tell: (c: GateCue) => void): void {
    this.quiet = Math.max(0, this.quiet - dt)
    let gave = false
    while (this.step < SOUND.steps.length && damage >= SOUND.steps[this.step]) {
      this.step++
      gave = true
    }
    if (gave) {
      const size = 0.7 + this.step * 0.15
      tell({ by: 'siege', cue: 'splinter', size })
      tell(OWN[this.foe](size))
      if (this.step === SOUND.steps.length) tell({ by: 'element', cue: 'crumble', size: 1 })
      this.quiet = SOUND.gap
    } else if (mark && this.quiet <= 0) {
      tell(MARKED[mark])
      this.quiet = SOUND.gap
    }
    while (this.step > 0 && damage < SOUND.steps[this.step - 1] - SOUND.back) this.step--
    if (!fought || damage < SOUND.groans || damage >= 1) return
    this.groan -= dt
    if (this.groan > 0) return
    this.groan = SOUND.every[0] + this.rnd() * (SOUND.every[1] - SOUND.every[0])
    tell({ by: 'siege', cue: 'creak', size: 0.6 + damage * 0.5 })
  }
}

// Where the camera stands when a boulder of the siege field is between it and the hero, and which boulders are left out of the
// picture for it. Pure: no Three.js, no page.
//
// The game's own camera takes a rock for a wall and stops before it. With a rock right behind the hero that is over their head,
// looking straight down. Here it stays where it would be on open ground; `cut.ts` leaves the rock out while it is in between.
import { REACH, feelWalls, lookStep, stepReach } from '../../game/camera.ts'
import type { Circle } from '../../game/sim.ts'

export const ROCK = {
  /** the game's usual distance (m) and tip (rad) until its own have been seen, and what is believed of them */
  usual: 6,
  least: 4,
  most: 12,
  tip: 0.4,
  tipLeast: 0.22,
  tipMost: 1.15,
  /** how fast the usual distance follows a camera that has come nearer (share of the gap a second): it may only be on its way out */
  learn: 0.7,
  /** nothing is done for less than this (m) */
  gain: 0.05,
  /** from this much more room on (m) the place is all ours */
  whole: 0.9,
  /** how fast the eye comes nearer again, and how fast a rock goes and comes back (share of the gap a second) */
  in: 7,
  fade: 14,
  /** a filmed moment (an Ultimate, the last blow) has carried the camera this far (m) from where the game follows the hero */
  filmed: 1.6,
  /** the eye's height over the feet, and the least it may be; where it looks: past the hero, over their feet (as in the game) */
  up: 1.45,
  low: 0.85,
  ahead: 0.8,
  aim: 1.25,
} as const

/** What is left out: a rock that comes this near (m) to the sight line at the hero, and this much wider per metre toward the
 *  eye; `soft`: over how much of that it goes; `drawn`: the circle's radius over the drawn one's. */
export const CUT = { near: 0.15, wide: 0.17, soft: 0.5, start: 0.2, drawn: 1 / 1.12 } as const

/** One of the field's rocks or ridges, as the siege lays them (`SiegeGround.field.obstacles`). */
export interface Laid { kind: string; a: { x: number; z: number }; b: { x: number; z: number }; radius: number }

/** Is this one of the circles that `fixedCircles` made of a rock or a ridge? */
export function isRock(c: Circle, field: readonly Laid[]): boolean {
  for (let i = 0; i < field.length; i++) {
    const o = field[i]
    if (o.kind === 'tower' || Math.abs(o.radius - c.r) > 1e-6) continue
    const dx = o.b.x - o.a.x
    const dz = o.b.z - o.a.z
    const ll = dx * dx + dz * dz
    const t = ll > 0 ? Math.max(0, Math.min(1, ((c.x - o.a.x) * dx + (c.z - o.a.z) * dz) / ll)) : 0
    const x = o.a.x + dx * t - c.x
    const z = o.a.z + dz * t - c.z
    if (x * x + z * z < 1e-4) return true
  }
  return false
}

const smooth = (u: number): number => {
  const v = Math.max(0, Math.min(1, u))
  return v * v * (3 - 2 * v)
}

/** How much of a drawn rock (middle x, z, drawn radius r) is left out for the hero at (hx, hz) and the eye at (ex, ez): 0..1.
 *  `cut.ts` says the same to the graphics card. */
export function left(hx: number, hz: number, ex: number, ez: number, x: number, z: number, r: number): number {
  const dx = ex - hx
  const dz = ez - hz
  const len = Math.max(1e-3, Math.sqrt(dx * dx + dz * dz))
  const along = ((x - hx) * dx + (z - hz) * dz) / len
  const t = Math.min(len, Math.max(0, along))
  const px = x - hx - (dx / len) * t
  const pz = z - hz - (dz / len) * t
  const edge = r * CUT.drawn + CUT.near + CUT.wide * t
  return smooth((edge - Math.sqrt(px * px + pz * pz)) / CUT.soft + 1) * smooth(along / CUT.start)
}

/** The game's camera as it was last seen with nothing in its way, and ours now. */
export interface Eye {
  full: number
  tip: number
  /** of a look by hand (up or down), what is still to come */
  owed: number
  /** how far back it stands (m), how much of the place is ours, and how far the rocks have gone (0..1) */
  dist: number
  own: number
  gone: number
}
export const newEye = (): Eye => ({ full: ROCK.usual, tip: ROCK.tip, owed: 0, dist: 0, own: 0, gone: 0 })

/**
 * One frame. The hero is at (x, z) looking along `yaw`; the game has the eye `game` m from them and `up` m over their feet;
 * `side`: its step over the shoulder. `all`: what the game's camera takes for solid; `hard`: that without the rocks.
 */
export function step(e: Eye, x: number, z: number, yaw: number, side: number, game: number, up: number, all: readonly Circle[], hard: readonly Circle[], dt: number): void {
  const sin = Math.sin(yaw)
  const cos = Math.cos(yaw)
  const cx = x - sin * e.full + cos * side
  const cz = z - cos * e.full - sin * side
  const reach = Math.sqrt(e.full * e.full + side * side)
  const shut = feelWalls(x, z, cx, cz, all)
  const free = shut < reach - ROCK.gain ? feelWalls(x, z, cx, cz, hard) : shut
  const rock = free > shut + ROCK.gain
  const tip = lookStep(e.owed, dt)
  e.owed -= tip
  e.tip = Math.max(ROCK.tipLeast, Math.min(ROCK.tipMost, e.tip + tip))
  if (shut >= reach - ROCK.gain && game > REACH.riseFrom) {
    // nothing in the way: this is how the game would have it
    const back = Math.sqrt(Math.max(0, game * game - side * side))
    const k = back > e.full ? 1 : 1 - Math.exp(-ROCK.learn * dt)
    e.full = Math.max(ROCK.least, Math.min(ROCK.most, e.full + (back - e.full) * k))
    if (e.own === 0) {
      e.tip = Math.max(ROCK.tipLeast, Math.min(ROCK.tipMost, Math.atan2(up - ROCK.up, game)))
      e.owed = 0
    }
  }
  const to = rock ? Math.max(game, Math.min(free, reach)) : game
  const was = Math.max(e.dist, game)
  // (at once after a cut; with no time gone by, as in a pause, it stays)
  const cut = e.dist === 0
  e.dist = cut ? to : dt <= 0 ? was : to > was ? stepReach(was, to, dt) : to + (was - to) * Math.exp(-ROCK.in * dt)
  e.own = e.dist - game > 0.02 ? smooth((e.dist - game) / ROCK.whole) : 0
  if (e.own === 0) e.dist = game
  const want = rock || e.own > 0 ? 1 : 0
  e.gone = cut ? want : e.gone + (want - e.gone) * (1 - Math.exp(-ROCK.fade * Math.max(0, dt)))
  if (want === 0 && e.gone < 0.01) e.gone = 0
}

/** How high the eye stands over the feet, `dist` m back with the view tipped by `tip` (as the game has it). */
export const height = (dist: number, tip: number): number => Math.max(ROCK.low, ROCK.up + Math.tan(tip) * dist + Math.max(0, REACH.riseFrom - dist) * REACH.rise)

/** How far the camera goes along with a hero `y` m off the ground (`desiredCamera` in the game). */
export const lift = (y: number): number => (y < 1.5 ? y * 0.5 : y - 0.75)

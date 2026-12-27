// When a siege grows dark and by how much, where its torches and lit windows are, and which of them get a real light.
// Pure: numbers in, numbers out. Metres, seconds, radians; colours linear unless they say otherwise.
import { makeRng, type FactionId, type Rng } from '../../bases/core/index.ts'

type Rgb = readonly [number, number, number]

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)
export const mix = (a: number, b: number, k: number): number => a + (b - a) * k
export const smooth = (from: number, to: number, v: number): number => {
  const t = clamp01((v - from) / (to - from))
  return t * t * (3 - 2 * t)
}

/** 0xrrggbb to linear. */
export function linear(hex: number): Rgb {
  const one = (v: number): number => {
    const c = v / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return [one((hex >> 16) & 255), one((hex >> 8) & 255), one(hex & 255)]
}

// ---- the siege's hour: 0 as it opens, 1 dusk, 2 night

export const CLOCK = {
  /** seconds of fighting until dusk, and until the night is there */
  dusk: 90,
  night: 170,
  /** past the wall the rest of the evening goes by so much faster */
  inside: 2.5,
  /** the hour in which the sun is gone and the moon not up: the one light changes places while it is out */
  swap: 1.4,
} as const

/** The hour after so many seconds. */
export function hourAfter(seconds: number): number {
  if (seconds <= 0) return 0
  if (seconds < CLOCK.dusk) return seconds / CLOCK.dusk
  return Math.min(2, 1 + (seconds - CLOCK.dusk) / (CLOCK.night - CLOCK.dusk))
}

/** What an hour does, 0..1 each. Made once and filled in again. */
export interface Hour {
  h: number
  /** how far toward dusk, and from there toward night */
  dusk: number
  night: number
  /** the one far light's strength, as a share of what it has at its height; whether it is the moon by now (0 or 1) */
  beam: number
  moon: number
  /** clouds, sun glow and disc: out while sun and moon change places */
  veil: number
  /** how far the sun has sunk, and the moon risen */
  down: number
  up: number
  /** the fireflies */
  flies: number
}
export const newHour = (): Hour => ({ h: 0, dusk: 0, night: 0, beam: 1, moon: 0, veil: 1, down: 0, up: 0, flies: 0 })

export function hourOf(h: number, out: Hour): Hour {
  const { swap } = CLOCK
  out.h = h
  out.dusk = smooth(0, 1, h)
  out.night = smooth(1, 2, h)
  out.moon = h >= swap ? 1 : 0
  out.beam = h < swap ? mix(1, 0.62, out.dusk) * (1 - smooth(0.95, swap, h)) : smooth(swap, 2, h)
  out.veil = h < swap ? 1 - smooth(0.85, swap - 0.02, h) : smooth(swap + 0.02, 2, h)
  out.down = smooth(0, swap, h)
  out.up = smooth(swap, 2, h)
  out.flies = smooth(1.05, 1.7, h)
  return out
}

/** Dusk and night over the siege field. Colours of light sRGB hex, of the sky as the dome takes them. */
export const DUSK = {
  sun: 0xff7a42, elevation: 7,
  hemiSky: 0x8f86ad, hemiGround: 0x5d4238, hemi: 1.5, env: 0.42, exposure: 1.12, fill: 0.14,
  fog: 0x7a5058,
  horizon: [0.86, 0.36, 0.17], mid: [0.36, 0.2, 0.31], zenith: [0.07, 0.08, 0.2],
  glow: [1, 0.46, 0.16], cloudLit: [0.86, 0.36, 0.22], cloudShade: [0.16, 0.12, 0.2],
  far: [0.72, 0.5, 0.56],
} as const
export const NIGHT = {
  /** cool, and bluer than it is red: `world-realism-v2` tells a moon from a sun by that */
  moon: 0xa9c0ff, power: 1.5, elevation: 42, azimuth: 225,
  hemiSky: 0x7288c4, hemiGround: 0x2a2c3c, hemi: 2.7, env: 0.12, exposure: 1.45, fill: 0.6,
  fog: 0x101827,
  horizon: [0.13, 0.17, 0.28], mid: [0.05, 0.075, 0.155], zenith: [0.012, 0.02, 0.06],
  glow: [0.6, 0.72, 0.95], cloudLit: [0.27, 0.33, 0.48], cloudShade: [0.045, 0.06, 0.1],
  /** how much light dust, smoke and thrown earth still catch */
  dust: 0.3,
  /** the sunlit gleam of the grass, and the rim round a fighter */
  blade: 0.02, rim: [0.55, 0.68, 1],
  /** the far hills, which no light of the field reaches: shares of their own colours */
  far: [0.13, 0.16, 0.3],
} as const
/** The moon's light is handed over as a colour this much darker times a strength this much greater. The same light on the
 *  field; but the sun shafts and the sun on dust, smoke and water take the colour alone, and would stay as bright as by day. */
export const SPLIT = 0.2

// ---- torches and windows

export type LampKind = 'wall' | 'pole'
export interface Lamp {
  x: number
  /** of the flame's foot */
  y: number
  z: number
  /** Which way it looks (its yaw), away from its wall. */
  yaw: number
  kind: LampKind
  /** the round tower it hangs on, by its middle; null: a flat wall */
  drum: { x: number; z: number } | null
  /** the part of the wall it falls with */
  part: string | null
  /** the hour in which somebody lights it, and its own place in the flicker */
  at: number
  phase: number
}
export interface Pane { x: number; y: number; z: number; yaw: number; w: number; h: number; at: number; phase: number }

export const LAMP = {
  /** heights of the flame's foot: on a wall, on a pole */
  wall: 3.7, pole: 2.35,
  /** how far it stands off its wall */
  off: 0.5,
  /** the first is lit in this hour, the last in that one; how long (hours) one takes to burn up */
  first: 0.28, last: 0.92, catch: 0.07,
  /** least room between two poles, and between a pole and what is solid */
  apart: 13, clear: 1.6,
  poles: 14,
} as const

/** A lamp's strength in an hour: it catches, burns low while there is daylight, and is at its best at night. */
export const lampLevel = (at: number, h: number): number => smooth(at, at + LAMP.catch, h) * mix(0.62, 1, smooth(0.8, 1.8, h))

interface Box { minX: number; maxX: number; minZ: number; maxZ: number }
export interface Building extends Box { id: string; height: number }
/** What the places are worked out from: `SiegeMatch`'s ground and walls. */
export interface Ground {
  parts: readonly { id: string; kind: string; box: Box; outX: number; outZ: number }[]
  turrets: readonly { x: number; z: number }[]
  lanes: readonly { line: readonly { x: number; z: number }[]; halfWidth: number }[]
  camp: Box
  buildings: readonly Building[]
  /** whether a body of this size fits there */
  open(x: number, z: number, r: number): boolean
}

const near = (list: readonly { x: number; z: number }[], x: number, z: number, d: number): boolean =>
  list.some((l) => (l.x - x) * (l.x - x) + (l.z - z) * (l.z - z) < d * d)

/** Outside the drum's foot, at the height of a torch. */
const DRUM = 2.95

export function siegeLamps(g: Ground, seed: number): Lamp[] {
  const rng = makeRng(seed + 6801)
  const out: Lamp[] = []
  const add = (x: number, y: number, z: number, yaw: number, more: Partial<Lamp> = {}): void => {
    out.push({ x, y, z, yaw, kind: 'wall', drum: null, part: null, at: mix(LAMP.first, LAMP.last, rng()), phase: rng(), ...more })
  }
  // the towers before the wall, then the wall between them, outside and in
  for (const t of g.turrets) add(t.x, LAMP.wall + 0.5, t.z - DRUM - LAMP.off, Math.PI, { drum: { x: t.x, z: t.z } })
  for (const p of g.parts) {
    if (p.kind === 'gate') continue
    const { minX, maxX, minZ, maxZ } = p.box
    const x = (minX + maxX) / 2
    const z = (minZ + maxZ) / 2
    if (p.outZ === -1) {
      if (maxX - minX < 6) continue
      if (!near(g.turrets, x, z, 5.5)) add(x, LAMP.wall, minZ - LAMP.off, Math.PI, { part: p.id })
      add(x, LAMP.wall, maxZ + LAMP.off, 0, { part: p.id })
    } else if (p.outX) {
      // every other one down the sides, looking into the yard
      const inner = p.outX > 0 ? minX - LAMP.off : maxX + LAMP.off
      if (/[135]$/.test(p.id) && !g.buildings.some((b) => inner > b.minX - 1 && inner < b.maxX + 1 && z > b.minZ - 1 && z < b.maxZ + 1)) {
        add(inner, LAMP.wall, z, p.outX > 0 ? -Math.PI / 2 : Math.PI / 2)
      }
    }
  }
  for (const b of g.buildings) {
    if (b.id === 'keep') for (const k of [-1, 1]) add((b.minX + b.maxX) / 2 + k * 2.6, 3.2, b.minZ - LAMP.off, Math.PI)
    else if (b.id.startsWith('gate-tower')) add((b.minX + b.maxX) / 2, 3.2, b.maxZ + LAMP.off, 0)
  }
  // poles: before the camp, and along the roads on alternating sides, never in a road nor against a rock
  const poles: Lamp[] = []
  const pole = (x: number, z: number): void => {
    if (poles.length >= LAMP.poles || !g.open(x, z, LAMP.clear) || g.lanes.some((l) => fromLine(l.line, x, z) < l.halfWidth + 0.4) || near(poles, x, z, LAMP.apart) || near(g.turrets, x, z, 8)) return
    const from = out.length
    add(x, LAMP.pole, z, 0, { kind: 'pole' })
    poles.push(out[from])
  }
  for (const x of [-9, 9, -17, 17, -30, 30]) pole(x, g.camp.maxZ + 1.5)
  let side = 1
  for (let along = 22; along < 110; along += 24) {
    for (const l of g.lanes) {
      const p = pointOn(l.line, along)
      if (!p) continue
      for (const s of [side, -side]) {
        const x = p.x + p.nx * s * (l.halfWidth + 0.9)
        const z = p.z + p.nz * s * (l.halfWidth + 0.9)
        const had = poles.length
        pole(x, z)
        if (poles.length > had) break
      }
      side = -side
    }
  }
  return out
}

/** So many metres along a road, with the way across it; null past its end. */
function pointOn(line: readonly { x: number; z: number }[], along: number): { x: number; z: number; nx: number; nz: number } | null {
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]
    const dx = line[i].x - a.x
    const dz = line[i].z - a.z
    const l = Math.sqrt(dx * dx + dz * dz)
    if (along <= l) return { x: a.x + (dx * along) / l, z: a.z + (dz * along) / l, nx: dz / l, nz: -dx / l }
    along -= l
  }
  return null
}

function fromLine(line: readonly { x: number; z: number }[], x: number, z: number): number {
  let best = Infinity
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]
    const dx = line[i].x - a.x
    const dz = line[i].z - a.z
    const t = clamp01(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1))
    const ox = x - a.x - dx * t
    const oz = z - a.z - dz * t
    best = Math.min(best, Math.sqrt(ox * ox + oz * oz))
  }
  return best
}

/** Lit windows on the faces that `SiegeWorld` gives the base's buildings. */
export function siegePanes(buildings: readonly Building[], seed: number): Pane[] {
  const rng: Rng = makeRng(seed + 6802)
  const out: Pane[] = []
  const add = (x: number, y: number, z: number, yaw: number, w: number, h: number): void => {
    out.push({ x, y, z, yaw, w, h, at: mix(0.4, 1.15, rng()), phase: rng() })
  }
  for (const b of buildings) {
    const x = (b.minX + b.maxX) / 2
    const z = (b.minZ + b.maxZ) / 2
    const w = b.maxX - b.minX
    const d = b.maxZ - b.minZ
    if (b.id === 'keep') {
      for (const k of [-1, 1]) {
        add(x + k * w * 0.36, b.height * 0.32, b.minZ, Math.PI, 1, 1.7)
        add(x + k * (w / 2), b.height * 0.32, z, (k * Math.PI) / 2, 1, 1.7)
      }
      // the storey under the upper roof
      for (const k of [-1, 0, 1]) add(x + k * w * 0.2, b.height * 0.7, z - d * 0.36, Math.PI, 1.1, 1.2)
    } else if (b.id.startsWith('gate-tower')) {
      add(x, b.height * 0.66, b.maxZ, 0, 0.8, 1.3)
      add(x > 0 ? b.minX : b.maxX, b.height * 0.66, z, x > 0 ? -Math.PI / 2 : Math.PI / 2, 0.8, 1.3)
    } else if (b.height >= 4) {
      // (its door is in the middle of the side that looks into the yard)
      const face = x > 0 ? b.minX + 0.25 : b.maxX - 0.25
      for (const k of [-1, 1]) add(face, 2.7, z + k * d * 0.3, x > 0 ? -Math.PI / 2 : Math.PI / 2, 1.2, 1.2)
    }
  }
  return out
}

// ---- real lights, for the torches nearest to what one looks at

export const POOL = {
  /** the four lights of the cores, which a base siege leaves dark */
  lights: 4,
  intensity: 46, distance: 17,
  /** seconds to fade, and between two looks round */
  fade: 0.4, every: 0.2,
  /** a torch keeps its light until another is this much nearer; none is lit further off than `far` */
  keep: 0.8, far: 46,
} as const

/** Which lamps the lights stand at. Everything is made here once; stepping it makes nothing. */
export class LightPicker {
  readonly at = new Int16Array(POOL.lights).fill(-1)
  readonly level = new Float32Array(POOL.lights)
  private readonly want = new Int16Array(POOL.lights).fill(-1)
  private readonly far = new Float32Array(POOL.lights)
  private wait = 0

  /** `burns(i)`: whether that lamp is there and lit. */
  step(lamps: readonly { x: number; z: number }[], burns: (i: number) => boolean, x: number, z: number, dt: number): void {
    const { at, level, want } = this
    if ((this.wait -= dt) <= 0) {
      this.wait = POOL.every
      this.look(lamps, burns, x, z)
    }
    const step = dt / POOL.fade
    for (let s = 0; s < at.length; s++) {
      if (at[s] >= 0 && want.indexOf(at[s]) >= 0) {
        level[s] = Math.min(1, level[s] + step)
        continue
      }
      level[s] = Math.max(0, level[s] - step)
      if (level[s] > 0) continue
      at[s] = -1
      for (let k = 0; k < want.length; k++) {
        if (want[k] < 0 || at.indexOf(want[k]) >= 0) continue
        at[s] = want[k]
        break
      }
    }
  }

  private look(lamps: readonly { x: number; z: number }[], burns: (i: number) => boolean, x: number, z: number): void {
    const { at, want, far } = this
    want.fill(-1)
    far.fill(POOL.far * POOL.far)
    for (let i = 0; i < lamps.length; i++) {
      if (!burns(i)) continue
      const dx = lamps[i].x - x
      const dz = lamps[i].z - z
      const d = (dx * dx + dz * dz) * (at.indexOf(i) >= 0 ? POOL.keep * POOL.keep : 1)
      let k = want.length - 1
      if (d >= far[k]) continue
      for (; k > 0 && d < far[k - 1]; k--) {
        far[k] = far[k - 1]
        want[k] = want[k - 1]
      }
      far[k] = d
      want[k] = i
    }
  }
}

/** A flame's brightness: about 1, never twice the same in a while. The shaders have the same (`WAVER_GLSL`). */
export function waver(time: number, phase: number): number {
  const t = time + phase * 41
  return 1 + Math.sin(t * 2.7) * 0.07 + Math.sin(t * 6.1 + 1.7) * 0.06 + Math.sin(t * 13.7 + phase * 5) * 0.045
}
export const WAVER_GLSL = /* glsl */ `
  float waver(float phase) {
    float t = uTime + phase * 41.0;
    return 1.0 + sin(t * 2.7) * 0.07 + sin(t * 6.1 + 1.7) * 0.06 + sin(t * 13.7 + phase * 5.0) * 0.045;
  }
`

// ---- what glows in the dark air

/** Each faction's fireflies: Tide's are frost-lights, Flame's cinders that never quite go out. */
export const FLIES: Readonly<Record<FactionId, { color: number; ember: number }>> = {
  stone: { color: 0xc8ff5a, ember: 0xff8a30 },
  gale: { color: 0xffe07a, ember: 0xffa040 },
  tide: { color: 0x9defff, ember: 0x8fdcff },
  flame: { color: 0xff7a2e, ember: 0xff6a20 },
}
export interface Speck { x: number; y: number; z: number; phase: number; ember: boolean; pace: number; roam: number }

/** Fireflies at seeded places in a square of `size` metres; the shader lays that square round the camera, over and over. */
export function flies(count: number, size: number, seed: number): Speck[] {
  const rng = makeRng(seed + 6803)
  return Array.from({ length: count }, () => ({
    x: rng() * size, y: mix(0.5, 2.3, rng() * rng()), z: rng() * size,
    phase: rng(), ember: false, pace: mix(0.6, 1.3, rng()), roam: mix(0.7, 2.2, rng()),
  }))
}

/** Fireflies on open ground inside `box`, where `free` says there is room. */
export function fliesIn(count: number, box: Box, free: (x: number, z: number, r: number) => boolean, heightAt: (x: number, z: number) => number, seed: number): Speck[] {
  const out: Speck[] = []
  const rng = makeRng(seed + 6804)
  for (let i = 0; i < count * 12 && out.length < count; i++) {
    const x = mix(box.minX, box.maxX, rng())
    const z = mix(box.minZ, box.maxZ, rng())
    if (!free(x, z, 0.5)) continue
    out.push({ x, y: heightAt(x, z) + mix(0.45, 2.4, rng() * rng()), z, phase: rng(), ember: false, pace: mix(0.6, 1.3, rng()), roam: mix(0.5, 1.5, rng()) })
  }
  return out
}

/** Embers that rise from fires, dealt out round them so that fewer still leave none out. */
export function embers(count: number, fires: readonly { x: number; y: number; z: number }[], seed: number): Speck[] {
  if (!fires.length) return []
  const rng = makeRng(seed + 6805)
  return Array.from({ length: count }, (_, i) => {
    const f = fires[i % fires.length]
    return { x: f.x, y: f.y + 0.3, z: f.z, phase: rng(), ember: true, pace: mix(0.35, 0.7, rng()), roam: mix(0.25, 0.7, rng()) }
  })
}

// ---- the base

/** The cool light from all round the moon, on the light the base has opposite its sun. */
export const MOONFILL = { color: 0x86a8ff, power: 0.9, lean: 0.9 } as const


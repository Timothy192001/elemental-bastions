// What Gale's wind lifts (src/features/gale-lifted-ground): never a chip of rock painted green, what the ground there gives,
// at no cost a tick, and all of it back when the feature goes.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import * as THREE from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import { BANNED } from '../docs/elemental-bases/ip-audit/safe.mjs'
import plugin from '../src/features/gale-lifted-ground/register.ts'
import { LIFTS, bladeColour, liftOf } from '../src/features/gale-lifted-ground/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { AirVisuals } from '../src/game/air-visuals.ts'
import type { Ground } from '../src/game/foot-kick.ts'
import { FxBus, TILE } from '../src/game/fx.ts'
import { LOAD_SHED } from '../src/game/frame-budget.ts'
import { pavedAt } from '../src/game/ground-tint.ts'
import { currentMap } from '../src/game/maps.ts'

const own = AirVisuals.prototype.bit
let undo: (() => void) | void
const on = (): void => { undo = plugin.mount!({} as FeatureContext) }
afterEach(() => {
  undo?.()
  undo = undefined
  LOAD_SHED.share = 1
  vi.restoreAllMocks()
})

interface Piece { tile: number; size: number; r: number; g: number; b: number }
const wind = (): { air: AirVisuals; bus: FxBus; pieces(): Piece[] } => {
  const scene = new THREE.Scene()
  const bus = new FxBus(scene, { blend: 'normal', size: 400 })
  const air = new AirVisuals(scene, bus, () => {})
  return {
    air,
    bus,
    pieces: () => Array.from({ length: bus['cursor'] }, (_, i) => ({
      tile: bus['misc'][i * 2], size: bus['baseSize'][i], r: bus['colors'][i * 3], g: bus['colors'][i * 3 + 1], b: bus['colors'][i * 3 + 2],
    })),
  }
}
const green = (p: Piece): boolean => p.g > p.r * 1.05 && p.g > p.b * 1.3
/** a spot of the map that is paved, and one that is open turf */
const spot = (paved: boolean): [number, number] => {
  for (let r = 0; r < 60; r += 2) if (paved ? pavedAt(r, 0) > 0.9 : pavedAt(r, r * 0.4) === 0 && r > 34) return paved ? [r, 0] : [r, r * 0.4]
  throw new Error(`no such ground on ${currentMap().id}`)
}
const throwAt = (air: AirVisuals, [x, z]: [number, number], n = 120): void => {
  for (let i = 0; i < n; i++) air.bit(x + (i % 5) * 0.1, 0.1, z, 1, 2, 1)
}

it('was a chip of rock painted green, on paving too', () => {
  const { air, pieces } = wind()
  throwAt(air, spot(true))
  expect(pieces()).toHaveLength(120)
  expect(pieces().every((p) => p.tile === TILE.chip && green(p))).toBe(true)
})

it('lifts small crumbs of its own colour off paving', () => {
  const was = wind()
  throwAt(was.air, spot(true))
  on()
  const { air, pieces } = wind()
  throwAt(air, spot(true))
  expect(pieces()).toHaveLength(120)
  expect(pieces().filter(green)).toEqual([])
  expect(pieces().every((p) => p.tile === TILE.chip)).toBe(true)
  const biggest = (l: Piece[]): number => Math.max(...l.map((p) => p.size))
  expect(biggest(pieces())).toBeLessThan(biggest(was.pieces()) * 0.5)
  expect(air.made.bits).toBe(120)
})

it('lifts blades off turf, and no green chip', () => {
  on()
  const { air, pieces } = wind()
  throwAt(air, spot(false))
  const blades = pieces().filter((p) => p.tile === TILE.leaf)
  expect(blades.length).toBeGreaterThan(pieces().length * 0.7)
  expect(pieces().filter((p) => p.tile === TILE.chip && green(p))).toEqual([])
})

it('says what each ground gives', () => {
  for (const g of Object.keys(LIFTS) as Ground[]) for (const roll of [0, 0.5, 0.999]) {
    const what = liftOf(g, roll)
    if (g === 'none') expect(what).toBeNull()
    else expect(what).not.toBeNull()
    if (g === 'stone' || g === 'clay' || g === 'ash') expect(what).toBe('crumb')
  }
  // a blade is straw and olive, never the bright green it was (0x86a04a), whatever it grew on
  for (const ground of [0x7a9a45, 0x8a7a5e, 0xd0d0c8]) for (const roll of [0, 0.4, 0.99]) {
    const c = bladeColour(ground, roll)
    expect((c >> 8) & 255).toBeLessThan(((c >> 16) & 255) * 1.15)
    expect((c >> 8) & 255).toBeGreaterThan(c & 255)
  }
})

it('never shrinks somebody else\'s particle when a short phone leaves pieces out', () => {
  on()
  const { air, bus, pieces } = wind()
  bus.grit(0, 0, 0, 0, 0, 0, 0)
  const size = pieces()[0].size
  LOAD_SHED.share = 0.01
  throwAt(air, spot(true), 40)
  expect(pieces()[0].size).toBe(size)
})

it('leaves no more behind than it did before', () => {
  setFlagsFromString('--expose-gc')
  const gc = runInNewContext('gc') as () => void
  const cost = (at: [number, number]): number => {
    const { air } = wind()
    throwAt(air, at, 20000)
    let least = Infinity
    for (let k = 0; k < 5; k++) {
      gc()
      const before = process.memoryUsage().heapUsed
      throwAt(air, at, 2200)
      least = Math.min(least, (process.memoryUsage().heapUsed - before) / 2200)
    }
    return least
  }
  const was = [cost(spot(true)), cost(spot(false))]
  on()
  // (bytes a piece: what is left is the height of the ground, asked by both)
  expect(cost(spot(true))).toBeLessThan(was[0] + 60)
  expect(cost(spot(false))).toBeLessThan(was[1] + 60)
})

it('goes without a trace', () => {
  on()
  expect(AirVisuals.prototype.bit).not.toBe(own)
  undo?.()
  undo = undefined
  expect(AirVisuals.prototype.bit).toBe(own)
})

it('says nothing of another\'s names', () => {
  const dir = new URL('../src/features/gale-lifted-ground/', import.meta.url)
  const files = readdirSync(dir, { recursive: true }).map(String).filter((f) => /\.(ts|cjs|md)$/.test(f) && statSync(new URL(f, dir)).isFile())
  for (const f of files) {
    expect(BANNED.test(readFileSync(new URL(f, dir), 'utf8')), f).toBe(false)
  }
})

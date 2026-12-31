// A whole siege banner fall, frame by frame, in a Node process of its own, for tests/main-ci-budget-tests-green-4.vitest.ts.
// That test runs this with `--trace-deopt` and reads what the engine prints: the steady banner frame (`stir` in steady.ts,
// the frame siege-woven-banners.patch puts in the feature) must keep its compiled copy from the first fall frame until the
// cloth is gone, at the game's 60 frames a second and at the shared budget test's 600. Nothing here is part of the game.
// node --experimental-transform-types --trace-deopt src/features/main-ci-budget-tests-green-4/fall-probe.ts
// node --experimental-transform-types --no-opt src/features/main-ci-budget-tests-green-4/fall-probe.ts cold
// node --experimental-transform-types --no-opt src/features/main-ci-budget-tests-green-4/fall-probe.ts cold old
//   (the same measure of the feature's own frame on main, for the numbers before)
import * as THREE from 'three'
import { SiegeMatch } from '../../bases/integration/stage3/match.ts'
import { Stage3 } from '../../bases/integration/stage3/index.ts'
import { SiegeWorld } from '../../bases/integration/stage3/siege-world.ts'
import { settle, stir as stirOld, type Hung } from '../siege-woven-banners/register.ts'
import { steady, stir, type Banner, type Openings } from './steady.ts'

/** What both frames read of a siege. */
type Frame = Openings & Parameters<typeof stirOld>[0]

const men = (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 1 as const, count: 4 }] })

/** A siege's walls and camp as the shared banner test builds them: no page, no pictures, nothing drawn. */
function siege(): { s: Frame; hung: Hung; walls: Banner[]; undo: () => void } {
  const m = new SiegeMatch({
    seed: 7, attacker: 'flame', defender: 'stone', attackers: ['a', 'b', 'c', 'd', 'e'].map(men), defenders: ['f', 'g'].map(men),
    wallLevel: 2, turretLevel: 2, player: 'attacker', trophies: { attack: 700, defend: 700 },
  })
  const scene = new THREE.Scene()
  const w = Object.create(SiegeWorld.prototype) as Record<string, unknown> & { root: THREE.Group }
  Object.assign(w, {
    root: new THREE.Group(), flags: [], own: [], front: new Map(), match: m, d: { heightAt: () => 0, surfaceAt: () => 0 },
    up: new THREE.Vector3(0, 1, 0), q: new THREE.Quaternion(), m: new THREE.Matrix4(), v: new THREE.Vector3(), s: new THREE.Vector3(),
  })
  scene.add(w.root)
  const tone = { wall: 0x888888, cap: 0x666666, roof: 0x444444, wood: 0x554433, plaster: 0xcccccc, cloth: 0x338833, glow: 0xffffff }
  ;(w.buildWalls as (t: object) => void)(tone)
  ;(w.buildField as (t: object) => void)(tone)
  const on = settle()
  const s = Object.create(Stage3.prototype) as Stage3
  Object.assign(s, { match: m, world: w, h: { scene, heightAt: () => 0, tier: () => 'medium' } })
  s.init()
  const hung = on.of(s)
  if (!hung) throw new Error('fall-probe: no banners were hung')
  return { s: s as unknown as Frame, hung, walls: steady(hung), undo: on.undo }
}

// (pictures are not loaded: there is no page)
THREE.TextureLoader.prototype.load = function (this: THREE.TextureLoader) {
  return new THREE.Texture()
} as typeof THREE.TextureLoader.prototype.load
// (the siege's own init, draw and dispose are not wanted: only the banners')
for (const k of ['init', 'draw', 'dispose'] as const) (Stage3.prototype as unknown as Record<string, () => void>)[k] = function () {}

const { process: node } = globalThis as unknown as { process: { argv: string[]; memoryUsage(): { heapUsed: number } } }

if (node.argv.includes('cold')) {
  // The shared budget test's own measure (tests/siege-woven-banners.vitest.ts), meant to be run with `--no-opt`: what a frame
  // costs before the engine has compiled it, which on a busy machine may be the whole of that test.
  const { s, hung, walls, undo } = siege()
  const old = node.argv.includes('old')
  s.match.walls.openings.push({ id: hung.walls[0].part.id } as never)
  const frames = old
    ? (n: number): void => {
      for (let i = 0; i < n; i++) stirOld(s, hung, 1 / 600)
    }
    : (n: number): void => {
      for (let i = 0; i < n; i++) stir(s, walls, 1 / 600)
    }
  frames(4000)
  const runs: number[] = []
  for (let k = 0; k < 31; k++) {
    const h = node.memoryUsage().heapUsed
    frames(100)
    runs.push((node.memoryUsage().heapUsed - h) / 100)
  }
  const whole = runs.filter((b) => b >= 0).sort((a, b) => a - b)
  undo()
  console.log(`fall-probe: cold${old ? ' old' : ''} ${whole[whole.length >> 1].toFixed(0)} bytes a frame`)
} else {
  let frames = 0
  for (const dt of [1 / 600, 1 / 60]) {
    const { s, walls, undo } = siege()
    const fallen = walls[0]
    s.match.walls.openings.push({ id: fallen.part.id } as never)
    // (to well past the time it is gone, and on a while longer: the other three still stand)
    for (let t = 0; t < 16; t += dt) {
      stir(s, walls, dt)
      frames++
    }
    if (fallen.mesh.visible) throw new Error('fall-probe: the fallen banner was never taken away')
    undo()
  }
  console.log(`fall-probe: ${frames} frames`)
}

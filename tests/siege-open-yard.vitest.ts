// The middle of the yard of a base siege (src/features/siege-open-yard): the cores of the match field, hidden there, are not solid
// either, and stand where they stood for whatever is played next. In the built game: src/features/siege-open-yard/lab/check.cjs.
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { afterEach, expect, it } from 'vitest'
import { Stage3 } from '../src/bases/integration/stage3/index.ts'
import plugin from '../src/features/siege-open-yard/register.ts'
import { OUT } from '../src/features/siege-open-yard/yard.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { CORE_BODY } from '../src/game/arena.ts'
import { STAT } from '../src/game/elements.ts'
import { slideVelocity, type Circle } from '../src/game/sim.ts'

const real = { init: Stage3.prototype.init, dispose: Stage3.prototype.dispose }
afterEach(() => void Object.assign(Stage3.prototype, real))

/** A field with its four cores, set down for a match as `placeCores` does it: `shown` says which are seen. */
function field() {
  const scene = new THREE.Scene()
  const at = [[0, 0], [40, -166], [0, 166], [40, 166]]
  const cores = at.map(() => {
    const core = new THREE.Group()
    core.name = CORE_BODY
    core.userData.solid = { x: 0, z: 0, r: 1.55 }
    scene.add(core)
    return core
  })
  const solids = cores.map((c) => c.userData.solid as Circle)
  const place = (shown: (i: number) => boolean): void => cores.forEach((core, i) => {
    core.position.set(at[i][0], 0, at[i][1])
    core.visible = shown(i)
    solids[i].x = at[i][0]
    solids[i].z = at[i][1]
  })
  return { scene, cores, solids, place, home: at }
}

/** The plugin over a siege that builds nothing. */
function game(scene: THREE.Scene) {
  const calls: string[] = []
  Stage3.prototype.init = function () { calls.push('init') }
  Stage3.prototype.dispose = function () { calls.push('dispose') }
  const bare = { init: Stage3.prototype.init, dispose: Stage3.prototype.dispose }
  const off = plugin.mount!({ scene } as unknown as FeatureContext) as () => void
  const siege = (): Stage3 => {
    const s = Object.create(Stage3.prototype) as Stage3
    s.init()
    return s
  }
  return { calls, bare, off, siege }
}

/** Where a hero who sprints at the Citadel from the gate is after three seconds (the game's own rule for solid circles). */
function sprint(circles: readonly Circle[], x = 0): { x: number; z: number } {
  const p = { x, z: -12 }
  for (let i = 0; i < 180; i++) {
    const v = slideVelocity(p.x, p.z, 0, 10, STAT.playerRadius, circles)
    p.x += v.vx / 60
    p.z += v.vz / 60
  }
  return p
}

it('lets the hero sprint from the gate to the Citadel, where the hidden stone stopped them', () => {
  const { scene, solids, place } = field()
  const { siege, off } = game(scene)
  place(() => false)
  expect(sprint(solids).z).toBeLessThan(-1.5)
  siege()
  for (const x of [-1.5, 0, 0.7]) {
    const end = sprint(solids, x)
    expect(end.x).toBeCloseTo(x, 9)
    expect(end.z).toBeCloseTo(18, 6)
  }
  off()
})

it('puts them back when the siege is left, and clears the yard again for a rematch', () => {
  const { scene, solids, place, home } = field()
  const { siege, calls, off } = game(scene)
  const where = () => solids.map((s) => [s.x, s.z])
  place(() => false)
  const first = siege()
  expect(solids.every((s) => s.x === OUT && s.z === OUT)).toBe(true)
  first.dispose()
  expect(where()).toEqual(home)
  place(() => false)
  siege()
  expect(solids[0].x).toBe(OUT)
  expect(calls).toEqual(['init', 'dispose', 'init'])
  // the feature goes in the middle of a siege
  off()
  expect(where()).toEqual(home)
})

it('leaves alone a core that is seen, and one the next match has set down already', () => {
  const { scene, cores, solids, place, home } = field()
  const { siege, off } = game(scene)
  place((i) => i === 2)
  const s = siege()
  expect(solids.map((c) => c.x === OUT)).toEqual([true, true, false, true])
  expect(cores.map((c) => c.visible)).toEqual([false, false, true, false])
  solids[0].x = 7
  solids[0].z = 9
  s.dispose()
  expect([solids[0].x, solids[0].z]).toEqual([7, 9])
  expect([solids[1].x, solids[1].z]).toEqual(home[1])
  off()
})

it('takes itself off the siege again', () => {
  const { bare, off } = game(field().scene)
  expect(Stage3.prototype.init).not.toBe(bare.init)
  off()
  expect(Stage3.prototype.init).toBe(bare.init)
  expect(Stage3.prototype.dispose).toBe(bare.dispose)
})

it('the world says which circle is a core’s, and a match sets its cores down before its siege begins', () => {
  const world = readFileSync('src/game/world.ts', 'utf8')
  expect(world).toMatch(/colliders\.push\(cc\)\s+coreCircles\[id\] = cc\s+root\.name = CORE_BODY\s+root\.userData\.solid = cc/)
  const begin = readFileSync('src/game/game.ts', 'utf8')
  const order = ['this.siege?.dispose()', 'this.world.placeCores(', 'this.beginSiege(siege'].map((s) => begin.indexOf(s))
  expect(order.every((at, i) => at > (order[i - 1] ?? 0))).toBe(true)
})

// A duel's court is open: no Heartstone in the middle, to see or to bump into, and Last Stand has its own again. In the built game:
// src/features/duel-open-court/lab/check.cjs.
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { CORE_BODY } from '../src/game/arena.ts'
import { AWAY } from '../src/features/duel-open-court/court.ts'
import plugin from '../src/features/duel-open-court/register.ts'
import { modesOf } from '../src/features/registry.ts'
import { resolveCircle } from '../src/game/sim.ts'
import type { FeatureContext } from '../src/features/types.ts'

type Solid = { x: number; z: number; r: number }

/** A field with four cores, and the game's own way of setting them down for a match (`placeCores`). */
function field(scene = new THREE.Scene()) {
  const solids: Solid[] = []
  const cores = [0, 1, 2, 3].map(() => {
    const core = new THREE.Group()
    const solid = { x: 0, z: 0, r: 1.55 }
    core.name = CORE_BODY
    core.userData.solid = solid
    solids.push(solid)
    scene.add(core)
    return core
  })
  const place = (mine: number): void => cores.forEach((core, i) => {
    core.position.set(i === mine ? 0 : 200 + i, 0, 0)
    core.visible = i === mine
    solids[i].x = core.position.x
    solids[i].z = core.position.z
  })
  return { scene, cores, solids, place }
}

const game = (scene: THREE.Scene) => {
  const ctx = { scene, mode: 'menu' }
  const mode = (m: string): void => {
    ctx.mode = m
    plugin.onModeChange?.(ctx as unknown as FeatureContext, m)
  }
  const frame = (): void => plugin.update?.(ctx as unknown as FeatureContext, 1 / 60)
  return { ctx: ctx as unknown as FeatureContext, mode, frame }
}
const runsThrough = (solids: Solid[]): boolean => {
  const at = resolveCircle(0.2, 0.1, 0.45, solids)
  return Math.hypot(at.x - 0.2, at.z - 0.1) < 1e-6
}

describe('the middle of a duel’s court', () => {
  it('is open in a duel, a rematch and as another element, and shut again for Last Stand', () => {
    const { scene, cores, solids, place } = field()
    const { ctx, mode, frame } = game(scene)
    const off = plugin.mount!(ctx) as () => void
    place(0)
    expect(runsThrough(solids)).toBe(false)
    mode('duel')
    frame()
    expect([cores[0].visible, runsThrough(solids)]).toEqual([false, true])
    // a rematch, then one as another element: the game sets the stone down again, the mode does not change
    for (const mine of [0, 2]) {
      place(mine)
      frame()
      expect([cores[mine].visible, runsThrough(solids)]).toEqual([false, true])
    }
    // Last Stand sets its cores down before anybody hears of the new mode: they stay as it wants them
    place(1)
    mode('stand')
    frame()
    expect(cores.map((c) => c.visible)).toEqual([false, true, false, false])
    expect(solids.map((s) => s.x)).toEqual([200, 0, 202, 203])
    off()
  })

  it('has the stone back when the duel is left, or the feature goes', () => {
    for (const leave of ['mode', 'cleanup']) {
      const { scene, cores, solids, place } = field()
      const { ctx, mode, frame } = game(scene)
      const off = plugin.mount!(ctx) as () => void
      place(3)
      mode('duel')
      frame()
      expect(solids[3].x).toBe(AWAY)
      if (leave === 'mode') mode('menu')
      else off()
      expect([cores[3].visible, solids[3].x, solids[3].z]).toEqual([true, 0, 0])
      if (leave === 'mode') off()
    }
  })

  it('is found again when the map has been built anew', () => {
    const old = field()
    const { ctx, mode, frame } = game(old.scene)
    const off = plugin.mount!(ctx) as () => void
    old.place(0)
    mode('duel')
    frame()
    for (const c of old.cores) c.removeFromParent()
    const next = field(old.scene)
    next.place(1)
    frame()
    expect([next.cores[1].visible, runsThrough(next.solids)]).toEqual([false, true])
    off()
  })

  it('runs in a duel alone, and only once there is one', () => {
    expect(modesOf(plugin)).toEqual(['duel'])
    const { scene, cores, place } = field()
    const { ctx, mode, frame } = game(scene)
    const off = plugin.mount!(ctx) as () => void
    place(0)
    for (const m of ['menu', 'stand', 'trial']) {
      mode(m)
      frame() // (the frame of a change is everybody's)
      expect(cores[0].visible, m).toBe(true)
    }
    off()
  })
})

it('the world says which circle is a core’s, and the game puts out the light of a hidden one', () => {
  const world = readFileSync('src/game/world.ts', 'utf8')
  expect(world).toMatch(/colliders\.push\(cc\)\s+coreCircles\[id\] = cc\s+root\.name = CORE_BODY\s+root\.userData\.solid = cc/)
  expect(world).toMatch(/cores\[id\]\.root\.visible = show\(id\)[\s\S]{0,300}coreCircles\[id\]\.x = lay\.x/)
  expect(readFileSync('src/game/game.ts', 'utf8')).toContain('nodes.light.intensity = state.alive && nodes.root.visible ?')
})

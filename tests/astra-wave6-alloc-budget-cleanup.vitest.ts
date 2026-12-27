// Measure the full skeleton write and all five player layers together. The
// graph-only budget cannot see repeated arm clearance or a second leg solve.
import { Scene } from 'three'
import { expect, it } from 'vitest'
import { WALKER } from '../src/bases/walker/walker.ts'
import inertia from '../src/features/astra-loco-inertia/register.ts'
import brake from '../src/features/astra-ref-run-start-turn-brake/register.ts'
import airborne from '../src/features/astra-ref-sprinter-airborne/register.ts'
import stride from '../src/features/astra-sprint-biomechanics/register.ts'
import polish from '../src/features/hero-locomotion-polish/register.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import { ImpactGround } from '../src/features/ref-vibrant-arena-atmosphere/ground.ts'
import type { FeatureContext, FeaturePlugin } from '../src/features/types.ts'
import { currentMap, useMap } from '../src/game/maps.ts'
import { makeMoveState, stepMove } from '../src/game/move.ts'
import { surfaceAt } from '../src/game/terrain.ts'

it('keeps exact impact heights across cell collisions and map changes', () => {
  const ground = new ImpactGround()
  const original = currentMap().id
  try {
    for (const id of [original, 'ruined-plain', original]) {
      useMap(id)
      // Probe both triangles, then return to cells evicted by a distant burst.
      for (const x of [-9.75, 54.25, -9.75, 1.9, 65.9, 1.9])
        for (const z of [4.1, 5.95, -62.05, 5.95])
          expect(ground.sample(x, z)).toBe(surfaceAt(x, z))
    }
  } finally {
    useMap(original)
  }
})

const DT = 1 / 60
const layers: FeaturePlugin[] = [inertia, brake, airborne, stride, polish]
const cases = [
  { name: 'Base walk', home: true, speed: WALKER.speed },
  { name: 'Base sprint', home: true, speed: WALKER.speed * WALKER.sprint },
  { name: 'Match sprint', home: false, speed: 8.58 },
  { name: 'Match braking', home: false, speed: 8.58, braking: true },
]

function medianBytes(tick: () => void): number {
  for (let i = 0; i < 18_000; i++) tick()
  const samples: number[] = []
  // Four complete start/stop cycles per sample. A collection can give a
  // negative delta even when over budget. Discard those windows or fail.
  for (let attempt = 0; samples.length < 11 && attempt < 33; attempt++) {
    const start = process.memoryUsage().heapUsed
    for (let i = 0; i < 480; i++) tick()
    const bytes = process.memoryUsage().heapUsed - start
    if (bytes > 0) samples.push(bytes / 480)
  }
  expect(samples).toHaveLength(11)
  return samples.sort((a, b) => a - b)[5]
}

it('keeps the player, motion graph and skeleton below 6,000 bytes per tick', () => {
  const lib = fighter('fire')
  for (const { name, home, speed, braking } of cases) {
    const { drive, state, holder } = new TestHero(lib, home)
    holder.name = home ? 'base-hero-flame' : 'figure'
    const scene = new Scene()
    scene.add(holder)
    const ctx = {
      mode: home ? 'city' : 'duel', phase: 'play', paused: false, scene, element: 'fire',
      player: () => home ? null : holder.position,
    } as unknown as FeatureContext
    const cleanup: (() => void)[] = []
    try {
      for (const layer of layers) {
        const off = layer.mount!(ctx)
        if (off) cleanup.push(off)
      }
      for (const layer of layers) layer.onModeChange?.(ctx, ctx.mode)
      const matrix = holder.matrixWorld.elements
      const move = makeMoveState()
      const intent = { wantX: 0, wantZ: speed, jump: false, dodge: false, faceX: 0, faceZ: 1 }
      let frame = 0
      const bytes = medianBytes(() => {
        const go = !braking || frame++ % 120 < 66
        intent.wantZ = go ? speed : 0
        if (braking) stepMove(move, intent, DT)
        else move.vz = speed
        // Player acquisition compares world position to the matrix on every recheck.
        matrix[14] += move.vz * DT
        holder.position.z = matrix[14]
        state.speed = move.vz
        drive.wish(0, go ? 1 : 0, go && speed > WALKER.speed)
        drive.follow(matrix, DT)
        drive.update(DT, state)
      })
      if (!home) expect(polish.layerOf(drive)?.now.weight).toBeGreaterThan(0)
      console.info(name, Math.round(bytes), 'bytes/tick')
      expect(bytes, name).toBeLessThan(6000)
    } finally {
      for (const off of cleanup.reverse()) off()
    }
  }
}, 60_000)

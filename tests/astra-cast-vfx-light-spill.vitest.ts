import * as THREE from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import { BaseHero } from '../src/bases/hero/index.ts'
import { CityStand } from '../src/bases/integration/city-defense/index.ts'
import { chargeNow, showCharge } from '../src/game/hold-charge.ts'
import { SeismicSlamVisuals } from '../src/game/seismic-slam-visuals.ts'
import { surfaceAt } from '../src/game/terrain.ts'
import { Effects } from '../src/features/astra-cast-vfx-light-spill/effects.ts'
import plugin from '../src/features/astra-cast-vfx-light-spill/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

type Shot = Parameters<Effects['sync']>[0][number]
type Cue = Parameters<Effects['event']>[0]
const dt = 1/60
const bodies: Parameters<Effects['sync']>[1] = {
  part(_id, part, out) {
    out.set(.3,1.4,part === 'handR' ? .5 : -.2)
    return true
  },
}
const launch = { type: 'launch', el: 'fire', by: 3, yaw: 0 } as Cue
const hit = { type: 'hit', el: 'fire', x: 4, y: 1, z: 0, size: 1 } as Cue
const shot = (x: number) => ({
  phase: 'live', kind: 'bolt', el: 'fire', pt: .2, r: .5, x, y: 1.25, z: 0, vx: 18, vz: 0,
} as Shot)

const saved = { ...chargeNow.wall }
let cleanup: (() => void) | void
afterEach(() => {
  cleanup?.()
  cleanup = undefined
  vi.restoreAllMocks()
  Object.assign(chargeNow.wall,saved)
})

it('registers for the walkable Base and all matches, moves one batch and restores observers', () => {
  expect(plugin.id).toBe('astra-cast-vfx-light-spill')
  expect(plugin.modes).toBeUndefined()
  const ctx = { scene: new THREE.Scene(), mode: 'duel', phase: 'play', paused: false } as FeatureContext
  const field = SeismicSlamVisuals.prototype
  const before = vi.spyOn(field,'sync').mockImplementation(() => {})
  vi.spyOn(field,'event').mockImplementation(() => {})
  vi.spyOn(CityStand.prototype,'step').mockImplementation(() => {})
  vi.spyOn(BaseHero.prototype,'update').mockImplementation(() => {})
  cleanup = plugin.mount!(ctx)
  const mesh = ctx.scene.children[0] as Effects['batch']['mesh']
  const dispose = vi.spyOn(mesh.geometry,'dispose')
  expect(mesh.visible).toBe(false)
  field.event(launch,bodies)
  field.sync([],bodies,dt,0)
  expect(mesh.visible).toBe(true)
  expect(mesh.geometry.attributes.sourceSize.getZ(0)).toBeCloseTo(.5)
  const city = new THREE.Scene()
  const root = new THREE.Group(), hand = new THREE.Group()
  hand.name = 'hand_r'
  root.add(hand)
  city.add(root)
  root.position.y = 6
  hand.position.set(.4,1.3,.5)
  const hero = { root, captain: { root }, look: { faction: 'tide' }, state: {} } as BaseHero
  // The context is live. Change the object the observers retained.
  Object.assign(ctx,{ mode: 'base', phase: 'menu' })
  plugin.onModeChange!(ctx,ctx.mode)
  expect(mesh.visible).toBe(false)
  expect(ctx.scene.children).toHaveLength(0)
  showCharge(chargeNow.wall,true,'tide',1,0)
  BaseHero.prototype.update.call(hero,dt)
  expect(mesh.parent).toBe(city)
  const { sourceSize, radiance, axisKind } = mesh.geometry.attributes
  expect(sourceSize.getY(0)).toBeCloseTo(7.3)
  expect(radiance.getZ(0)).toBeGreaterThan(radiance.getX(0))
  expect(sourceSize.getY(1)).toBeCloseTo(6.068)
  showCharge(chargeNow.wall,false)
  Object.assign(ctx,{ mode: 'city' })
  plugin.onModeChange!(ctx,ctx.mode)
  expect(mesh.visible).toBe(false)
  const spec = { faction: 'tide', source: 'player', size: .4, radius: 1 }
  const flight = { spec, p: { x: 4, y: 7, z: 0 }, v: { x: 12, y: -2, z: 0 }, age: .25 }
  const shots = { flying: [flight], impacts: [] as object[] }
  const walls = { shots, caster: {}, space: { floorAt: () => 6 } }
  const stand = { defense: { walls } } as unknown as CityStand
  const step = () => CityStand.prototype.step.call(stand,dt,{} as never,hero,ctx.camera,false)
  step()
  expect(sourceSize.getY(0)).toBeCloseTo(6.068)
  expect(axisKind.getX(1)).toBeLessThan(4)
  shots.flying.length = 0
  shots.impacts.push({ spec, x: 5, y: 6, z: 0 })
  step()
  expect(axisKind.getZ(0)).toBeGreaterThan(0)
  shots.impacts.length = 0
  for (let i=0; i<22; i++) step()
  expect(mesh.visible).toBe(false)
  Object.assign(ctx,{ mode: 'siege', phase: 'play' })
  plugin.onModeChange!(ctx,ctx.mode)
  expect(city.children).toEqual([root])
  field.sync([shot(2)],bodies,dt,0)
  expect(mesh.parent).toBe(ctx.scene)
  expect(mesh.visible).toBe(true)
  Object.assign(ctx,{ phase: 'ended' })
  plugin.update!(ctx,dt)
  expect(mesh.visible).toBe(false)
  cleanup?.()
  expect(field.sync).toBe(before)
  expect(dispose).toHaveBeenCalledOnce()
  expect(ctx.scene.children).toHaveLength(0)
})

it('tracks the luminous head, trailing edge and floor, then expands, expires and reuses one buffer', () => {
  const fx = new Effects()
  const g = fx.batch.mesh.geometry
  const { sourceSize, axisKind, radiance } = g.attributes
  const storage = sourceSize.array
  const s = shot(1)
  fx.sync([s],bodies,dt)
  expect(g.instanceCount).toBe(3)
  expect(axisKind.getW(0)).toBe(2)
  expect(sourceSize.getY(0)).toBeCloseTo(surfaceAt(1,0)+.068)
  const intensity = radiance.getW(0)
  s.x = 3
  s.y = 3
  fx.sync([s],bodies,dt)
  expect(sourceSize.getX(0)).toBe(3)
  expect(radiance.getW(0)).toBeLessThan(intensity)
  expect(axisKind.getW(1)).toBe(1)
  expect(axisKind.getX(1)).toBeCloseTo(3-18*.13)
  expect(sourceSize.getX(2)).toBe(3)
  fx.event(hit)
  fx.event({ ...hit, type: 'break' })
  fx.sync([],bodies,dt)
  expect(g.instanceCount).toBe(2)
  const front = axisKind.getZ(0)
  for (let i=0; i<9; i++) fx.sync([],bodies,dt)
  expect(g.instanceCount).toBe(1)
  expect(axisKind.getZ(0)).toBeGreaterThan(front)
  for (let i=0; i<10; i++) fx.sync([],bodies,dt)
  expect(g.instanceCount).toBe(0)
  fx.event(hit)
  fx.sync([],bodies,dt)
  expect(axisKind.getZ(0)).toBe(front)
  expect(g.attributes.sourceSize.array).toBe(storage)
  fx.batch.dispose()
})

it('caps crowded flights and suppresses flash and ring motion when requested', () => {
  const fx = new Effects(), shots = Array.from({ length: 40 }, (_,i) => shot(i))
  const g = fx.batch.mesh.geometry
  fx.tier = 'high'
  fx.sync(shots,bodies,dt)
  expect(g.instanceCount).toBe(12)
  fx.low = true
  fx.sync(shots,bodies,dt)
  expect(g.instanceCount).toBe(6)
  fx.calm = true
  fx.event(hit)
  fx.sync([],bodies,dt)
  expect(g.instanceCount).toBe(1)
  expect(g.attributes.axisKind.getZ(0)).toBe(0)
  fx.batch.dispose()
})

it('keeps the mounted update and busy simulation within the per-tick heap budget', () => {
  const field = SeismicSlamVisuals.prototype
  // Isolate the observer from the simulation and spy call histories.
  const sync = field.sync, event = field.event, tier = field.setTier
  field.sync = field.event = field.setTier = () => {}
  const ctx = { scene: new THREE.Scene(), mode: 'duel', phase: 'play', paused: false } as FeatureContext
  const shots = [shot(0),shot(1),shot(2),shot(3)]
  function run(n: number) {
    for (let i=0; i<n; i++) {
      plugin.update!(ctx,dt)
      if (i%12 === 0) field.event(hit,bodies)
      if (i%9 === 0) field.event(launch,bodies)
      for (let j=0; j<shots.length; j++) shots[j].x = (i%56)*.25+j
      field.sync(shots,bodies,dt,i*dt)
    }
  }
  try {
    cleanup = plugin.mount!(ctx)
    field.setTier('high')
    run(12000)
    expect((ctx.scene.children[0] as Effects['batch']['mesh']).geometry.instanceCount).toBeGreaterThanOrEqual(12)
    const samples: number[] = []
    for (let i=0; i<11; i++) {
      const start = process.memoryUsage().heapUsed
      run(256)
      const bytes = (process.memoryUsage().heapUsed-start)/256
      if (bytes >= 0) samples.push(bytes)
    }
    // Ignore collections and use the median to reject unrelated runner activity.
    samples.sort((a,b) => a-b)
    expect(samples.length).toBeGreaterThan(2)
    expect(samples[samples.length >> 1]).toBeLessThan(2000)
  } finally {
    cleanup?.()
    field.sync = sync
    field.event = event
    field.setTier = tier
  }
})

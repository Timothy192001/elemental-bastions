import * as THREE from 'three'
import { afterEach, expect, it } from 'vitest'
import { CastEffects } from '../src/features/astra-ref-ability-cast-vfx/effects.ts'
import { tint } from '../src/features/astra-ref-ability-cast-vfx/batch.ts'
import plugin from '../src/features/astra-ref-ability-cast-vfx/register.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { chargeElement, chargeNow, showCharge } from '../src/game/hold-charge.ts'
import { SeismicSlamVisuals } from '../src/game/seismic-slam-visuals.ts'
import { surfaceAt } from '../src/game/terrain.ts'

type Frame = Parameters<CastEffects['sync']>
type Shot = Frame[0][number]
type Event = Parameters<CastEffects['event']>[0]
const dt = 1/60
const bodies: Frame[1] = {
  part(id, part, out) {
    if (id !== 7) return false
    const hand = part === 'handR' || part === 'handL'
    const right = part === 'handR' || part === 'elbowR'
    out.set(right ? .32 : -.32, hand ? 1.36 : 1.24, hand ? right ? .6 : .4 : .2)
    return true
  },
}
const hit = { type: 'hit', el: 'fire', x: 2, y: 1, z: 3, size: 1 } as Event
const shot = (id: number): Shot => ({ id, kind: 'bolt', phase: 'live', x: 0, y: 1.3, z: 1, r: .4, el: 'fire' } as Shot)
const saved = { ...chargeNow.match }
afterEach(() => { Object.assign(chargeNow.match, saved) })

it.each(['earth','fire','water','air'] as const)('tracks %s hands and fades the spill without dropping lights', el => {
  const scene = new THREE.Scene()
  const fx = new CastEffects(scene)
  const light = fx.palm.light
  fx.player = 7
  showCharge(chargeNow.match, true, chargeElement(el), .2, 0)
  fx.sync([], bodies, dt)
  const g = fx.batch.mesh.geometry
  const size = g.attributes.startSize.getW(1)
  expect(g.instanceCount).toBe(4)
  expect(light.position.z).toBeGreaterThan(.6)
  expect(light.color.equals(tint[chargeElement(el)])).toBe(true)
  const first = light.intensity
  expect(first).toBeGreaterThan(0)
  showCharge(chargeNow.match, true, chargeElement(el), 1, Math.PI)
  fx.sync([], bodies, dt)
  expect(g.attributes.startSize.getW(3)).toBeGreaterThan(size)
  expect(light.position.x).toBeLessThan(0)
  expect(light.intensity).toBeGreaterThan(first)
  showCharge(chargeNow.match, false)
  for (let i = 0; i < 24; i++) fx.sync([], bodies, dt)
  const last = light.intensity
  fx.sync([], bodies, dt)
  expect(light.intensity).toBeGreaterThan(0)
  expect(light.intensity).toBeLessThan(last)
  for (let i = 0; i < 60; i++) fx.sync([], bodies, dt)
  expect(light.intensity).toBe(0)
  expect(fx.batch.mesh.visible).toBe(false)
  expect(scene.children.filter(o => o instanceof THREE.PointLight)).toHaveLength(2)
  fx.dispose()
  expect(scene.children).toHaveLength(0)
})

it('joins sampled turns, separates simultaneous shots and retires their tails', () => {
  const fx = new CastEffects(new THREE.Scene())
  const a = shot(1), b = shot(2)
  b.el = 'air'
  b.x = 7
  for (let i = 0; i < 4; i++) {
    a.x = i
    a.z = i*i
    b.z = -i
    fx.sync([a,b], bodies, 1/30)
  }
  const g = fx.batch.mesh.geometry
  const attr = g.attributes
  expect(g.instanceCount).toBe(8)
  // Last segment of one strip and first of its neighbour see the same chord.
  expect(attr.startSize.getX(0)).toBe(attr.finishKind.getX(1))
  expect(attr.previousPoint.getX(0)).toBe(attr.startSize.getX(1))
  expect(attr.finishKind.getZ(0)).toBe(attr.nextPoint.getZ(1))
  expect(attr.span.getX(0)).toBe(attr.span.getY(1))
  expect(attr.startSize.getX(3)).toBe(3)
  expect(attr.startSize.getX(7)).toBe(7)
  fx.sync([], bodies, dt)
  expect(g.instanceCount).toBe(6)
  for (let i = 0; i < 12; i++) fx.sync([], bodies, dt)
  expect(g.instanceCount).toBe(0)
  fx.dispose()
})

it('tracks the live jet length and merges repeated hits into one ground ring', () => {
  const fx = new CastEffects(new THREE.Scene())
  const jet = Object.assign(shot(1), { kind: 'jet' as const, el: 'water' as const, yaw: Math.PI/2, len: 5 })
  fx.sync([jet], bodies, dt)
  expect(fx.flight.light.position.x).toBeCloseTo(5)
  jet.len = 2
  fx.sync([jet], bodies, dt)
  expect(fx.flight.light.position.x).toBeCloseTo(2)
  const contact = { ...hit, el: jet.el }
  fx.event(contact)
  fx.sync([], bodies, .1)
  const g = fx.batch.mesh.geometry
  const start = g.attributes.startSize
  const small = start.getW(0)
  fx.event(contact)
  fx.sync([], bodies, .1)
  expect(g.instanceCount).toBe(2)
  expect(g.attributes.finishKind.getW(0)).toBe(2)
  expect(start.getY(0)).toBeCloseTo(surfaceAt(2,3) + .085)
  expect(start.getW(0)).toBeGreaterThan(small)
  for (let i = 0; i < 5; i++) fx.sync([], bodies, .1)
  expect(g.instanceCount).toBe(0)
  fx.dispose()
})

it('bounds the pool, sheds trails at low quality and suppresses the flash with reduced motion', () => {
  const fx = new CastEffects(new THREE.Scene())
  const shots = Array.from({ length: 40 }, (_, i) => shot(i))
  const g = fx.batch.mesh.geometry
  const buffer = g.attributes.startSize
  fx.tier = 'high'
  fx.sync(shots, bodies, dt)
  expect(g.instanceCount).toBe(8)
  fx.tier = 'low'
  fx.sync(shots, bodies, dt)
  expect(g.instanceCount).toBe(6)
  fx.clear()
  fx.calm = true
  fx.event(hit)
  fx.sync([], bodies, dt)
  expect(g.instanceCount).toBe(1)
  expect(g.attributes.startSize).toBe(buffer)
  fx.clear()
  expect(fx.flight.light.intensity).toBe(0)
  expect(g.instanceCount).toBe(0)
  fx.dispose()
})

// Isolate the plugin's additions from the host renderer. Restore the real methods even on a failed assertion.
function mounted(check: (ctx: FeatureContext, visual: SeismicSlamVisuals, mesh: THREE.Mesh<THREE.InstancedBufferGeometry>) => void) {
  const p = SeismicSlamVisuals.prototype
  const { sync, event, clear, setTier } = p
  const idle = () => {}
  p.sync = p.event = p.clear = idle
  const ctx = { scene: new THREE.Scene(), phase: 'play', mode: 'duel', paused: false, hook: () => ({ me: { id: 7 } }) } as unknown as FeatureContext
  try {
    const off = plugin.mount!(ctx)
    try {
      plugin.onModeChange!(ctx, ctx.mode)
      plugin.update!(ctx, dt)
      check(ctx, Object.create(p), ctx.scene.getObjectByName('Elemental casts') as THREE.Mesh<THREE.InstancedBufferGeometry>)
    } finally { if (off) off() }
    expect(ctx.scene.children).toHaveLength(0)
    expect(p.sync).toBe(idle)
    expect(p.event).toBe(idle)
    expect(p.clear).toBe(idle)
    expect(p.setTier).toBe(setTier)
  } finally { Object.assign(p, { sync, event, clear, setTier }) }
}

it('listens for tap casts, freezes on pause and clears on rematch or leaving play', () => {
  mounted((ctx, v, mesh) => {
    v.event({ ...hit, by: 7, yaw: 0, type: 'launch' }, bodies)
    v.sync([], bodies, dt, 1)
    expect(mesh.geometry.instanceCount).toBe(4)
    Object.assign(ctx, { paused: true })
    v.sync([], bodies, 1, 2)
    expect(mesh.visible).toBe(true)
    Object.assign(ctx, { paused: false })
    v.clear()
    plugin.update!(ctx, dt)
    expect(mesh.visible).toBe(false)
    v.event(hit, bodies)
    v.sync([], bodies, dt, 3)
    expect(mesh.visible).toBe(true)
    Object.assign(ctx, { phase: 'ended' })
    plugin.update!(ctx, dt)
    expect(mesh.visible).toBe(false)
  })
})

it('stays within the charging and held allocation limits', () => {
  mounted((ctx, v, mesh) => {
    const empty: Shot[] = []
    const view = chargeNow.match
    showCharge(view, true, 'flame', 0, .14)
    function run(n: number, full: boolean) {
      for (let i = 0; i < n; i++) {
        view.level = full ? 1 : (i % 70)/70
        plugin.update!(ctx, dt)
        v.sync(empty, bodies, dt, i*dt)
      }
    }
    for (const full of [false, true]) {
      run(12000, full)
      expect(mesh.geometry.instanceCount).toBe(4)
      const samples: number[] = []
      for (let j = 0; j < 7; j++) {
        globalThis.gc?.()
        const start = process.memoryUsage().heapUsed
        run(600, full)
        const delta = process.memoryUsage().heapUsed - start
        if (delta >= 0) samples.push(delta / 600)
      }
      samples.sort((a,b) => a-b)
      const bytes = samples[Math.floor(samples.length/2)]
      console.log(full ? 'holding' : 'charging', bytes, 'bytes/tick', process.version)
      expect(bytes).toBeLessThan(full ? 3000 : 6000)
    }
  })
})

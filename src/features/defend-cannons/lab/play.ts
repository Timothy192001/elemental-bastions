// The real raid without its picture, with the two army orders and somebody who serves a cannon the way a fair player does.
import type * as THREE from 'three'
import { buildCityPerimeter, perimeterFromLayout } from '../../../bases/city-details/walls-gates-towers/index.ts'
import { createCityThemeKit } from '../../../bases/city-details/theme-kits/index.ts'
import type { FactionId } from '../../../bases/core/index.ts'
import { CANNON, gunnerSpot } from '../../../bases/city-expansion/wall-defense/index.ts'
import { layOn } from '../../../bases/city-expansion/wall-defense/wallCannons.ts'
import { CityDefense, type CityDefenseOptions } from '../../../bases/integration/city-defense/index.ts'
import { starterBaseLayout } from '../../../bases/layout/index.ts'
import { Army } from '../../war-gate-army-orders/army.ts'
import { DefendCannons } from '../register.ts'

export const TICK = 1 / 20
const quiet = new Proxy({}, { get: () => () => undefined }) as unknown as CityDefenseOptions['cards']

export function makeRaid(faction: FactionId, seed = 1): CityDefense {
  const layout = starterBaseLayout(faction, 1)
  const materials = new Map<string, THREE.Material>()
  buildCityPerimeter(perimeterFromLayout(layout, { textureSize: 64, detail: 'lite' })).group.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | undefined
    if (m) materials.set(m.name, m)
  })
  return new CityDefense({ faction, layout, seed, quality: 'low', shadows: false, colliders: [], materials, kit: createCityThemeKit({ faction, seed: 1, textureSize: 64 }), cards: quiet })
}

/** Takes the cannon beside the gate, turns it as fast as a crew does, and fires when it lies on the thick of them. */
export function serve(d: CityDefense, dt: number): void {
  const { cannons, manning } = d.walls
  if (!manning) return cannons.take(cannons.list.find((c) => c.id === 'cannon-front-2')!, 'player')
  let best: { yaw: number; pitch: number } | null = null
  let most = 0
  for (const f of d.raid.living) {
    const t = Math.hypot(f.x - manning.x, f.z - manning.z) / CANNON.speed
    const [x, z] = [f.x + f.vx * t, f.z + f.vz * t]
    const n = d.raid.living.filter((o) => Math.hypot(o.x - f.x, o.z - f.z) < 4).length + (f.breacher ? 3 : 0)
    const lay = n > most ? layOn(manning, x, 0.4, z) : null
    if (lay) [best, most] = [lay, n]
  }
  if (!best) return
  const step = (from: number, to: number, v: number): number => from + Math.max(-v * dt, Math.min(v * dt, to - from))
  manning.yaw = step(manning.yaw, best.yaw, CANNON.slewYaw * 0.6)
  manning.pitch = step(manning.pitch, best.pitch, CANNON.slewPitch * 0.6)
  if (Math.abs(manning.yaw - best.yaw) + Math.abs(manning.pitch - best.pitch) < 0.03) d.walls.fire()
}

export function frameOf(d: CityDefense) {
  const c = d.walls.manning
  return { player: c ? gunnerSpot(c) : { x: 9.6, y: d.walls.space.plan.height, z: 40.4, yaw: 0 }, camera: { from: { x: 0, y: 5, z: 20 }, dir: { x: 0, y: 0, z: 1 } } }
}

export function play(faction: FactionId, o: { stance: 'charge' | 'hold'; player: boolean; on: boolean; seed?: number }) {
  const d = makeRaid(faction, o.seed)
  const mine = o.on ? new DefendCannons(d) : null
  const army = new Army(d)
  army.give(o.stance)
  let gate = 1
  let t = 0
  for (; t < 700 && !d.raid.over; t += TICK) {
    if (o.player) serve(d, TICK)
    d.update(TICK, frameOf(d))
    mine?.update()
    army.update(TICK)
    gate = Math.min(gate, d.report().gate)
  }
  const out = { ended: d.raid.phase, wave: d.raid.wave, gate, men: d.walls.garrison.living.length, felled: d.raid.felled, seconds: t, fired: { ...mine?.fired } }
  mine?.dispose()
  d.dispose()
  return out
}

// Gale's wind threw "cut grass" about, on every ground: the chip of rock Stone's blows leave, painted bright green. Now it
// lifts what lies there. No mesh, light or shader is added: both shapes are in the game's own particles. README.md.
import * as THREE from 'three'
import { makeRng } from '../../bases/core/index.ts'
import { AirVisuals } from '../../game/air-visuals.ts'
import { gritFromGround } from '../../game/earth-fx.ts'
import { groundOf, type Ground } from '../../game/foot-kick.ts'
import { surfaceAt as treadAt } from '../../game/footsteps.ts'
import { groundTintAt, pavedAt } from '../../game/ground-tint.ts'
import { currentMap } from '../../game/maps.ts'
import { surfaceAt } from '../../game/terrain.ts'
import { swap } from '../arena-combat-balance/listen.ts'
import type { FeaturePlugin } from '../types.ts'
import { LIFTS, PATCH, bladeColour, liftOf } from './rules.ts'

/** a multiple of the three kinds of grass */
const SHADES = 6
const dry = (): boolean => false

function mount(): () => void {
  const rnd = makeRng(7301)
  const tint = new THREE.Color()
  // the patch the last piece came from
  let map: ReturnType<typeof currentMap> | null = null
  let px = 0
  let pz = 0
  let ground: Ground = 'none'
  // (a few shades of its crumbs and its blades, worked out once: that is what would leave garbage behind for each piece)
  const crumbs = new Uint32Array(SHADES)
  const blades = new Uint32Array(SHADES)

  const look = (x: number, z: number): void => {
    const now = currentMap()
    if (map === now && (x - px) * (x - px) + (z - pz) * (z - pz) < PATCH * PATCH) return
    map = now
    px = x
    pz = z
    ground = groundOf(treadAt(x, z, dry), now.court?.stone ?? null, pavedAt(x, z), false)
    const colour = groundTintAt(x, z, tint).getHex()
    for (let i = 0; i < SHADES; i++) {
      crumbs[i] = gritFromGround(colour, i / (SHADES - 1))
      blades[i] = bladeColour(colour, i / SHADES)
    }
  }

  return swap(AirVisuals.prototype, 'bit', () => function (this: AirVisuals, x, y, z, vx, vy, vz) {
    look(x, z)
    const what = liftOf(ground, rnd())
    if (!what) return
    this.made.bits++
    const bus = this['bus']
    if (what === 'blade') return bus.leafFall(x, y, z, vx, vy, vz, surfaceAt(x, z), blades[Math.floor(rnd() * SHADES)])
    const at = bus['cursor']
    bus.grit(x, y, z, vx, vy, vz, surfaceAt(x, z), crumbs[Math.floor(rnd() * SHADES)])
    // (a phone short of time leaves some out: then the last piece is somebody else's)
    if (bus['cursor'] !== at) bus['baseSize'][at] *= LIFTS[ground]!.crumb
  })
}

const plugin: FeaturePlugin = { id: 'gale-lifted-ground', label: 'What the wind lifts', mount }
export default plugin

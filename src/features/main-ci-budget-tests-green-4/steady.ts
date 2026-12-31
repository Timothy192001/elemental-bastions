// The woven siege banners' frame as it should be on main: the same frame as `stir` in siege-woven-banners.patch (beside this
// file), which the integrator applies to src/features/siege-woven-banners. This copy works on banners that the unchanged
// feature has hung, so that the frame can be checked and measured here (tests/main-ci-budget-tests-green-4.vitest.ts,
// fall-probe.ts) without editing that feature. The game does not load this file. README.md says why it is written this way.
import { LOOP } from '../city-banner-cloth-sway/sway.ts'
import { setWear } from '../siege-woven-banners/loom.ts'
import { FALL, WALL_SPOTS, wornAt } from '../siege-woven-banners/rules.ts'
import type { Hung } from '../siege-woven-banners/register.ts'

type Old = Hung['walls'][number]

/** What `stir` reads of a siege. */
export interface Openings { match: { walls: { openings: readonly { id: string }[] } } }

/**
 * One banner of the front wall, as the patch has it. `down`: its wall is open; `fell`: seconds since then. `high`: from its
 * bar to the ground, `floor` the drop to where it lies, `land` the seconds it takes to get there and `seed` its own swing as
 * it falls (all as `fallAt` has them). `k`: how far it has swung over (-1: not yet). `hp`: the wall's strength when its
 * wear was last worked out.
 */
export interface Banner {
  mesh: Old['mesh']
  part: Old['part']
  high: number
  floor: number
  land: number
  seed: number
  hp: number
  worn: number
  hot: number
  down: boolean
  fell: number
  k: number
}

/** The wind's clock (the feature's own is private to it). */
export const time = { value: 0 }

/** The banners `hang` put up, as the patched `hang` would have them: their still matrix written once, by hand from then on. */
export function steady(on: Hung): Banner[] {
  const out: Banner[] = []
  on.walls.forEach((b, i) => {
    const mesh = b.mesh
    mesh.updateMatrix()
    mesh.matrixAutoUpdate = false
    const high = b.high
    const land = Math.sqrt((2 * Math.max(0.1, high - FALL.rest)) / FALL.gravity)
    // (its wear is put on now, so that the frame works it out only when the wall changes: code that ran only on a siege's
    // first frame threw the compiled frame away there)
    const part = b.part
    const hot = part.burnLeft > 0 ? 1 : 0
    const worn = wornAt(part.hp / part.maxHp)
    setWear(mesh.geometry, worn, hot)
    out.push({ mesh, part, high, floor: high - FALL.rest, land, seed: i * 1.9 + 0.7, hp: part.hp, worn, hot, down: false, fell: 0, k: -1 })
  })
  return out
}

/** `fallAt`'s drop without its branch: the same value to the last bit (the test holds the two together). */
export function dropAt(t: number, height: number): number {
  const land = Math.sqrt((2 * Math.max(0.1, height - FALL.rest)) / FALL.gravity)
  const late = t - land - FALL.lie
  return Math.min(height - FALL.rest, 0.5 * FALL.gravity * t * t) + Math.min(1, Math.max(0, late / FALL.sink)) * FALL.deep
}

/**
 * One frame. Allocates nothing once compiled, leans on nothing that is compiled later than itself, and works out only what
 * moves. A function called once a frame is compiled long after this loop, and until then every number in it is a new object:
 * three's Euler to quaternion step (through `rotation`) made about 550 bytes a frame that way and an uninlined `fallAt` about
 * 900, and either failed the budget test on CI. So `fallAt`'s pose is worked out here, and the falling banner's matrix written
 * as `Object3D.updateMatrix` would make it of that place and turn (Euler order YXZ, scale 1). Nothing in here may be run first
 * only seconds into a fall, or the compiled frame is thrown away just then. The wall's wear is worked out again only when its
 * strength or its fire changes.
 */
export function stir(s: Openings, walls: Banner[], dt: number): void {
  time.value = (time.value + dt) % LOOP
  for (let i = 0; i < walls.length; i++) {
    const b = walls[i]
    const part = b.part
    const hot = part.burnLeft > 0 ? 1 : 0
    if (part.hp !== b.hp || hot !== b.hot) {
      b.hp = part.hp
      const worn = wornAt(part.hp / part.maxHp)
      if (worn !== b.worn || hot !== b.hot) setWear(b.mesh.geometry, (b.worn = worn), (b.hot = hot))
    }
    if (!b.down) {
      // (stored every frame it stands, so that the compiled frame knows this store when its wall comes down)
      b.down = open(s.match.walls.openings, part.id)
      if (!b.down) continue
    }
    const mesh = b.mesh
    if (!mesh.visible) continue
    // `fallAt` (rules.ts), sum for sum
    const t = (b.fell += dt)
    const land = b.land
    const k = Math.min(1, Math.max(0, t / land))
    const late = t - land - FALL.lie
    // (both asked every frame: a question first asked on landing would be new to the compiled frame)
    const swings = k !== b.k
    const sinks = late > 0
    const at = WALL_SPOTS[i]
    const p = mesh.position
    const e = mesh.matrix.elements
    if (swings) {
      b.k = k
      const out = FALL.out * k * k
      const tilt = (Math.PI / 2) * k * k * (3 - 2 * k)
      const roll = Math.sin(t * 5 + b.seed) * 0.22 * k * (1 - k) * 4 * 0.6
      const turn = Math.sin(b.seed * 2.7) * 0.45 * k
      p.x = at.x + roll
      p.z = at.z - out
      const ca = Math.cos(tilt)
      const sa = Math.sin(tilt)
      const cb = Math.cos(turn)
      const sb = Math.sin(turn)
      const cc = Math.cos(roll)
      const sc = Math.sin(roll)
      const bc = cb * cc
      const bs = cb * sc
      const sbc = sb * cc
      const sbs = sb * sc
      e[0] = bc + sbs * sa
      e[1] = ca * sc
      e[2] = bs * sa - sbc
      e[3] = 0
      e[4] = sbc * sa - bs
      e[5] = ca * cc
      e[6] = sbs + bc * sa
      e[7] = 0
      e[8] = ca * sb
      e[9] = -sa
      e[10] = ca * cb
      e[11] = 0
      e[12] = p.x
      e[14] = p.z
      e[15] = 1
    }
    // (it lies still from the moment it is down until it begins to sink)
    if (swings || sinks) {
      p.y = at.y - (Math.min(b.floor, 0.5 * FALL.gravity * t * t) + Math.min(1, Math.max(0, late / FALL.sink)) * FALL.deep)
      e[13] = p.y
      mesh.matrixWorldNeedsUpdate = true
    }
    mesh.visible = !(late > FALL.sink)
  }
}

function open(openings: readonly { id: string }[], id: string): boolean {
  // (by index: an iterator would be an object a frame until this is compiled)
  for (let i = 0; i < openings.length; i++) if (openings[i].id === id) return true
  return false
}

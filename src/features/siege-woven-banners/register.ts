// Woven banners: the banners of a base siege (War Gate, Attack and Defend) are the city's cloth with the faction's emblem,
// and no longer flat, glowing boards. They blow in the wind, wear with the wall they hang on and come down with it. Looks
// only: nothing on the page, nothing to press, and the siege's rules are not touched. README.md.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { Stage3, type SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { getSettings } from '../../game/settings.ts'
import { CALM } from '../city-banner-cloth-sway/looks.ts'
import { LOOP } from '../city-banner-cloth-sway/sway.ts'
import type { FeaturePlugin } from '../types.ts'
import { hung, setPhase, setWear, unweave, weave, type Woven } from './loom.ts'
import { takeOut, type Size } from './planks.ts'
import { WALL_HANG, WALL_SPOTS, campHang, fallAt, gateHang, wornAt, type FallPose } from './rules.ts'

type Tier = 'low' | 'medium' | 'high'
type Cloth = ReturnType<typeof hung>

/** What is read of a siege (private there; the test says so if it changes). */
interface Siege {
  h: { scene: THREE.Scene; heightAt(x: number, z: number): number; tier(): Tier }
  world: { root: THREE.Group; flags: readonly { x: number; m: THREE.Object3D }[] }
  match: Pick<SiegeMatch, 'o' | 'walls'>
}
type Host = Siege & Pick<Stage3, 'init' | 'draw' | 'dispose'>

/** One banner of the front wall. `fell`: seconds since its wall went down, -1 while it stands. */
interface Banner { mesh: Cloth; part: SiegeMatch['walls']['parts'][number]; high: number; worn: number; hot: number; fell: number }
export interface Hung {
  walls: Banner[]
  still: Cloth[]
  /** The gate's gantry is another feature's, and up a frame or two after the siege: how often it is still looked for. */
  looks: number
  gate: (gantry: THREE.Object3D) => void
}

/** The boards the siege and its gantry draw for flags (m). */
const CAMP_BOARD = [[0.9, 3, 0.04]] as const
const GATE_BOARDS = [[0.66, 1.5, 0.05], [0.66, 0.16, 0.06]] as const

const GANTRY = 'ov83-gantry'

/** The wind's clock, one for all cloth here. */
const time = { value: 0 }
let pace = 1
/** What has been woven, for a rematch, until another mode begins. */
const woven = new Map<FactionId, Woven>()
const pose: FallPose = { drop: 0, out: 0, tilt: 0, roll: 0, turn: 0, gone: false }

function clothOf(f: FactionId, tier: Tier): Woven {
  let w = woven.get(f)
  // (a phone keeps to the small picture: 4 MB instead of 16)
  if (!w) woven.set(f, (w = weave(f, tier === 'high' ? 1024 : 512, time)))
  return w
}

export function putAway(): void {
  for (const w of woven.values()) unweave(w)
  woven.clear()
}

/** Hangs the cloth and takes the boards away. */
export function hang(s: Siege, base: Woven, camp: Woven): Hung {
  const { h, world, match } = s
  const quality = h.tier()
  const out: Hung = { walls: [], still: [], looks: 30, gate: () => {} }

  const boards = world.flags.map((f) => f.m)
  const dyed = (boards[0] as THREE.Mesh | undefined)?.material
  for (const b of boards) b.visible = false
  WALL_SPOTS.forEach((at, i) => {
    const part = match.walls.parts.find((p) => p.outZ === -1 && p.box.minX < at.x && p.box.maxX > at.x)
    if (!part) return
    const mesh = hung(base, [WALL_HANG], quality)
    mesh.name = 'siege-woven-banner'
    setPhase(mesh.geometry, i * 2.1)
    mesh.position.set(at.x, at.y, at.z)
    world.root.add(mesh)
    out.walls.push({ mesh, part, high: at.y - h.heightAt(at.x, at.z - 1.5), worn: 0, hot: 0, fell: -1 })
  })

  const swap = (o: THREE.Object3D | undefined, sizes: readonly Size[], make: typeof campHang, w: Woven, name: string): void => {
    if (!(o instanceof THREE.Mesh)) return
    const at = takeOut(o.geometry, sizes).filter((p) => p.maxY - p.minY > 1)
    if (!at.length) return
    const cloth = hung(w, at.map(make), quality)
    cloth.name = name
    // (it goes where its beam goes, and falls with it)
    o.add(cloth)
    out.still.push(cloth)
  }
  out.gate = (gantry) => swap(gantry, GATE_BOARDS, gateHang, base, 'siege-woven-gate')
  // the camp's boards are in one mesh with its tents
  swap(world.root.children.find((o) => o instanceof THREE.Mesh && o.material === dyed && !boards.includes(o)), CAMP_BOARD, campHang, camp, 'siege-woven-camp')
  return out
}

/** The gantry, once it is there. */
function seekGate(scene: THREE.Scene, on: Hung): void {
  on.looks--
  const gantry = scene.children.find((o) => o.name === GANTRY) ?? scene.getObjectByName(GANTRY)
  if (!gantry) return
  on.looks = 0
  on.gate(gantry)
}

/** One frame. Allocates nothing. */
export function stir(s: Pick<Siege, 'match'>, on: Hung, dt: number): void {
  time.value = (time.value + dt * pace) % LOOP
  for (let i = 0; i < on.walls.length; i++) {
    const b = on.walls[i]
    const worn = wornAt(b.part.hp / b.part.maxHp)
    const hot = b.part.burnLeft > 0 ? 1 : 0
    if (worn !== b.worn || hot !== b.hot) setWear(b.mesh.geometry, (b.worn = worn), (b.hot = hot))
    if (b.fell < 0) {
      if (!open(s.match, b.part.id)) continue
      b.fell = 0
    }
    if (!b.mesh.visible) continue
    const at = WALL_SPOTS[i]
    fallAt((b.fell += dt), b.high, i * 1.9 + 0.7, pose)
    b.mesh.position.set(at.x + pose.roll, at.y - pose.drop, at.z - pose.out)
    b.mesh.rotation.set(pose.tilt, pose.turn, pose.roll, 'YXZ')
    b.mesh.visible = !pose.gone
  }
}

function open(m: Siege['match'], id: string): boolean {
  for (const o of m.walls.openings) if (o.id === id) return true
  return false
}

export function takeDown(on: Hung): void {
  for (const m of [...on.walls.map((b) => b.mesh), ...on.still]) {
    m.removeFromParent()
    m.geometry.dispose()
  }
  on.walls = []
  on.still = []
}

/** Puts `make`'s answer in the place of `of[name]`; the function it returns puts the old one back. */
function take<K extends 'init' | 'draw' | 'dispose'>(name: K, make: (own: Host[K]) => (this: Host, ...a: never[]) => unknown): () => void {
  const of = Stage3.prototype as unknown as Record<K, unknown>
  const own = of[name]
  const mine = (of[name] = make(own as Host[K]))
  return () => {
    if (of[name] === mine) of[name] = own
  }
}

/** Hangs cloth in every siege until `undo`. */
export function settle(): { undo: () => void; of: (s: object) => Hung | undefined; idle: () => boolean } {
  const live = new Map<object, Hung>()
  const leave = (s: object): void => {
    const on = live.get(s)
    if (on) takeDown(on)
    live.delete(s)
  }
  const undo = [
    // (with the rest of the siege's world, behind the loading screen: its program is made there)
    take('init', (own) => function (this: Host) {
      own.call(this)
      try {
        const { o } = this.match
        const tier = this.h.tier()
        // (asked once a siege: the settings are copied each time)
        pace = getSettings().reduceMotion ? CALM : 1
        live.set(this, hang(this, clothOf(o.defender, tier), clothOf(o.attacker, tier)))
      } catch (e) {
        console.warn('siege-woven-banners: this siege keeps its boards.', e)
      }
    }),
    take('draw', (own) => function (this: Host, ...a: Parameters<Host['draw']>) {
      own.apply(this, a)
      const on = live.get(this)
      if (!on) return
      if (on.looks > 0) seekGate(this.h.scene, on)
      stir(this, on, a[0])
    } as never),
    take('dispose', (own) => function (this: Host) {
      leave(this)
      own.call(this)
    }),
  ]
  return {
    of: (s) => live.get(s),
    idle: () => live.size === 0,
    undo: () => {
      for (const f of undo.reverse()) f()
      for (const s of [...live.keys()]) leave(s)
      putAway()
    },
  }
}

let now: ReturnType<typeof settle> | null = null

const plugin: FeaturePlugin = {
  id: 'siege-woven-banners',
  label: 'Woven siege banners',
  mount() {
    now = settle()
    return now.undo
  },
  onModeChange(_ctx, mode) {
    // (a base screen may lie over a siege that is still there)
    if (mode !== 'siege' && now?.idle()) putAway()
  },
}

export default plugin

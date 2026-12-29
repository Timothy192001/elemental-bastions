// The marks on a siege's ground, drawn as something that happens to the ground: where a trebuchet's shot will land it chars,
// cracks, freezes or whirls from the middle outward, and a place that can be taken has a slim ring that fills. Until now
// both were thick flat bands. Looks only: who is struck, when and how wide is the fight's own. See README.md.
import { joinSieges, type SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { SiegeWorld, type WorldDeps } from '../../bases/integration/stage3/siege-world.ts'
import { INNER_ZONE_IDS, zoneState } from '../../bases/siege/inner/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { getSettings } from '../../game/settings.ts'
import type { Engine, ShotField } from '../siege-ram-catapult/rules.ts'
import type { FeaturePlugin } from '../types.ts'
import type { Ground } from './marks.ts'
import { PlaceMarks, ShotMarks, type PlaceNow } from './shots.ts'

type Drawn = { visible: boolean; position: { x: number; z: number } }

/** What is used of the siege's world that is private there (the test says so if it goes). */
export interface World {
  match: SiegeMatch
  time: number
  root: import('three').Object3D
  d: WorldDeps
  rings: { fill: Drawn; id: string }[]
  zones(): void
  dispose(): void
}
/** And of the engines' looks. */
export interface Looks {
  group: import('three').Object3D
  faction: FactionId
  ground: Ground
  ring: { visible: boolean }
  fill: { visible: boolean }
  update(dt: number, engines: readonly Engine[], shots: ShotField): void
  dispose(): void
}

const calm = (): boolean => getSettings().reduceMotion
const now: PlaceNow = { x: 0, z: 0, progress: 0, contested: false }

/**
 * Lays itself over two methods of `proto`: `draw` runs after the first, with what `make` made for that object; the second
 * gives it back. If anything in here throws, that object is drawn as before (`back`). What it returns takes it all off again.
 */
function over<T extends { dispose(): void }, M extends { dispose(): void }, K extends 'zones' | 'update'>(
  proto: T, name: K & keyof T, make: (on: T) => M, draw: (on: T, mine: M, args: never[]) => void, back: (on: T) => void = () => undefined,
): () => void {
  const was = proto[name] as unknown as (...args: never[]) => void
  const { dispose } = proto
  if (typeof was !== 'function' || typeof dispose !== 'function') throw new Error(`siege-strike-marks: no ${name}`)
  const all = new Map<T, M | null>()
  const drop = (on: T, keep: boolean): void => {
    all.get(on)?.dispose()
    back(on)
    if (keep) all.set(on, null)
    else all.delete(on)
  }
  const mine = function (this: T, ...args: never[]): void {
    was.apply(this, args)
    try {
      let m = all.get(this)
      if (m === undefined) all.set(this, (m = make(this)))
      if (m) draw(this, m, args)
    } catch (e) {
      console.warn('siege-strike-marks is off for this fight.', e)
      drop(this, true)
    }
  }
  const end = function (this: T): void {
    drop(this, false)
    dispose.call(this)
  }
  proto[name] = mine as unknown as typeof proto[typeof name]
  proto.dispose = end
  return () => {
    // (only if nobody has laid themselves over it since)
    if (proto[name] === (mine as unknown)) proto[name] = was as unknown as typeof proto[typeof name]
    if (proto.dispose === end) proto.dispose = dispose
    for (const on of [...all.keys()]) drop(on, true)
  }
}

/** The places inside the base. */
export function overWorld(proto: World): () => void {
  let last = 0
  return over(proto, 'zones', (w) => new PlaceMarks(w.root, w.match.o.defender, w.match.o.attacker, w.d.surfaceAt), (w, marks) => {
    marks.begin(Math.min(0.1, Math.max(0, w.time - last)), calm())
    last = w.time
    const s = w.match.inner
    for (let i = 0; s && i < w.rings.length; i++) {
      const { fill, id } = w.rings[i]
      if (!fill.visible) continue
      const z = zoneState(s, id as (typeof INNER_ZONE_IDS)[number])
      now.x = fill.position.x
      now.z = fill.position.z
      now.progress = z.progress
      now.contested = z.contested
      marks.show(i, now)
    }
    marks.end()
    // (last of all: if something above throws, the siege's own rings are still there)
    for (const r of w.rings) r.fill.visible = false
  })
}

/** The trebuchets' shots, in a siege and in the raid on the walkable city. */
export function overEngines(proto: Looks): () => void {
  return over(proto, 'update', (l) => new ShotMarks(l.group, l.faction, l.ground), (l, marks, args) => {
    const [dt, , shots] = args as unknown as Parameters<Looks['update']>
    marks.update(dt, shots.list, calm())
    l.ring.visible = l.fill.visible = false
  }, (l) => void (l.ring.visible = l.fill.visible = true))
}

let off: (() => void)[] = []
let mounted = false
let asked = false

/** The engines' looks are only fetched with the first fight, and so are these. */
function dressEngines(): void {
  if (asked) return
  asked = true
  import('../siege-ram-catapult/looks.ts').then(({ EngineLooks }) => {
    if (mounted) off.push(overEngines(EngineLooks.prototype as unknown as Looks))
  }).catch((e) => {
    asked = false
    console.warn('siege-strike-marks: the engines keep their own marks.', e)
  })
}

const plugin: FeaturePlugin = {
  id: 'siege-strike-marks',
  label: 'Siege strike marks',

  mount() {
    mounted = true
    off.push(overWorld(SiegeWorld.prototype as unknown as World))
    off.push(joinSieges(() => {
      dressEngines()
      return null
    }))
    return () => {
      mounted = asked = false
      for (const f of off.reverse()) f()
      off = []
    }
  },

  onModeChange(_ctx, mode) {
    // (a raid is met in the walkable city)
    if (mode === 'city') dressEngines()
  },
}

export default plugin

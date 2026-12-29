// What the trebuchets of a siege throw, drawn as what it is: a boulder torn from the field, a pot of burning pitch, a block of
// ice, a sandstone in the wind. Each tumbles, trails its own element and breaks to pieces on the ground. Until now all four were
// one plain ball in a bright colour. Looks only: where it flies, when it lands and whom it strikes are the fight's. README.md.
import { joinSieges } from '../../bases/integration/stage3/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import type { Engine, Shot, ShotField } from '../siege-ram-catapult/rules.ts'
import type { FeaturePlugin } from '../types.ts'
import { HurledShots } from './looks.ts'

/** What is used of the engines' looks that is private there (the test says so if it goes). */
export interface Looks {
  group: import('three').Object3D
  faction: FactionId
  ground(x: number, z: number): number
  engine(e: Engine, puffs: number): void
  mark(s: Shot, puffs: number): void
  update(dt: number, engines: readonly Engine[], shots: ShotField): void
  dispose(): void
}

/** Lays itself over the engines' looks. If anything in here throws, that fight goes on with its old shots. What it returns
 *  takes it all off again; `of` gives what was made for one of them. */
export function overEngines(proto: Looks): { undo: () => void; of: (l: object) => HurledShots | null | undefined } {
  const { engine, mark, update, dispose } = proto
  if ([engine, mark, update, dispose].some((f) => typeof f !== 'function')) throw new Error('siege-hurled-shots: the engines are drawn another way')
  const all = new Map<object, HurledShots | null>()
  const leave = (l: object, keep: boolean): void => {
    all.get(l)?.dispose()
    if (keep) all.set(l, null)
    else all.delete(l)
  }
  // a shot in the air as one that is only told: its mark is drawn, its ball and glow are not
  const told = {} as Shot
  const mine: Pick<Looks, 'engine' | 'mark' | 'update' | 'dispose'> = {
    engine(this: Looks, e, puffs) {
      const { shot } = e
      if (!shot || !all.get(this)) return engine.call(this, e, puffs)
      // (an engine without a shot is drawn the same but for the ball in its sling)
      e.shot = null
      try {
        engine.call(this, e, puffs)
      } finally {
        e.shot = shot
      }
    },
    mark(this: Looks, s, puffs) {
      if (s.state !== 'air' || !all.get(this)) return mark.call(this, s, puffs)
      Object.assign(told, s)
      told.state = 'told'
      mark.call(this, told, puffs)
    },
    update(this: Looks, dt, engines, shots) {
      let h = all.get(this)
      try {
        if (h === undefined) all.set(this, (h = new HurledShots(this.group, this.faction, this.ground)))
        h?.update(dt, engines, shots.list)
      } catch (e) {
        console.warn('siege-hurled-shots is off for this fight.', e)
        leave(this, true)
      }
      update.call(this, dt, engines, shots)
    },
    dispose(this: Looks) {
      leave(this, false)
      dispose.call(this)
    },
  }
  const old = { engine, mark, update, dispose }
  Object.assign(proto, mine)
  return {
    of: (l) => all.get(l),
    undo: () => {
      // (only where nobody has laid themselves over it since)
      for (const k of ['engine', 'mark', 'update', 'dispose'] as const) if (proto[k] === mine[k]) Object.assign(proto, { [k]: old[k] })
      for (const l of [...all.keys()]) leave(l, true)
    },
  }
}

let off: (() => void)[] = []
let mounted = false
let asked = false

/** The engines' looks are only fetched with the first fight, and so is this. */
function dressEngines(): void {
  if (asked) return
  asked = true
  import('../siege-ram-catapult/looks.ts').then(({ EngineLooks }) => {
    if (mounted) off.push(overEngines(EngineLooks.prototype as unknown as Looks).undo)
  }).catch((e) => {
    asked = false
    console.warn('siege-hurled-shots: the engines keep their own shots.', e)
  })
}

const plugin: FeaturePlugin = {
  id: 'siege-hurled-shots',
  label: 'Hurled shots',

  mount() {
    mounted = true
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

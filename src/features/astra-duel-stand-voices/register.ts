// Duel stand voices: when a stand of the Duel's crowd gets up for a big blow, its loudest section roars from where it sits,
// and the losing side's section answers with a groan a moment later, quieter. The game's own positional cheer and groan
// (`AudioBus.event`) through its one mixer and limiter; the stands and the mood are arena-crowd-atmosphere's. No button,
// nothing on the page, nothing drawn, nothing stored. See README.md.
import { ruinAt } from '../../game/ruins.ts'
import { heightAt, surfaceAt } from '../../game/terrain.ts'
import front from '../arena-crowd-atmosphere/register.ts'
import { PEOPLE, layBays, seatPeople, tierFrom } from '../arena-crowd-atmosphere/rules.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { Sections, StandVoices, type Ear, type Feeling, type Sink } from './rules.ts'
import { BusSink, findBus } from './sink.ts'

/** What a court of the crowd has that is heard here. */
export interface Court { readonly mood: Feeling }

/** seconds between two looks at the quality tier (fewer people come on a lower one) */
const LOOK = 2
/** the match's phases in which the crowd is heard: the fight, and its last knockout */
const HEARD: ReadonlySet<string> = new Set(['play', 'ending'])

let live = false
let ctxNow: FeatureContext | null = null
let court: Court | null = null
let voices: StandVoices | null = null
let bus: BusSink | null = null
let wait = 0
/** for checks: another sink, another crowd (null: the game's own) */
let sinkFor: Sink | null = null
let courtFor: (() => Court | null) | null = null

/** The ear as the game has it (`AudioBus.setListener`): the player's head, the camera's yaw. Filled only when a voice goes. */
function hear(out: Ear): void {
  const ctx = ctxNow
  if (!ctx) return
  const p = ctx.player()
  const c = ctx.camera.position
  if (p) {
    out.x = p.x
    out.y = heightAt(p.x, p.z) + p.y + 1.6
    out.z = p.z
  } else {
    out.x = c.x
    out.y = c.y
    out.z = c.z
  }
  try {
    out.yaw = ctx.hook<number>('camYaw')
  } catch {
    // (no hook: the way the camera looks)
    const e = ctx.camera.matrixWorld.elements
    out.yaw = Math.atan2(-e[8], -e[10])
  }
}

/** The stands of the court that stands now, and everybody in them: laid out exactly as arena-crowd-atmosphere lays them. */
function sectionsNow(): Sections {
  const bays = layBays(surfaceAt, (x, z, r) => ruinAt(x, z, r) !== null)
  return new Sections(bays, seatPeople(bays, PEOPLE.high))
}

function tierLook(ctx: FeatureContext): void {
  if (!voices) return
  try {
    voices.people = PEOPLE[tierFrom(ctx.hook<{ tier: string }>('perfInfo').tier)]
  } catch {
    voices.people = PEOPLE.medium
  }
}

function end(): void {
  court = null
  voices = null
}

const plugin: FeaturePlugin & {
  readonly now: { readonly voices: StandVoices; readonly court: Court; readonly sink: Sink | null } | null
  use(o: { sink?: Sink | null; court?: (() => Court | null) | null }): void
} = {
  id: 'astra-duel-stand-voices',
  label: 'Duel stand voices',

  mount(ctx) {
    live = true
    ctxNow = ctx
    const b = findBus(ctx)
    bus = b ? new BusSink(b) : null
    return () => {
      live = false
      ctxNow = null
      bus = null
      end()
    }
  },

  update(ctx, dt) {
    if (!live || ctx.mode !== 'duel') {
      if (court) end()
      return
    }
    ctxNow = ctx
    const now = courtFor ? courtFor() : front.now
    if (!now) {
      // (no crowd on this court, or it was switched off: nobody to hear)
      if (court) end()
      return
    }
    if (now !== court || !voices) {
      // (a court built anew: the match's map may be another, so its stands are laid out again; a few ms, once a match)
      voices = new StandVoices(sectionsNow())
      court = now
      wait = 0
    }
    if (ctx.paused) return
    if ((wait -= dt) <= 0) {
      wait = LOOK
      tierLook(ctx)
    }
    const sink = sinkFor ?? bus
    // (before the fight, between matches and in a rematch's intro: what is felt is only watched, so nothing is owed later)
    if (!sink || !HEARD.has(ctx.phase)) return voices.idle(dt)
    voices.update(now.mood, dt, sink, hear)
  },

  onModeChange: end,

  get now() {
    return voices && court ? { voices, court, sink: sinkFor ?? bus } : null
  },

  /** For checks only: a sink that takes the voices, a crowd to hear. Null: the game's own again. */
  use(o) {
    if (o.sink !== undefined) sinkFor = o.sink
    if (o.court !== undefined) courtFor = o.court
  },
}

export default plugin

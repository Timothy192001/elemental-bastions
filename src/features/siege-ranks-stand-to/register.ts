// Ranks standing to: in a base siege (Attack and Defend at the War Gate) soldiers who have an enemy in sight, but nobody coming,
// stand up straight with their weapon in hand and keep an eye on them, instead of all holding one boxer's crouch for as long as
// it lasts. Nothing on the page and nothing to press; the siege's rules are only read. README.md.
import { toElement, type FactionId } from '../../bases/core/index.ts'
import { Stage3, type Figure, type SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { Crowd } from '../../game/crowd.ts'
import type { ElementId } from '../../game/elements.ts'
import { bakedOf, gaitsOf, type Baked } from '../ai-soldier-realism-armies/refit.ts'
import { modelFor } from '../siege-ranks-at-ease/body.ts'
import { Bearing } from '../siege-ranks-at-ease/rules.ts'
import type { FeaturePlugin } from '../types.ts'
import { takeFigures, type Body, type Clips } from './bake.ts'
import { Field, WATCH, Watch, type Seen } from './rules.ts'

/** What is read of a siege (private there; the test says so if it changes). */
interface Siege {
  h: { crowd: Crowd }
  match: Pick<SiegeMatch, 'phase' | 'result' | 'hero' | 'bands'> & { o: { player?: string } & Record<'attacker' | 'defender', FactionId> }
  figure(f: Figure, dt: number): void
}
type Host = Siege & Pick<Stage3, 'init' | 'draw' | 'dispose'>

/** Puts `make`'s answer in the place of `of[name]`; the function it returns puts the old one back. */
function take<T extends object, K extends keyof T>(of: T, name: K, make: (was: T[K]) => T[K]): () => void {
  const was = of[name]
  const mine = (of[name] = make(was))
  return () => {
    if (of[name] === mine) of[name] = was
  }
}

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
/** How often (ms) it is looked whether the soldiers have their stride, and how many times: a minute. */
const STRIDE = { every: 250, looks: 240 } as const

/** Lets the page draw whenever it has been kept waiting for more than a moment (ms). */
function breather(moment = 6): () => Promise<void> {
  let from = performance.now()
  return async () => {
    if (performance.now() - from < moment) return
    await wait(0)
    from = performance.now()
  }
}

/** The blow's own clock runs this long (stage3.ts, march.ts). */
const SWING = 0.6

/** `siege-bf-player-in-line` has the soldiers beside a hero who stands still keep their guard, wherever the next enemy is: it says
 *  of them that they were struck just this long ago (s). They stand to as well, until somebody comes. */
const BRACED = 2

/** One soldier as they are followed here. */
interface Man { watch: Watch; look: number; threat: boolean; alert: boolean }

/** Has the soldiers stand to until `undo`. `who` makes the body whose figures are taken down. */
export function standTo(who: (el: ElementId) => Promise<Body | null> = modelFor): { undo: () => void; learned: (crowd: Crowd, el: ElementId) => Promise<Clips | null>; watch: (f: Figure) => Watch | undefined } {
  const siege = Stage3.prototype as unknown as Host
  const known = new WeakMap<Baked, Clips>()
  const under = new WeakMap<Crowd, Map<ElementId, Promise<Clips | null>>>()
  const field = new Field()
  const seen: Seen = { free: true, pace: 0, hitT: 9, alert: false, threat: false }
  let men = new WeakMap<Figure, Man>()
  /** who is being drawn just now */
  let man: Man | null = null
  let live = true

  const learn = async (crowd: Crowd, el: ElementId): Promise<Clips | null> => {
    // (this waits for the figures of `siege-ranks-at-ease`, and their stride comes before both: each makes the texture anew)
    if (!(await crowd.prepare(el))) return null
    const b = bakedOf(crowd, el)
    if (!b) return null
    for (let i = 0; live && !gaitsOf(b); i++) {
      if (i >= STRIDE.looks) return null
      await wait(STRIDE.every)
    }
    const s = live ? await who(el) : null
    const clips = s && live ? await takeFigures(b, s, breather()) : null
    if (clips) known.set(b, clips)
    return clips
  }
  const learned = (crowd: Crowd, el: ElementId): Promise<Clips | null> => {
    let of = under.get(crowd)
    if (!of) under.set(crowd, (of = new Map()))
    let p = of.get(el)
    if (!p) {
      p = learn(crowd, el).catch((e) => {
        console.warn(`Ranks standing to: ${el} keeps its guard`, e)
        return null
      })
      of.set(el, p)
    }
    return p
  }

  const undo = [
    take(siege, 'init', (own) => function (this: Host) {
      own.call(this)
      const { attacker, defender } = this.match.o
      men = new WeakMap()
      field.clear()
      void learned(this.h.crowd, toElement(attacker))
      void learned(this.h.crowd, toElement(defender))
    }),
    take(siege, 'draw', (own) => function (this: Host, dt, camera, playing, shadow) {
      field.turn()
      const { hero, o } = this.match
      if (hero?.up && o.player) field.put(o.player === 'attacker' ? 0 : 1, { x: hero.x, z: hero.z })
      own.call(this, dt, camera, playing, shadow)
    }),
    // `siege-ranks-at-ease` says for each soldier whether an enemy is in sight, and whether it has them at ease already.
    take(Bearing.prototype, 'step', (own) => function (this: Bearing, dt, s, news) {
      own.call(this, dt, s, news)
      if (man) man.alert = s.near && news === 'none' && this.figure === null
    }),
    // While one soldier is drawn, the crowd's `punch` is the figure they stand in: whoever draws them blends in and out of it
    // as of a blow. The siege's own clock is given back as it was.
    take(siege, 'figure', (own) => function (this: Host, f, dt) {
      const side = f.side === 'attacker' ? 0 : 1
      if (f.alive) field.put(side, f)
      const m = this.match
      const b = f.key > 0 ? bakedOf(this.h.crowd, toElement(m.o[f.side])) : null
      const clips = b && known.get(b)
      if (!clips) return own.call(this, f, dt)
      let it = men.get(f)
      if (!it) {
        const n = (f.key * 0.6180339) % 1
        men.set(f, (it = { watch: new Watch(n, f.role), look: n * WATCH.look, threat: field.threat(side, f, false), alert: false }))
      } else if ((it.look -= dt) <= 0) {
        it.look = WATCH.look
        it.threat = field.threat(side, f, it.threat)
      }
      const s = f.soldier
      const { swing } = f
      seen.free = f.alive && swing < 0 && f.hitT >= 0.3 && !m.result && m.phase !== 'breach_transition'
        && !(s && (s.downT >= 0 || s.sinceStagger < s.staggerLen)) && !m.bands.get(f.squad)?.march.up
      seen.pace = f.pace
      const braced = f.hitT === BRACED
      seen.hitT = braced ? 9 : f.hitT
      seen.alert = it.alert || braced
      seen.threat = it.threat
      const { watch } = it
      watch.step(dt, seen)
      man = it
      const { figure } = watch
      if (figure) {
        const { spans, dur } = b
        const { punch } = spans
        const long = dur.punch
        spans.punch = clips[figure].span
        dur.punch = clips[figure].dur
        f.swing = watch.share * SWING
        own.call(this, f, dt)
        spans.punch = punch
        dur.punch = long
        f.swing = swing
      } else own.call(this, f, dt)
      man = null
    }),
    take(siege, 'dispose', (own) => function (this: Host) {
      men = new WeakMap()
      field.clear()
      own.call(this)
    }),
  ]
  return {
    learned,
    watch: (f) => men.get(f)?.watch,
    undo: () => {
      live = false
      for (const f of undo.reverse()) f()
    },
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-ranks-stand-to',
  label: 'Ranks standing to',
  mount: () => standTo().undo,
}

export default plugin

// Ranks at ease: in a base siege (Attack and Defend at the War Gate) soldiers with nobody to fight stand easy instead of
// crouching behind their fists, a wall that falls is cheered, and at the end the winners cheer and the beaten hang their
// heads. Nothing on the page and nothing to press; the siege's rules are only read. README.md.
import { toElement, type FactionId } from '../../bases/core/index.ts'
import { Stage3, type Figure, type SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { Crowd } from '../../game/crowd.ts'
import type { ElementId } from '../../game/elements.ts'
import { bakedOf, gaitsOf, type Baked } from '../ai-soldier-realism-armies/refit.ts'
import type { FeaturePlugin } from '../types.ts'
import { takeFigures, type Clips, type Sitter } from './bake.ts'
import { sitterFor } from './body.ts'
import { Bearing, EASE, Field, type News, type Seen } from './rules.ts'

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
/** Whoever else asks for a soldier while his figures are on the way waits for them at most this long (ms). */
const PATIENCE = 6000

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

/** One soldier as he is followed here. */
interface Man { bearing: Bearing; look: number; near: boolean }

/** Has the soldiers stand so until `undo`. `who` makes the body whose figures are taken down. */
export function stand(who: (el: ElementId) => Promise<Sitter | null> = sitterFor): { undo: () => void; learned: (crowd: Crowd, el: ElementId) => Promise<Clips | null>; bearing: (f: Figure) => Bearing | undefined } {
  const siege = Stage3.prototype as unknown as Host
  const known = new WeakMap<Baked, Clips>()
  const under = new WeakMap<Crowd, Map<ElementId, Promise<Clips | null>>>()
  const field = new Field()
  const seen: Seen = { free: true, pace: 0, hitT: 9, near: false }
  let men = new WeakMap<Figure, Man>()
  let live = true
  const prepare = Crowd.prototype.prepare

  const learn = async (crowd: Crowd, el: ElementId, ready: Crowd['prepare']): Promise<Clips | null> => {
    if (!(await ready.call(crowd, el))) return null
    const b = bakedOf(crowd, el)
    if (!b) return null
    // (their stride comes first: it puts the texture together anew, and on a slow phone it may be on its way still)
    for (let i = 0; live && !gaitsOf(b); i++) {
      if (i >= STRIDE.looks) return null
      await wait(STRIDE.every)
    }
    const s = live ? await who(el) : null
    const clips = s && live ? await takeFigures(b, s, breather()) : null
    if (clips) known.set(b, clips)
    return clips
  }
  const learned = (crowd: Crowd, el: ElementId, ready = crowd.prepare): Promise<Clips | null> => {
    let of = under.get(crowd)
    if (!of) under.set(crowd, (of = new Map()))
    let p = of.get(el)
    if (!p) {
      p = learn(crowd, el, ready).catch((e) => {
        console.warn(`Ranks at ease: ${el} keeps its guard`, e)
        return null
      })
      of.set(el, p)
    }
    return p
  }

  /** What `side` has to cheer or to mourn. */
  const newsOf = (m: Siege['match'], side: Figure['side']): News => {
    if (m.result) return m.result.winner === side ? 'joy' : 'loss'
    return m.phase === 'breach_transition' && side === 'attacker' ? 'joy' : 'none'
  }

  const undo = [
    // Whoever writes into the same texture (such as an element's blows) asks for the soldier first: they come after us.
    take(Crowd.prototype, 'prepare', (own) => function (this: Crowd, el) {
      const p = own.call(this, el)
      const mine = under.get(this)?.get(el)
      return mine ? p.then((ok) => Promise.race([mine, wait(PATIENCE)]).then(() => ok)) : p
    }),
    take(siege, 'init', (own) => function (this: Host) {
      // (only the two armies that meet learn it, once: behind the loading screen and in the walk-up)
      const { attacker, defender } = this.match.o
      const { crowd } = this.h
      men = new WeakMap()
      field.clear()
      void learned(crowd, toElement(attacker), prepare)
      void learned(crowd, toElement(defender), prepare)
      own.call(this)
    }),
    take(siege, 'draw', (own) => function (this: Host, dt, camera, playing, shadow) {
      field.turn()
      const { hero, o } = this.match
      if (hero?.up && o.player) field.put(o.player === 'attacker' ? 0 : 1, hero)
      own.call(this, dt, camera, playing, shadow)
    }),
    // While one soldier is drawn, the crowd's `punch` is the figure they stand in: whoever draws them blends in and out of it
    // as of a blow. The siege's own clock is given back as it was.
    take(siege, 'figure', (own) => function (this: Host, f, dt) {
      const side = f.side === 'attacker' ? 0 : 1
      if (f.alive) field.put(side, f)
      const b = f.key > 0 ? bakedOf(this.h.crowd, toElement(this.match.o[f.side])) : null
      const clips = b && known.get(b)
      if (!clips) return own.call(this, f, dt)
      let man = men.get(f)
      if (!man) {
        const n = (f.key * 0.6180339) % 1
        men.set(f, (man = { bearing: new Bearing(n), look: n * EASE.look, near: field.near(side, f, EASE.alarm) }))
      } else if ((man.look -= dt) <= 0) {
        man.look = EASE.look
        man.near = field.near(side, f, man.near ? EASE.clear : EASE.alarm)
      }
      const s = f.soldier
      const { bearing } = man
      const { swing, pace, hitT } = f
      // The siege's clock stands still once it is decided: whoever was walking walked on the spot, a blow hung in the air.
      const over = !!this.match.result
      if (over && f.alive) {
        f.swing = -1
        f.pace = 0
        f.hitT = 9
      }
      seen.free = f.alive && f.swing < 0 && f.hitT >= 0.3 && !(s && (s.downT >= 0 || (!over && s.sinceStagger < s.staggerLen))) && (over || !this.match.bands.get(f.squad)?.march.up)
      seen.pace = f.pace
      seen.hitT = f.hitT
      seen.near = man.near
      bearing.step(dt, seen, newsOf(this.match, f.side))
      const { figure } = bearing
      if (figure) {
        const { spans, dur } = b
        const { punch } = spans
        const long = dur.punch
        spans.punch = clips[figure].span
        dur.punch = clips[figure].dur
        f.swing = bearing.share * SWING
        own.call(this, f, dt)
        spans.punch = punch
        dur.punch = long
      } else {
        if (bearing.drop) f.swing = -1
        own.call(this, f, dt)
      }
      f.swing = swing
      f.pace = pace
      f.hitT = hitT
    }),
    take(siege, 'dispose', (own) => function (this: Host) {
      men = new WeakMap()
      field.clear()
      own.call(this)
    }),
  ]
  return {
    learned,
    bearing: (f) => men.get(f)?.bearing,
    undo: () => {
      live = false
      for (const f of undo.reverse()) f()
    },
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-ranks-at-ease',
  label: 'Ranks at ease',
  mount: () => stand().undo,
}

export default plugin

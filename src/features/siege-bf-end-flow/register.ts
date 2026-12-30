// Siege end-flow: the player's own attack on a base at the War Gate is fought to its end as one battle. The front pushes up to
// the walls, the gate or a wall is breached, the army and the hero storm in together, fight through the streets to the keep,
// and it ends when the keep falls, the army is broken or the time is up. Each of those beats gets one line over the field
// (in the place where the siege's lines have always stood), the end card tells the battle in one sentence and six numbers,
// and nothing at the end counts batches any more. Where the battle could stand still, it is got going again. No button, no
// light, nothing in the HUD. Defend, the city's raids and every other mode are left as they are. See README.md.
import { Stage3, joinSieges, type SiegeMatch, type Stage3Host } from '../../bases/integration/stage3/index.ts'
import { FACE } from '../../bases/integration/stage3/ground.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { ATTACK, Line, addStyles } from './banner.ts'
import { EndSweep, fixFacts } from './page.ts'
import { END, clean, counts, rowsOf, storyLine, titleOf, verdictOf, type Story } from './rules.ts'
import { siblings, type Found, type PageLike, type StoryLike, type WordsLike } from './siblings.ts'
import { EndWatch } from './watch.ts'

/** What is read of a siege's stage that it keeps to itself (the test says so if it changes). */
interface Inside { h: Stage3Host; kills: number }
type Undo = () => void

/** The attack on the screen now. */
interface Live {
  stage: Stage3
  watch: EndWatch
  h: Stage3Host
  /** the announcer as it was, and ours over it */
  said: Stage3Host['announce']
  saying: Stage3Host['announce']
  /** s the walk-up has had the camera; s the hero has been left outside the walls */
  introT: number
  outT: number
}

const watches = new WeakMap<SiegeMatch, EndWatch>()
let live: Live | null = null
/** The last attack's story: its end card comes up after it, and a rematch makes a new one. */
let last: Story | null = null
let line: Line | null = null
let sweep: EndSweep | null = null
let phase = ''
let marked = false
let wordT = 0
let foeUndo: Undo | null = null

/** The watch of the attack being fought, or null. Read it, never keep it. */
export const watchOf = (m: SiegeMatch | null | undefined): EndWatch | null => m ? watches.get(m) ?? null : null
/** How the last attack went, once it is over. */
export const lastStory = (): Story | null => live?.watch.settle() ?? last

/** Puts `make`'s answer in the place of `of[name]`; the function it returns puts the old one back, unless somebody has laid
 *  theirs over ours since (then it stays, and only passes on). */
function lay<T extends object>(of: T, name: string, make: (own: (...a: never[]) => unknown) => (...a: never[]) => unknown): Undo | null {
  const at = of as unknown as Record<string, unknown>
  const own = at[name]
  if (typeof own !== 'function') return null
  const original = own as (...a: never[]) => unknown
  let current = make(original)
  function mine(this: unknown) {
    return current.apply(this, arguments as unknown as never[])
  }
  at[name] = mine
  return () => {
    current = original
    if (at[name] === mine) at[name] = own
  }
}

/** The same for a getter. */
function layGet<T extends object>(of: T, name: string, make: (own: () => unknown) => () => unknown): Undo | null {
  const was = Object.getOwnPropertyDescriptor(of, name)
  if (!was?.get) return null
  const own = was.get
  let current = make(own)
  function get(this: unknown) {
    return current.call(this)
  }
  Object.defineProperty(of, name, { ...was, get })
  return () => {
    current = own
    if (Object.getOwnPropertyDescriptor(of, name)?.get === get) Object.defineProperty(of, name, was)
  }
}

function leave(s?: Stage3): void {
  const l = live
  if (!l || (s && l.stage !== s)) return
  last = l.watch.settle() ?? last
  l.watch.active = false
  l.watch.say = null
  if (l.h.announce === l.saying) l.h.announce = l.said
  live = null
}

/** The stage's own: its start, its end, its end card. */
function layStage(undo: Undo[]): void {
  const proto = Stage3.prototype as unknown as Record<string, unknown>
  const keep = (u: Undo | null): void => void (u && undo.push(u))
  keep(lay(proto, 'init', (own) => function (this: Stage3) {
    const h = (this as unknown as Inside).h
    const attack = this.side === 'attacker' && !!h && typeof h.announce === 'function'
    let said: Stage3Host['announce'] | null = null
    let saying: Stage3Host['announce'] | null = null
    if (attack) {
      leave()
      last = null
      // (every line of an attack goes through the stage's announcer: none of them counts batches)
      const was = h.announce
      said = was
      saying = (text: string) => was.call(h, counts(text) ? clean(text, live?.watch.story?.reach ?? 0) || text.replace(/\bwaves?\b/gi, 'push') : text)
      h.announce = saying
    }
    try {
      own.call(this)
      const watch = watches.get(this.match)
      if (!attack || !watch || !said || !saying) return
      watch.say = (text) => h.announce(text)
      live = { stage: this, watch, h, said, saying, introT: 0, outT: 0 }
    } finally {
      if (said && h.announce === saying && live?.stage !== this) h.announce = said
    }
  }))
  keep(lay(proto, 'dispose', (own) => function (this: Stage3) {
    leave(this)
    own.call(this)
  }))
  keep(layGet(proto, 'page', (own) => function (this: Stage3) {
    const page = own.call(this) as Stage3['page']
    const r = this.match.result
    if (this.side !== 'attacker' || !r) return page
    const s = watches.get(this.match)?.settle()
    if (!s) return page
    const { kicker, title } = titleOf(s)
    const lost = Math.max(0, r.deployed.attacker - r.survivors.attacker)
    const kills = (this as unknown as Inside).kills ?? 0
    return { kicker, title, body: storyLine(s), rows: rowsOf(s, { stage1Time: r.stage1Time, stage2Time: r.stage2Time, captured: r.captured, destroyed: r.destroyed, lost, deployed: r.deployed.attacker }, kills) }
  }))
}

/** Lines of other features that count an attack out in batches. */
function laySiblings(found: Found | undefined, undo: Undo[]): void {
  const kin = siblings(found)
  const keep = (u: Undo | null): void => void (u && undo.push(u))
  if (kin.story) keep(lay(kin.story.prototype, 'look', (own) => function (this: StoryLike, m: SiegeMatch, dt: number) {
    const cue = own.call(this, m as never, dt as never)
    // (its count goes on for the end card's sake; what it would say, this feature says in its own words)
    return this.side === 'attack' && watches.has(m) ? null : cue
  }))
  const pages = new WeakSet<object>()
  if (kin.page) keep(lay(kin.page.prototype, 'update', (own) => function (this: PageLike) {
    if (!pages.has(this)) {
      pages.add(this)
      // A defense can follow an attack while its story is still available.
      const s = live?.watch.settle()
      if (s) fixFacts(this, s)
    }
    return own.call(this)
  }))
  if (kin.words) {
    keep(lay(kin.words.prototype, 'wave', (own) => function (this: WordsLike, n: number, side: string) {
      if (side === 'attack' && live) return
      return own.call(this, n as never, side as never)
    }))
    keep(lay(kin.words.prototype, 'over', (own) => function (this: WordsLike, v: string, side: string, wave: number) {
      const s = side === 'attack' ? lastStory() : null
      if (!s || typeof this.show !== 'function') return own.call(this, v as never, side as never, wave as never)
      this.show(v, verdictOf(s), v === 'victory' ? 'Victory' : 'Defeat', true)
    }))
  }
}

/** The bar of the enemy at the top: whoever named it last (features are mounted by name) still goes by a name, not a count.
 *  Laid over the getter at the first frame of a siege, when every feature has laid its own. */
function plainFoe(): void {
  if (foeUndo) return
  foeUndo = layGet(Stage3.prototype, 'foe', (own) => function (this: Stage3) {
    const foe = own.call(this) as Stage3['foe']
    if (foe && this.side === 'attacker' && counts(foe.name)) foe.name = clean(foe.name) || foe.name
    return foe
  }) ?? (() => {})
}

/** The walk-up never ends, the hero is left outside: the stage is got going again. */
function guard(l: Live, ctx: FeatureContext, dt: number): void {
  if (ctx.paused) return
  const cut = l.stage.cutscene
  if (cut) {
    if ((l.introT += dt) > END.intro) {
      l.introT = 0
      // (a walk-up whose own clock stands never becomes skippable: then the siege is begun as a rematch begins it)
      if (typeof cut.skip === 'function') cut.skip()
      if (l.stage.cutscene) l.stage.go()
      l.watch.stepIn('intro')
    }
    return
  }
  const m = l.stage.match
  const h = m.hero
  if (ctx.phase !== 'play' || m.stage !== 'inner' || !h || !h.up || h.z >= FACE - END.outside) {
    l.outT = 0
    return
  }
  if ((l.outT += dt) < END.lost) return
  l.outT = 0
  const at = l.stage.spawn
  l.h.placeHero(at.x, at.z, at.yaw)
  l.watch.stepIn('rejoin')
}

function mark(on: boolean): void {
  if (on === marked || typeof document === 'undefined') return
  marked = on
  document.body.classList.toggle(ATTACK, on)
}

function quiet(): void {
  mark(false)
  line?.clear()
  sweep?.stop()
  phase = ''
}

/** `found`: the other features' modules by path (a test hands in its own). */
export function settle(found?: Found): Undo {
  const undo: Undo[] = []
  undo.push(joinSieges((m) => {
    if (m.o.player !== 'attacker') return null
    const w = new EndWatch(m)
    watches.set(m, w)
    return w
  }))
  layStage(undo)
  laySiblings(found, undo)
  return () => {
    leave()
    last = null
    foeUndo?.()
    foeUndo = null
    for (let i = undo.length - 1; i >= 0; i--) undo[i]()
    undo.length = 0
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-bf-end-flow',
  label: 'Siege end-flow: breach, storm the keep, victory or defeat',
  modes: ['siege'],

  mount() {
    const unstyle = addStyles()
    line = new Line(() => getSettings().reduceMotion)
    sweep = new EndSweep()
    const off = settle()
    return () => {
      off()
      quiet()
      unstyle()
      line = sweep = null
    }
  },

  update(ctx, dt) {
    const l = live
    if (ctx.mode !== 'siege' || !l) return quiet()
    plainFoe()
    mark(true)
    line?.step(dt)
    if (ctx.phase !== phase) {
      phase = ctx.phase
      if (phase === 'ended') {
        line?.clear()
        sweep?.start(l.watch.settle()?.reach ?? 0)
      } else sweep?.stop()
    }
    if (phase === 'ended') return
    guard(l, ctx, dt)
    // the announcer's line: a feature that writes it some other way is worded here too (twice a second, not by the frame)
    if ((wordT -= dt) <= 0) {
      wordT = 0.5
      const call = document.getElementById('ebf-call')
      const text = call?.firstElementChild?.textContent
      if (call?.firstElementChild && text && counts(text)) call.firstElementChild.textContent = clean(text, l.watch.story?.reach ?? 0)
    }
    if (!line || line.busy || !l.watch.waiting) return
    const cue = l.watch.take()!
    // (the War Gate tactic's big last word stands there already, in our words)
    if ((cue.kind === 'win' || cue.kind === 'lose') && document.querySelector('.ebtk-word')) return
    line.show(cue)
  },

  onModeChange(_ctx, mode) {
    if (mode !== 'siege') quiet()
  },
}

export default plugin

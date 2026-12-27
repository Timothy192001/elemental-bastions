// First steps in the base (OV-80): who sees the list, what ticks it off, when it stands aside and when it is gone for good.
// The real plugin on the player's real save, on a stand-in for the page that also counts what is written to it. How it
// looks in the built game, at both phone sizes: src/features/ov80-base-onboarding-prompts/lab/check.cjs.
import { readFileSync, readdirSync } from 'node:fs'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BANNED } from '../docs/elemental-bases/ip-audit/safe.mjs'
import { newRoster } from '../src/bases/army/roster/index.ts'
import { newTrainingGround, queueSoldier } from '../src/bases/training/index.ts'
import { settlementStore } from '../src/bases/integration/city-details/construction.ts'
import { loadProfile, saveProfile, type Profile } from '../src/bases/integration/stage2/profile.ts'
import plugin from '../src/features/ov80-base-onboarding-prompts/register.ts'
import { FIRST, STEPS, begin, doneIn, mark, nextStep, readProgress, type Base } from '../src/features/ov80-base-onboarding-prompts/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'

// ---- a small page -------------------------------------------------------------------------------------------------------

/** Everything written to the page since it was last set to nothing. */
let writes = 0
type Heard = (e: { stopPropagation(): void }) => void

class Listens {
  readonly heard = new Map<string, Set<Heard>>()
  addEventListener(type: string, fn: Heard): void {
    this.heard.set(type, (this.heard.get(type) ?? new Set()).add(fn))
  }
  removeEventListener(type: string, fn: Heard): void {
    this.heard.get(type)?.delete(fn)
  }
  get listeners(): number {
    return [...this.heard.values()].reduce((n, s) => n + s.size, 0)
  }
}

class El extends Listens {
  readonly tag: string
  readonly attrs: Record<string, string> = {}
  readonly kids: (El | string)[] = []
  parent: El | null = null
  className = ''
  id = ''
  type = ''
  focused = 0
  private off = false
  constructor(tag: string, className = '') {
    super()
    this.tag = tag
    this.className = className
  }
  get hidden(): boolean { return this.off }
  set hidden(v: boolean) { writes++; this.off = v }
  get textContent(): string { return this.kids.map((k) => (typeof k === 'string' ? k : k.textContent)).join('') }
  set textContent(v: string) { this.replaceChildren(v) }
  setAttribute(k: string, v: string): void { writes++; this.attrs[k] = v }
  append(...more: (El | string)[]): void {
    writes++
    for (const k of more) {
      if (typeof k !== 'string') k.parent = this
      this.kids.push(k)
    }
  }
  replaceChildren(...more: (El | string)[]): void { this.kids.length = 0; this.append(...more) }
  remove(): void {
    if (!this.parent) return
    writes++
    this.parent.kids.splice(this.parent.kids.indexOf(this), 1)
    this.parent = null
  }
  get isConnected(): boolean { return this === body || !!this.parent?.isConnected }
  focus(): void { this.focused++ }
  checkVisibility(): boolean { return !this.off }
  /** One simple selector: a tag, or classes, and `:not([hidden])`. */
  is(sel: string): boolean {
    const [name] = sel.split(':')
    if (sel.includes(':not([hidden]') && this.off) return false
    return name.startsWith('.') ? name.slice(1).split('.').every((c) => this.className.split(' ').includes(c)) : this.tag === name
  }
  matches(list: string): boolean { return list.split(',').some((s) => this.is(s)) }
  all(): El[] { return this.kids.flatMap((k) => (typeof k === 'string' ? [] : [k, ...k.all()])) }
  querySelector(list: string): El | null { return this.all().find((e) => e.matches(list)) ?? null }
}

let body: El
let head: El
let page: Listens & Record<string, unknown>
let store: Map<string, string>
/** the building's screen that lies over the base */
let sheet: El | null
let full = false

beforeEach(() => {
  vi.useFakeTimers()
  body = new El('body')
  head = new El('head')
  sheet = null
  full = false
  store = new Map()
  page = Object.assign(new Listens(), {
    body, head,
    createElement: (tag: string) => new El(tag),
    querySelector: (sel: string) => body.querySelector(sel),
    querySelectorAll: () => (sheet && !sheet.hidden ? [sheet] : []),
  }) as typeof page
  Object.assign(body, { classList: { contains: (c: string) => body.className.split(' ').includes(c) } })
  vi.stubGlobal('document', page)
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => { if (full) throw new Error('no storage'); return store.get(k) ?? null },
    setItem: (k: string, v: string) => { if (full) throw new Error('no storage'); store.set(k, v) },
  })
})
afterEach(() => {
  unmount?.()
  unmount = undefined
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

// ---- the game round it ---------------------------------------------------------------------------------------------------

const game = { mode: 'menu' }
const ctx = game as unknown as FeatureContext
let unmount: (() => void) | undefined
let city: El | null = null

const mount = (): void => {
  game.mode = 'menu'
  unmount = plugin.mount!(ctx) as () => void
  plugin.onModeChange!(ctx, 'menu')
}
const run = (seconds: number): void => {
  for (let i = 0; i < seconds * 60; i++) plugin.update!(ctx, 1 / 60)
}
/** Another screen, and the timer that then looks at the save. */
const go = (mode: string): void => {
  city?.remove()
  city = null
  if (mode === 'city') {
    city = new El('div', 'ebct-root')
    city.append(new El('canvas'))
    body.append(city)
  }
  game.mode = mode
  plugin.onModeChange!(ctx, mode)
  plugin.update!(ctx, 1 / 60)
  vi.advanceTimersByTime(1)
}
/** A press anywhere on the page, and what the plugin does about it. */
const press = (): void => {
  for (const fn of page.heard.get('click') ?? []) fn({ stopPropagation() {} })
  vi.advanceTimersByTime(FIRST.after)
}
const banner = (): El | null => {
  const e = body.querySelector('.ebop')
  return e && !e.hidden ? e : null
}
const items = (): string[] => banner()!.all().filter((e) => e.tag === 'li').map((e) => e.className)
const cross = (): El => banner()!.querySelector('button')!
const kept = (): unknown => JSON.parse(store.get(FIRST.key) ?? 'null')

const change = (f: (p: Profile) => Profile): void => void saveProfile(f(loadProfile(Date.now())))
const build = (): void => {
  const s = settlementStore('tide')
  s.buildings[1] = { kind: 'tower', level: 1 }
  s.save()
}
const train = (): void => change((p) => {
  const camp = newTrainingGround('tide')
  return { ...p, camps: { tide: { ...camp, queue: [{ id: 1, soldier: 'tide-guard', paid: { gold: 1, essence: 0 } }] } } } as unknown as Profile
})
const sieged = (won = true): void => change((p) => {
  const r = newRoster()
  const troops = won ? { ...r.troops, [Object.keys(r.troops)[0]]: { 1: 2, 2: 0, 3: 0 } } : r.troops
  return { ...p, rosters: { tide: { ...r, troops, lastSiege: { deployed: r.troops, survivors: r.troops, fallen: r.troops } } } } as unknown as Profile
})

// ---- the rules -----------------------------------------------------------------------------------------------------------

describe('what the save says', () => {
  const none = newRoster().troops
  const some = { ...none, [Object.keys(none)[0]]: { 1: 1, 2: 0, 3: 0 } }
  const fresh: Base = { built: false, levels: { blacksmith: 1 }, camps: {}, rosters: {} }

  it('a new base has nothing done', () => {
    expect(doneIn(fresh)).toEqual([])
    expect(begin(fresh)).toEqual({ over: false, done: [] })
    expect(nextStep(begin(fresh))?.id).toBe('build')
  })

  it('a building, or one that is raised, is built; a soldier in the queue or in the ranks is trained', () => {
    expect(doneIn({ ...fresh, built: true })).toEqual(['build'])
    expect(doneIn({ ...fresh, levels: { blacksmith: 2 } })).toEqual(['build'])
    expect(doneIn({ ...fresh, camps: { gale: { queue: [{}] } } })).toEqual(['train'])
    expect(doneIn({ ...fresh, camps: { gale: { queue: [] } } })).toEqual([])
    expect(doneIn({ ...fresh, rosters: { gale: { troops: some, lastSiege: null } } })).toEqual(['train'])
  })

  it('recruits who joined after a siege are nobody the player trained', () => {
    expect(doneIn({ ...fresh, rosters: { stone: { troops: some, lastSiege: {} } } })).toEqual(['siege'])
  })

  it('whoever fought a siege before there was a list never sees it', () => {
    expect(begin({ ...fresh, rosters: { stone: { troops: none, lastSiege: {} } } }).over).toBe(true)
  })

  it('a step stays done, in the order of the list, and nothing new is the same object', () => {
    const p = mark(begin(fresh), ['siege'])
    expect(mark(p, ['build']).done).toEqual(['build', 'siege'])
    expect(mark(p, [])).toBe(p)
    expect(mark(p, ['siege'])).toBe(p)
    const over = { over: true, done: [] }
    expect(mark(over, ['build'])).toBe(over)
  })

  it('a damaged entry is no entry', () => {
    for (const bad of [null, '', '{', '7', 'null']) expect(readProgress(bad)).toBeNull()
    expect(readProgress('{"over":1,"done":["train","x",3,"build"]}')).toEqual({ over: false, done: ['build', 'train'] })
  })
})

// ---- on the page ---------------------------------------------------------------------------------------------------------

describe('the list in the base', () => {
  it('comes to a new player in the base, and only there', () => {
    mount()
    for (const mode of ['menu', 'duel', 'visit', 'base']) {
      go(mode)
      run(2)
      expect(banner(), mode).toBeNull()
    }
    go('city')
    run(0.4)
    expect(banner()).toBeNull()
    run(0.6)
    expect(items()).toEqual(['next', '', ''])
    expect(banner()!.textContent).toContain(STEPS[0].how)
    expect(banner()!.textContent).not.toContain(STEPS[1].how)
    go('duel')
    expect(body.querySelector('.ebop')).toBeNull()
  })

  it('goes from building to training to a siege, says so, and is gone for good', () => {
    mount()
    go('city')
    run(1)
    build()
    press()
    expect(items()).toEqual(['done', 'next', ''])
    train()
    press()
    expect(items()).toEqual(['done', 'done', 'next'])
    // (the siege is launched: that is enough, however it ends)
    body.className = 'eb-siege'
    go('siege')
    expect(kept()).toEqual({ over: false, done: ['build', 'train', 'siege'] })
    body.className = ''
    go('city')
    run(1)
    expect(banner()!.textContent).toContain('under way')
    run(FIRST.bye + 1)
    expect(body.querySelector('.ebop')).toBeNull()
    expect([kept(), head.kids.length, page.listeners]).toEqual([{ over: true, done: ['build', 'train', 'siege'] }, 0, 0])
    // the next visit, and the next day
    for (const again of [() => {}, () => { unmount!(); mount() }]) {
      again()
      go('city')
      run(3)
      expect(banner()).toBeNull()
      expect(page.listeners).toBe(0)
    }
  })

  it('holding the walls is a siege too: it is fought in the base, in no match of its own', () => {
    mount()
    go('city')
    run(1)
    city!.className = 'ebct-root ebct-defend'
    // (a press just before it, whose look at the save is still to come)
    for (const fn of page.heard.get('click')!) fn({ stopPropagation() {} })
    run(0.5)
    vi.advanceTimersByTime(FIRST.after)
    expect(kept()).toEqual({ over: false, done: ['siege'] })
    city!.className = 'ebct-root'
    run(1)
    expect(items()).toEqual(['next', '', 'done'])
  })

  it('the cross puts it away for good, gives the keys back to the walk and is no press on the base', () => {
    mount()
    go('city')
    run(1)
    const x = cross()
    expect(x.attrs['aria-label']).toMatch(/hide/i)
    let through = 0
    for (const type of ['pointerdown', 'mousedown', 'click']) {
      let stopped = false
      for (const fn of [...x.heard.get(type)!]) fn({ stopPropagation: () => { stopped = true } })
      if (!stopped) through++
    }
    expect(through).toBe(0)
    expect(body.querySelector('.ebop')).toBeNull()
    expect((city!.querySelector('canvas') as El).focused).toBe(1)
    expect(kept()).toEqual({ over: true, done: [] })
    go('city')
    run(3)
    expect(banner()).toBeNull()
  })

  it('stands aside for the guide, the curtain, the Build sheet and a raid', () => {
    mount()
    go('city')
    const guide = new El('div', 'ebgd-root')
    const veil = new El('div', 'ebct-veil')
    city!.append(guide, veil)
    run(3)
    expect(banner()).toBeNull()
    veil.remove()
    run(3)
    expect(banner()).toBeNull()
    guide.hidden = true
    run(1)
    expect(banner()).not.toBeNull()
    for (const what of ['ebct-building', 'ebct-defend', 'ebcu-on']) {
      city!.className = `ebct-root ${what}`
      run(0.5)
      expect(banner(), what).toBeNull()
      city!.className = 'ebct-root'
      run(1)
      expect(banner(), what).not.toBeNull()
    }
  })

  it('lets the report on a fight, a won title and a won quest speak first', () => {
    mount()
    go('city')
    run(1)
    for (const [up, down] of [['ebhr-card', ''], ['ebtl-toast fades on', 'ebtl-toast fades'], ['ebdq-note on', 'ebdq-note']]) {
      const card = new El('div', up)
      body.append(card)
      run(0.5)
      expect(banner(), up).toBeNull()
      card.className = down
      run(1)
      expect(banner(), down).not.toBeNull()
      card.remove()
    }
  })

  it('what was done while it stood aside counts, and its last words wait until they can be seen', () => {
    mount()
    go('city')
    run(1)
    sheet = new El('div')
    build()
    sieged()
    train()
    press()
    run(FIRST.bye * 3)
    expect(banner()!.textContent).toContain('under way')
    sheet = null
    run(FIRST.bye + 0.5)
    expect(banner()).toBeNull()
  })

  it('a player of old is left alone; the menu\'s own siege mode is no siege from the base', () => {
    sieged(false)
    mount()
    go('city')
    run(3)
    expect([banner(), page.listeners, kept()]).toEqual([null, 0, { over: true, done: ['siege'] }])
    unmount!()
    store.clear()
    mount()
    go('siege')
    expect(kept()).toBeNull()
  })

  it('a device that stores nothing still has it, and still lets go of it', () => {
    full = true
    mount()
    go('city')
    run(1)
    for (const fn of [...cross().heard.get('click')!]) fn({ stopPropagation() {} })
    go('city')
    run(3)
    expect(banner()).toBeNull()
  })

  it('unmounted, nothing of it is left', () => {
    mount()
    go('city')
    run(1)
    expect([head.kids.length, page.listeners]).toEqual([1, 1])
    unmount!()
    unmount = undefined
    expect([head.kids.length, page.listeners, vi.getTimerCount(), body.querySelector('.ebop')]).toEqual([0, 0, 0, null])
  })
})

describe('house rules', () => {
  it('one button, inside the list; none on the HUD', () => {
    mount()
    go('city')
    run(1)
    const buttons = body.all().filter((e) => e.tag === 'button')
    expect(buttons).toHaveLength(1)
    // (the city's Menu gathers the buttons that lie right in the city's layer: this one is not among them)
    expect(buttons[0].parent!.className).toBe('ebop')
  })

  it('a frame writes nothing to the page and leaves less than 2,000 bytes behind, the worst one too', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    mount()
    go('city')
    run(1)
    // (a browser's own search leaves nothing on the script's heap when it finds nothing; the stand-in's would be all there is)
    let looks = 0
    expect(banner()).not.toBeNull()
    Object.assign(city!, { matches: () => (looks++, false) })
    Object.assign(page, { querySelector: () => null })
    // (as in a visit that has gone on for a while: until then the engine itself makes most of it)
    run(1500)
    writes = 0
    // One look at the page falls into each stretch of 15 frames: a whole stretch under the limit holds every frame under it.
    const worst = (tick = (): void => plugin.update!(ctx, 1 / 60)): number => {
      gc()
      let most = 0
      for (let i = 0; i < 200; i++) {
        const from = process.memoryUsage().heapUsed
        for (let k = 0; k < 15; k++) tick()
        most = Math.max(most, process.memoryUsage().heapUsed - from)
      }
      return most
    }
    worst()
    const bytes = Math.min(worst(), worst(), worst())
    console.log(`first steps: the worst 15 frames together leave ${bytes} bytes`)
    expect(banner()).not.toBeNull()
    expect(writes).toBe(0)
    expect(looks).toBeGreaterThan(100)
    expect(bytes).toBeLessThan(2000)
    // and the scales work: a frame that does leave something is seen
    const litter: number[][] = []
    expect(worst(() => void (litter[0] = Array.from({ length: 40 }, () => 1)))).toBeGreaterThan(2000)
  })

  it('no frame reads the save, not even the one that arrives in the base', () => {
    mount()
    const read = vi.spyOn(localStorage, 'getItem')
    city = new El('div', 'ebct-root')
    body.append(city)
    game.mode = 'city'
    plugin.onModeChange!(ctx, 'city')
    run(3)
    expect(read).not.toHaveBeenCalled()
    expect(banner()).toBeNull()
    vi.advanceTimersByTime(1)
    run(1)
    expect(banner()).not.toBeNull()
  })

  it('nobody else\'s words, in the folder or here', () => {
    const folder = new URL('../src/features/ov80-base-onboarding-prompts/', import.meta.url)
    const files = readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((f) => /\.\w+$/.test(f))
    expect(files).toContain('register.ts')
    for (const f of files) expect(`${f} ${readFileSync(new URL(f, folder), 'utf8')}`.match(BANNED), f).toBeNull()
    expect(readFileSync(new URL(import.meta.url), 'utf8').match(BANNED)).toBeNull()
  })
})

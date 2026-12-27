// OV-81: the daily bounties at the War Gate. What the day adds up to, the one button in the gate's dialogs and on the
// campaign map, the board over it, and what a tick costs. The real board in the real game: the folder's lab/check.cjs.
import { readFileSync, readdirSync } from 'node:fs'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BountyBoardModal, BountyBoardProps, BountyMetric } from '../src/bases/city-expansion/daily-bounties-quests/index.ts'
import type { FactionId } from '../src/bases/core/index.ts'
import type { FeatureContext } from '../src/features/types.ts'

// ---- a page as small as it can be; it has to be there before the game's modules are ----
class El {
  hidden = false
  textContent = ''
  innerHTML = ''
  type = ''
  parentElement: El | null = null
  readonly kids: El[] = []
  readonly dataset: Record<string, string> = {}
  readonly attributes: Record<string, string> = {}
  readonly classes = new Set<string>()
  /** what `querySelector` finds, by the very words asked for */
  readonly parts: Record<string, El> = {}
  private readonly acts: (() => void)[] = []
  readonly classList = {
    add: (c: string) => void this.classes.add(c),
    remove: (c: string) => void this.classes.delete(c),
    toggle: (c: string, on: boolean) => void (on ? this.classes.add(c) : this.classes.delete(c)),
    contains: (c: string) => this.classes.has(c),
  }
  set className(v: string) { this.classes.clear(); for (const c of v.split(' ')) this.classes.add(c) }
  get text(): string { return this.textContent + this.kids.map((k) => k.text).join('') }
  addEventListener(_t: string, f: () => void): void { this.acts.push(f) }
  click(): void { for (const f of this.acts) f() }
  setAttribute(k: string, v: string): void { this.attributes[k] = v }
  querySelector(q: string): El | null { return this.parts[q] ?? null }
  append(...e: El[]): void { for (const k of e) this.take(k, this.kids.length) }
  after(e: El): void { this.parentElement?.take(e, this.parentElement.kids.indexOf(this) + 1) }
  before(e: El): void { this.parentElement?.take(e, this.parentElement.kids.indexOf(this)) }
  remove(): void {
    const all = this.parentElement?.kids
    if (all) all.splice(all.indexOf(this), 1)
    this.parentElement = null
  }
  private take(e: El, at: number): void {
    e.remove()
    this.kids.splice(at, 0, e)
    e.parentElement = this
  }
}

const lists: Record<string, El[]> = { 'ebga-gate': [], 'ebwg-root': [], 'ebsc-root': [] }
const boards: El[] = []
const listeners: string[] = []
const kept = new Map<string, string>()
let covered = false
const head = new El()
vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) })
vi.stubGlobal('window', { addEventListener: (t: string) => void listeners.push(`+${t}`), removeEventListener: (t: string) => void listeners.push(`-${t}`), localStorage })

const { bountiesFor, boardViews, claimBounty, dayKey, readBounties, reportBounties, BOUNTIES_KEY } = await import('../src/bases/city-expansion/daily-bounties-quests/index.ts')
const { GateBounties } = await import('../src/features/ov81-daily-siege-bounty-board/live.ts')
const { default: plugin, createGateBounties } = await import('../src/features/ov81-daily-siege-bounty-board/register.ts')
const { doorWords, payWords, tallyOf } = await import('../src/features/ov81-daily-siege-bounty-board/rules.ts')
vi.stubGlobal('document', {
  head, createElement: () => new El(), getElementsByClassName: (c: string) => lists[c],
  querySelector: () => (covered ? new El() : null), querySelectorAll: () => boards,
})

const FOLDER = 'src/features/ov81-daily-siege-bounty-board'
const NOON = new Date(2026, 11, 27, 12)
const all: FactionId[] = ['stone', 'tide', 'flame', 'gale']
/** Everything that a bounty of today asks for. */
const finish = (at: number): void => {
  const { metric, goal } = bountiesFor(dayKey(new Date()))[at]
  reportBounties([{ metric: metric as BountyMetric, n: goal, factions: all }])
}
const purse = { room: () => 1e6, pay: () => true }

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOON)
  kept.clear()
  boards.length = 0
  covered = false
  for (const l of Object.values(lists)) l.length = 0
})
afterEach(() => { vi.useRealTimers() })
afterAll(() => { vi.unstubAllGlobals() })

const popup = (): El => {
  const [host, card, way] = [new El(), new El(), new El()]
  card.append(way)
  host.append(card)
  host.parts['.ebga-all'] = way
  return host
}
const fullGate = (): El => {
  const [host, title] = [new El(), new El()]
  title.append(new El())
  host.append(title)
  host.parts['.ebwg-attack .ebwg-top'] = title
  return host
}
const campaignMap = (): El => {
  const [host, bar, looks] = [new El(), new El(), new El()]
  bar.append(looks)
  host.append(bar)
  host.parts['.ebsc-head [data-do="view"]'] = looks
  return host
}

function rig() {
  const log: string[] = []
  let shown = 0
  const made = (props: BountyBoardProps): BountyBoardModal => {
    const el = new El()
    el.parts['.ebdb-head'] = new El()
    el.append(el.parts['.ebdb-head'])
    let isOpen = false
    return {
      open() { isOpen = true; shown++; boards.push(el); log.push('open') },
      close() {
        if (!isOpen) return
        isOpen = false
        props.onClose?.()
      },
      get isOpen() { return isOpen },
      destroy() { shown--; boards.splice(boards.indexOf(el), 1); log.push('gone') },
    }
  }
  const keys = {
    collect: <T,>(open: () => T) => ({ result: open(), keys: { handlers: [] } }),
    hold: (k: unknown) => void log.push(k ? 'keys: board' : 'keys: free'),
  }
  const live = new GateBounties(keys, made)
  const door = (host: El): El | undefined => {
    const find = (e: El): El | undefined => (e.classes.has('ebwb-door') ? e : e.kids.map(find).find(Boolean))
    return find(host)
  }
  return { live, log, door, shown: () => shown, b: (more = {}) => live.key({ code: 'KeyB', ...more } as KeyboardEvent) }
}

describe('what the day adds up to', () => {
  it('every day: three, other ones than the day before, one of them a siege, and nothing lost in the sums', () => {
    let before: string[] = []
    for (let d = 0; d < 120; d++) {
      const day = new Date(2026, 11, 27 + d, 12)
      kept.clear()
      const views = boardViews(readBounties(day))
      const t = tallyOf(views)
      expect([t.of, t.done, t.ready]).toEqual([3, 0, 0])
      expect(views.some((v) => v.def.kind === 'siege')).toBe(true)
      expect(views.some((v) => before.includes(v.def.id))).toBe(false)
      expect(t.open.gold).toBe(views.reduce((n, v) => n + v.def.reward.gold, 0))
      before = views.map((v) => v.def.id)
    }
  })

  it('a reward goes from "to earn" to "ready" to "collected", and one of yesterday waits', () => {
    const [first, second] = bountiesFor(dayKey(NOON))
    const whole = tallyOf(boardViews(readBounties())).open
    finish(0)
    let t = tallyOf(boardViews(readBounties()))
    expect(t).toMatchObject({ done: 1, ready: 1, waiting: first.reward })
    expect(t.open).toEqual({ gold: whole.gold - first.reward.gold, shards: whole.shards - first.reward.shards })
    expect(doorWords(t)).toEqual({ text: '1 ready', spoken: 'Daily bounties: 1 reward to collect, 1 of 3 done today' })
    expect(claimBounty(boardViews(readBounties())[0].key, purse).ok).toBe(true)
    t = tallyOf(boardViews(readBounties()))
    expect(t).toMatchObject({ done: 1, ready: 0, collected: first.reward, waiting: { gold: 0, shards: 0 } })
    expect(doorWords(t).text).toBe('1/3')
    finish(1)
    vi.setSystemTime(new Date(2026, 11, 28, 9))
    t = tallyOf(boardViews(readBounties()))
    expect(t).toMatchObject({ done: 0, of: 3, ready: 1, collected: { gold: 0, shards: 0 }, waiting: second.reward })
    expect(payWords({ gold: 160, shards: 1 })).toBe('160\u00a0gold, 1\u00a0Shard')
    expect(payWords({ gold: 0, shards: 0 })).toBe('')
  })
})

describe('at the War Gate', () => {
  it('one button, in whichever dialog is open, and none without one', () => {
    const { live, door, b } = rig()
    live.update(0.016)
    expect(b(), 'no gate, no key').toBe(false)
    const [p, g, m] = [popup(), fullGate(), campaignMap()]
    g.hidden = m.hidden = true
    lists['ebwg-root'].push(g)
    lists['ebga-gate'].push(p)
    live.update(0.016)
    expect(door(p)?.text).toBe('0/3')
    expect(p.kids[0].classes.has('ebwb-row')).toBe(true)
    // "All siege options": the popup goes, the full gate comes
    lists['ebga-gate'].length = 0
    g.hidden = false
    live.update(0.016)
    expect([!!door(p), !!door(g), p.kids[0].classes.has('ebwb-row')]).toEqual([false, true, false])
    g.hidden = true
    lists['ebsc-root'].push(m)
    live.update(0.016)
    expect(!!door(m), 'the map is still hidden').toBe(false)
    m.hidden = false
    live.update(0.016)
    expect([!!door(g), !!door(m)]).toEqual([false, true])
    expect(m.kids[0].kids[0], 'before the map\'s own buttons').toBe(door(m))
    m.hidden = true
    live.update(0.016)
    expect([p, g, m].some(door)).toBe(false)
    live.dispose()
    expect(head.kids.length, 'its styles go too').toBe(0)
  })

  it('counts along, says when something is ready, and begins anew at midnight', () => {
    const { live, door } = rig()
    const g = fullGate()
    lists['ebwg-root'].push(g)
    vi.setSystemTime(new Date(2026, 11, 27, 23, 59, 58))
    live.update(0.016)
    finish(2)
    expect(door(g)?.text).toBe('1 ready')
    expect(door(g)?.classes.has('ebwb-ready')).toBe(true)
    claimBounty(boardViews(readBounties())[2].key, purse)
    expect(door(g)?.text).toBe('1/3')
    expect(door(g)?.classes.has('ebwb-ready')).toBe(false)
    vi.setSystemTime(new Date(2026, 11, 28, 0, 0, 1))
    for (let i = 0; i < 70; i++) live.update(1 / 60)
    expect(door(g)?.text).toBe('0/3')
    live.dispose()
  })

  it('the board: one at a time, with the keys, and it goes with its gate', () => {
    const { live, log, door, shown, b } = rig()
    const g = fullGate()
    lists['ebwg-root'].push(g)
    live.update(0.016)
    door(g)!.click()
    door(g)!.click()
    expect(b()).toBe(true)
    expect(shown()).toBe(1)
    expect(log).toEqual(['open', 'keys: board'])
    // the rewards' line, and it follows what is collected
    const cells = (): string[] => boards[0].kids[1].kids.map((c) => c.text)
    expect(cells()[0]).toBe('Collected todayNothing yet')
    expect(cells()[1]).toBe('Ready to collectNothing now')
    finish(0)
    const pay = payWords(bountiesFor(dayKey(NOON))[0].reward)
    expect(cells()[1]).toBe(`Ready to collect${pay}`)
    claimBounty(boardViews(readBounties())[0].key, purse)
    expect(cells().slice(0, 2)).toEqual([`Collected today${pay}`, 'Ready to collectNothing now'])
    g.hidden = true
    live.update(0.016)
    expect(shown()).toBe(0)
    expect(log.slice(2)).toEqual(['keys: free', 'gone'])
    g.hidden = false
    live.update(0.016)
    covered = true
    expect(b(), 'the tactic card over the gate has the keys').toBe(false)
    covered = false
    expect(b({ repeat: true })).toBe(false)
    expect(b({ ctrlKey: true })).toBe(false)
    expect(b()).toBe(true)
    live.moved()
    expect(shown(), 'another screen').toBe(0)
    b()
    live.dispose()
    expect(shown()).toBe(0)
  })

  it('leaves next to nothing behind: under 2,000 bytes a tick, at every host and with the board open', () => {
    vi.useRealTimers()
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const { live, b } = rig()
    // (short stretches: in a long one the engine would tidy up in between, and a wasteful tick would look like a thrifty one)
    const TICKS = 240
    const measure = (tick = (): void => live.update(1 / 60)): number => {
      const tries: number[] = []
      for (let k = 0; k < 15; k++) {
        gc()
        const was = process.memoryUsage().heapUsed
        for (let i = 0; i < TICKS; i++) tick()
        tries.push((process.memoryUsage().heapUsed - was) / TICKS)
      }
      return Math.round(tries.sort((x, y) => x - y)[7])
    }
    const waste: number[][] = [[]]
    expect(measure(() => { waste[0] = new Array<number>(300).fill(0.5) }), 'the scale itself: 2,400 bytes and more').toBeGreaterThan(2000)
    const cost: Record<string, number> = { walk: measure() }
    lists['ebga-gate'].push(popup())
    cost.popup = measure()
    lists['ebga-gate'].length = 0
    lists['ebwg-root'].push(fullGate())
    cost.gate = measure()
    b()
    cost.board = measure()
    lists['ebwg-root'].length = 0
    lists['ebsc-root'].push(campaignMap())
    cost.map = measure()
    console.log('ov81-daily-siege-bounty-board: bytes a tick', cost)
    for (const [where, bytes] of Object.entries(cost)) expect(bytes, where).toBeLessThan(2000)
    live.dispose()
  })
})

describe('the plugin', () => {
  it('loads once, with the first visit to the base, and takes everything away again', async () => {
    let made = 0
    let gone = 0
    const p = createGateBounties(async () => (made++, { key: () => false, update() {}, moved() {}, dispose: () => void gone++ }))
    const ctx = {} as FeatureContext
    listeners.length = 0
    const off = p.mount!(ctx) as () => void
    p.onModeChange!(ctx, 'menu')
    p.onModeChange!(ctx, 'siege')
    expect(made).toBe(0)
    p.onModeChange!(ctx, 'city')
    p.onModeChange!(ctx, 'base')
    expect(made).toBe(1)
    off()
    await Promise.resolve()
    await Promise.resolve()
    expect(gone, 'a load nobody waits for is taken apart').toBe(1)
    expect(listeners).toEqual(['+keydown', '-keydown'])
    p.update!(ctx, 0.016)
  })

  it('is not there in a fight, keeps no bounties of its own, and keeps to the house rules', () => {
    expect(plugin.id).toBe('ov81-daily-siege-bounty-board')
    expect(plugin.modes, 'nothing runs while a siege is on').toEqual(['city', 'base'])
    const out = new RegExp(['ava' + 'tar', 'be' + 'nd'].join('|'), 'i')
    const files = readdirSync(FOLDER, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => `${f.parentPath}/${f.name}`)
    expect(files.length).toBeGreaterThan(4)
    for (const f of [...files, 'tests/ov81-daily-siege-bounty-board.vitest.ts']) {
      const text = readFileSync(f, 'utf8')
      expect(text, f).not.toMatch(out)
      if (f.startsWith(FOLDER) && f.endsWith('.ts')) {
        expect(text, f).not.toMatch(/localStorage|game\/game\.ts|ctx\.hud|new AudioContext/)
      }
    }
    expect(BOUNTIES_KEY).toBe('elemental-bases-bounties-v1')
  })
})

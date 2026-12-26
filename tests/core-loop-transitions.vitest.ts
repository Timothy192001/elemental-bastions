// The one-player loop gone round again and again in one visit to the page: base, War Gate or Arena, fight, rewards, base.
// The four features that keep the campaign run together as the game runs them (registry.ts), on a small stand-in for the
// page and the match: every victory is kept once and paid once, and nothing of a fight is left on the page or on the
// game's own objects after it. In the built game: the features' lab/check.cjs.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// ---- a small page -------------------------------------------------------------------------------------------------------

type Heard = (e: unknown) => void

class Node_ {
  readonly calls = new Map<string, Set<Heard>>()
  addEventListener(type: string, fn: Heard): void {
    if (!this.calls.has(type)) this.calls.set(type, new Set())
    this.calls.get(type)!.add(fn)
  }
  removeEventListener(type: string, fn: Heard): void {
    this.calls.get(type)?.delete(fn)
  }
  tell(type: string, e: unknown): void {
    for (const fn of [...(this.calls.get(type) ?? [])]) fn(e)
  }
  get listeners(): number {
    return [...this.calls.values()].reduce((n, s) => n + s.size, 0)
  }
}

class El extends Node_ {
  readonly tagName: string
  id = ''
  className = ''
  textContent = ''
  innerHTML = ''
  type = ''
  hidden = false
  disabled = false
  dataset: Record<string, string> = {}
  readonly style = { setProperty() {} } as Record<string, unknown>
  parent: El | null = null
  kids: El[] = []
  constructor(tag = 'div') {
    super()
    this.tagName = tag.toUpperCase()
  }
  readonly classList = {
    add: (...c: string[]) => void (this.className = [...new Set([...this.className.split(' ').filter(Boolean), ...c])].join(' ')),
    remove: (...c: string[]) => void (this.className = this.className.split(' ').filter((x) => !c.includes(x)).join(' ')),
    contains: (c: string) => this.className.split(' ').includes(c),
    toggle: (c: string, on: boolean) => (on ? this.classList.add(c) : this.classList.remove(c)),
  }
  get isConnected(): boolean {
    return this === body || this === head || !!this.parent?.isConnected
  }
  append(...k: (El | string)[]): void {
    for (const e of k) {
      if (!(e instanceof El)) continue
      e.remove()
      e.parent = this
      this.kids.push(e)
    }
  }
  replaceChildren(...k: (El | string)[]): void {
    this.kids = []
    this.append(...k)
    this.textContent = k.map((x) => (x instanceof El ? x.textContent : x)).join('')
  }
  remove(): void {
    if (this.parent) this.parent.kids = this.parent.kids.filter((k) => k !== this)
    this.parent = null
  }
  all(): El[] {
    return this.kids.flatMap((k) => [k, ...k.all()])
  }
  querySelectorAll(sel: string): El[] {
    return this.all().filter((e) => sel.split(',').some((s) => (s.startsWith('.') ? e.classList.contains(s.slice(1)) : e.tagName === s.toUpperCase())))
  }
  querySelector(sel: string): El | null {
    return this.querySelectorAll(sel)[0] ?? null
  }
  contains(e: El): boolean {
    return e === this || this.all().includes(e)
  }
  closest(): null { return null }
  setAttribute(): void {}
  removeAttribute(): void {}
  toggleAttribute(): void {}
  focus(): void {}
  getBoundingClientRect() { return { x: 0, y: 0, width: 200, height: 40, top: 0, bottom: 40 } }
}

const head = new El('head')
const body = new El('body')
const win = Object.assign(new Node_(), { devicePixelRatio: 1 })
const end = Object.assign(new El(), { id: 'end', hidden: true })
const menu = Object.assign(new El(), { id: 'menu' })
const rechoose = Object.assign(new El('button'), { id: 'rechoose' })
const doc = Object.assign(new Node_(), {
  body, head, hidden: false, activeElement: null, pointerLockElement: null,
  createElement: (tag: string) => new El(tag),
  getElementById: (id: string) => [end, menu, rechoose].find((e) => e.id === id) ?? null,
  getElementsByClassName: () => [],
  querySelector: (s: string) => body.querySelector(s),
  querySelectorAll: (s: string) => body.querySelectorAll(s),
})
const disk = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (k: string) => disk.get(k) ?? null,
  setItem: (k: string, v: string) => void disk.set(k, v),
  removeItem: (k: string) => void disk.delete(k),
})
vi.stubGlobal('window', win)
vi.stubGlobal('document', doc)
vi.stubGlobal('Element', El)
vi.stubGlobal('HTMLElement', El)
vi.stubGlobal('innerWidth', 844)
vi.stubGlobal('innerHeight', 390)
vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '' }))

const { FeatureRegistry } = await import('../src/features/registry.ts')
const { default: loopQa } = await import('../src/features/loop-qa-polish/register.ts')
const { createCampaignFlow } = await import('../src/features/campaign-flow/register.ts')
const { createCampaignProgression } = await import('../src/features/campaign-progression-flow/register.ts')
const { createSiegeCampaign } = await import('../src/features/siege-campaign-progress/register.ts')
const { loadProgress, PROGRESS_KEY } = await import('../src/features/campaign-progression-flow/store.ts')
const { RANKS } = await import('../src/features/campaign-progression-flow/rules.ts')
const { Note } = await import('../src/features/campaign-progression-flow/page.ts')
const { REOPEN, Reopen } = await import('../src/features/loop-qa-polish/reopen.ts')
const { HOME_AFTER } = await import('../src/features/campaign-flow/banner.ts')
const { PlanOrders } = await import('../src/bases/city-expansion/attack-siege-planning/index.ts')
const { CAMPAIGN, CAMPAIGN_KEY, MISSIONS, loadCampaign, missionOf, saveCampaign } = await import('../src/bases/city-expansion/single-player-campaign/index.ts')
const { chooseFaction } = await import('../src/bases/factions/save/index.ts')
const { stage2 } = await import('../src/bases/integration/stage2/index.ts')
const { loadProfile, saveProfile } = await import('../src/bases/integration/stage2/profile.ts')

// ---- a small game -------------------------------------------------------------------------------------------------------

type Any = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
const game = {
  mode: 'menu', phase: 'menu', element: 'earth', siege: null as Any | null, raid: null as Any | null,
  duel: { foe: 'fire', dojo: null } as Any, cityOpens: true, quits: 0, next: null as Any | null,
}
const hooks: Record<string, (...a: never[]) => unknown> = {
  siegeMatch: () => game.siege,
  cityRaid: () => (game.mode === 'city' ? game.raid : null),
  snapshot: () => ({ setup: { duel: game.duel } }),
  startSiege: (_side: string, _own: string, _foe: string, options: Any) => void (game.next = options),
  openCity: () => {
    if (!game.cityOpens || game.phase !== 'menu') return false
    game.mode = 'city'
    return true
  },
  pauseAction: () => {
    game.quits++
    toMenu()
  },
}
const ctx = {
  scene: {}, camera: {}, renderer: {}, hud: new El(), paused: false,
  get mode() { return game.mode },
  get phase() { return game.phase },
  get element() { return game.element },
  player: () => null,
  hook: (name: string, ...a: unknown[]) => (hooks[name] as (...x: unknown[]) => unknown)(...a),
} as unknown as Parameters<InstanceType<typeof FeatureRegistry>['mount']>[0]

/** As `showMenu` does it: a siege that is left is a retreat. */
function toMenu(): void {
  if (game.siege) game.siege.result ??= outcome('defender', 'retreat')
  game.siege = null
  end.hidden = true
  Object.assign(game, { mode: 'menu', phase: 'menu' })
}
const outcome = (winner: string, reason: string): Any => ({
  winner, reason, stage1Time: 50, stage2Time: 40, destroyed: winner === 'attacker' ? 1 : 0.2,
  fallen: {}, survivors: { attacker: 20 }, deployed: { attacker: 30 },
})

const DT = 0.1
let reg: InstanceType<typeof FeatureRegistry>
const run = (seconds: number): void => {
  for (let t = 0; t < seconds - 1e-6; t += DT) reg.update(DT)
}
/** Late loads come in. */
const settle = async (): Promise<void> => {
  for (let i = 0; i < 20; i++) await new Promise((go) => setTimeout(go, 5))
}
const goCity = (): void => {
  game.mode = 'city'
  run(0.3)
}
/** The end screen, as `showEnd` puts it up. */
const showEnd = (won: boolean): void => {
  game.phase = 'ended'
  end.dataset.result = won ? 'win' : 'lose'
  end.hidden = false
}
/** The match on the field, as `start` makes it. */
const begin = (mode: string): void => {
  end.hidden = true
  Object.assign(game, { mode, phase: 'intro' })
  run(0.2)
  game.phase = 'play'
}
const march = (): Any => {
  const go = { closest: () => ({}) }
  doc.tell('click', { target: go, preventDefault() {}, stopImmediatePropagation() {} })
  const o = game.next
  if (!o) throw new Error('the gate did not march')
  game.siege = newSiege(o)
  begin('siege')
  run(1)
  return game.siege
}
const newSiege = (o: Any): Any => ({ o, result: null, step() {}, sectionShare: () => 1, bands: new Map(), scene: { sections: [], squads: [] } })
const winSiege = (): void => {
  game.siege!.result = outcome('attacker', 'citadel-captured')
  run(0.5)
  showEnd(true)
  run(1)
}
const duel = (won: boolean): void => {
  begin('duel')
  run(1)
  showEnd(won)
  run(1)
}
const panels = (): string[] => body.kids.map((k) => k.className.split(' ')[0])
const wins = (): Any => loadProgress().wins

beforeEach(async () => {
  disk.clear()
  Object.assign(game, { mode: 'menu', phase: 'menu', siege: null, raid: null, next: null, cityOpens: true, quits: 0, duel: { foe: 'fire', dojo: null } })
  end.hidden = true
  end.dataset = {}
  chooseFaction('stone')
  // (a Citadel and Training Ground past every rank, so that only what fights pay changes the profile)
  const p = loadProfile(Date.now())
  saveProfile({ ...p, levels: { ...p.levels, 'citadel-vault': 10, 'training-ground': 10 }, wallet: { ...p.wallet, gold: 1000 } })
  const make = [createCampaignFlow(), createCampaignProgression(), loopQa, createSiegeCampaign()]
  reg = new FeatureRegistry(Object.fromEntries(make.map((m) => [`./${m.id}/register.ts`, { default: m }])))
  reg.mount(ctx)
  await settle()
  goCity()
  await settle()
  expect(reg.running).toHaveLength(4)
})

afterEach(() => reg.dispose())

// ---- round and round ----------------------------------------------------------------------------------------------------

describe('Base, War Gate, siege, rewards, Base', () => {
  it('three campaign sieges in one visit: each kept once, paid once, and nothing left behind', () => {
    const listeners = [win.listeners, doc.listeners]
    const clean = panels()
    const order = PlanOrders.prototype.outside
    for (let round = 1; round <= 3; round++) {
      const before = stage2.load().wallet.gold
      const siege = march()
      expect(game.next!.defender).toBe(MISSIONS[round - 1].faction)
      winSiege()
      const gold = stage2.load().wallet.gold
      expect(gold - before, 'the loot').toBeGreaterThanOrEqual(MISSIONS[round - 1].loot.gold)
      expect(wins().attack).toBe(round)
      expect(Object.keys(loadCampaign().stars)).toHaveLength(round)
      expect(body.querySelectorAll('.ebcf-root'), 'one summary').toHaveLength(1)
      run(HOME_AFTER + 1)
      expect(game.mode, 'home by itself').toBe('city')
      expect(game.quits).toBe(round)
      run(10)
      expect(stage2.load().wallet.gold, 'nothing is paid again at home').toBe(gold)
      expect(wins().attack).toBe(round)
      expect(panels(), 'no panel left').toEqual(clean)
      expect([win.listeners, doc.listeners], 'no listener left').toEqual(listeners)
      expect(PlanOrders.prototype.outside, 'wrapped once, not once a round').toBe(order)
      expect(siege.result.winner).toBe('attacker')
      game.next = null
    }
  })

  it('a rematch of the same bastion is another victory, but its first-win loot is not paid twice', () => {
    march()
    winSiege()
    const first = loadCampaign()
    game.siege = newSiege(game.next!)
    begin('siege')
    run(1)
    expect(body.querySelectorAll('.ebcf-root').length, 'the summary of the first is gone').toBe(0)
    const gold = stage2.load().wallet.gold
    winSiege()
    expect(wins().attack).toBe(2)
    expect(loadCampaign().stars).toEqual(first.stars)
    expect(loadCampaign().owed).toEqual({ gold: 0, essence: 0, shards: 0 })
    expect(stage2.load().wallet.gold).toBeGreaterThan(gold)
  })

  it('a siege that is given up counts for nothing, and the next march is as good as new', () => {
    march()
    toMenu()
    run(1)
    goCity()
    expect(wins()).toEqual({ duel: 0, attack: 0, defend: 0 })
    expect(loadCampaign().stars).toEqual({})
    march()
    winSiege()
    expect(wins().attack).toBe(1)
  })

  it('a match left from under the summary takes it along, and nobody is pulled out of the next fight', () => {
    march()
    winSiege()
    expect(body.querySelector('.ebcf-root')).not.toBeNull()
    toMenu()
    run(0.2)
    expect(body.querySelectorAll('.ebcf-root').length, 'the summary went with its match').toBe(0)
    begin('duel')
    run(HOME_AFTER + 5)
    expect(game.quits).toBe(0)
    expect(game.mode).toBe('duel')
  })

  it('a restarted siege is told by what it brought itself, not by what the one before it cost', () => {
    march()
    const poor = stage2.load()
    // the restart: the old match is a retreat, and is only paid for in the frame in which the new one is seen
    game.siege!.result = outcome('defender', 'retreat')
    game.siege = newSiege(game.next!)
    begin('siege')
    run(1)
    const cost = stage2.load().wallet.gold - poor.wallet.gold
    expect(cost, 'a retreat costs').toBeLessThan(0)
    const was = stage2.load().wallet.gold
    winSiege()
    const gain = stage2.load().wallet.gold - was
    expect(body.querySelector('.ebcf-gains')!.kids[0].textContent).toBe(`+${gain.toLocaleString('en-US')} gold`)
  })

  it('a phone that has no picture for the walk gets the base\u2019s own screen, not the main menu', () => {
    const open = vi.spyOn(stage2, 'open').mockReturnValue(true)
    march()
    winSiege()
    game.cityOpens = false
    run(HOME_AFTER + 8)
    expect(open).toHaveBeenCalledTimes(1)
    expect(open).toHaveBeenCalledWith('base')
    expect(body.querySelectorAll('.ebcf-root').length).toBe(0)
    open.mockRestore()
  })
})

describe('Base, Arena or the walls, Base', () => {
  it('counts each fight once over many rounds', () => {
    for (let round = 1; round <= 4; round++) {
      duel(true)
      run(20)
      toMenu()
      goCity()
      const raid = { raid: { over: false, phase: 'wave' } }
      game.raid = raid
      run(1)
      Object.assign(raid.raid, { over: true, phase: 'held' })
      run(5)
      game.raid = null
      run(1)
      expect(wins()).toEqual({ duel: round, attack: 0, defend: round })
    }
  })

  it('Restart from the pause menu after an earlier victory is no victory', () => {
    duel(true)
    expect(wins().duel).toBe(1)
    for (let i = 0; i < 3; i++) {
      begin('duel')
      run(1)
      game.phase = 'ended' // (what "Restart" says while the match loads anew; the end screen is off the page)
      run(3)
    }
    expect(wins().duel).toBe(1)
    duel(false)
    expect(wins().duel).toBe(1)
    duel(true)
    expect(wins().duel, 'and a real one still counts').toBe(2)
  })

  it('a word on the last victory does not come up over the defeat after it', () => {
    duel(true)
    run(1.5)
    const note = body.querySelector('.ebcg-note')!
    expect(note.classList.contains('on')).toBe(true)
    expect(note.kids[0].textContent).toBe('Campaign victory')
    begin('duel')
    run(1)
    expect(note.classList.contains('on')).toBe(false)
    showEnd(false)
    run(5)
    expect(note.classList.contains('on')).toBe(false)
  })

  it('a new rank waits for the next quiet moment', () => {
    const n = new Note()
    const el = body.kids.at(-1)!
    n.tell({ title: 'Campaign rank 2: Palisade', text: '', rank: true })
    n.tell({ title: 'Campaign victory', text: '' })
    n.update(DT, false)
    for (let i = 0; i < 30; i++) n.update(DT, true)
    expect(el.classList.contains('on')).toBe(true)
    expect(el.kids[0].textContent).toBe('Campaign rank 2: Palisade')
    n.dispose()
  })
})

// ---- the save -----------------------------------------------------------------------------------------------------------

describe('what is kept', () => {
  it('is all there after the page is thrown away in the middle of the loop', async () => {
    march()
    winSiege()
    const saves = [disk.get(PROGRESS_KEY), disk.get(CAMPAIGN_KEY)]
    const gold = stage2.load().wallet.gold
    reg.dispose()
    toMenu()
    const make = [createCampaignFlow(), createCampaignProgression(), loopQa, createSiegeCampaign()]
    reg = new FeatureRegistry(Object.fromEntries(make.map((m) => [`./${m.id}/register.ts`, { default: m }])))
    reg.mount(ctx)
    await settle()
    goCity()
    await settle()
    run(5)
    expect([disk.get(PROGRESS_KEY), disk.get(CAMPAIGN_KEY)]).toEqual(saves)
    expect(stage2.load().wallet.gold).toBe(gold)
    duel(true)
    expect(wins()).toEqual({ duel: 1, attack: 1, defend: 0 })
  })

  it('a reward the full vault had no room for is paid on the next way home, once', () => {
    const owed = { gold: 300, essence: 0, shards: 0 }
    const gold = stage2.load().wallet.gold
    march()
    toMenu()
    run(0.5)
    const left = stage2.load().wallet.gold
    expect(left).toBeLessThanOrEqual(gold)
    saveCampaign({ ...loadCampaign(), owed })
    goCity()
    expect(stage2.load().wallet.gold).toBe(left + 300)
    expect(loadCampaign().owed.gold).toBe(0)
    for (let i = 0; i < 3; i++) {
      duel(false)
      toMenu()
      goCity()
    }
    expect(stage2.load().wallet.gold).toBe(left + 300)
  })

  it('stars are one record: the gate writes the campaign map\u2019s own', () => {
    march()
    winSiege()
    expect([...disk.keys()].filter((k) => disk.get(k)!.includes('"gale-outpost"'))).toEqual([CAMPAIGN_KEY])
    expect(loadCampaign().stars[missionOf('gale-outpost')!.id]).toContain('win')
  })
})

// ---- on and off ---------------------------------------------------------------------------------------------------------

describe('taken off and put on again', () => {
  it('leaves the game\u2019s own objects as they were, also in the middle of a siege', async () => {
    reg.dispose()
    const plain = PlanOrders.prototype.outside
    const bare = [win.listeners, doc.listeners, body.kids.length, head.kids.length]
    for (let i = 0; i < 3; i++) {
      reg.mount(ctx)
      await settle()
      expect(PlanOrders.prototype.outside).not.toBe(plain)
      march()
      reg.dispose()
      expect(PlanOrders.prototype.outside).toBe(plain)
      expect(CAMPAIGN.citadelStars).toBe(RANKS[0].stars)
      expect([win.listeners, doc.listeners, body.kids.length, head.kids.length]).toEqual(bare)
      toMenu()
      game.mode = 'city'
    }
  })

  it('let go in another order, a hook that somebody still holds is a dead one', () => {
    const held = PlanOrders.prototype.outside
    const other = function (this: InstanceType<typeof PlanOrders>, ...a: Parameters<typeof held>): void { held.apply(this, a) }
    PlanOrders.prototype.outside = other // (another feature, wrapped round ours)
    reg.dispose()
    expect(PlanOrders.prototype.outside, 'not ours to take away').toBe(other)
    const asked = vi.spyOn(hooks, 'siegeMatch')
    const fake = { d: { lanes: [], engines: [] }, done: new Set(), own: new Set() }
    try {
      other.call(fake as never, [] as never, (() => ({ ok: true })) as never)
    } catch {
      // (the stand-in plan has nothing to order)
    }
    expect(asked).not.toHaveBeenCalled()
    asked.mockRestore()
  })

  it('mounted twice, there is still one of each', async () => {
    reg.dispose()
    const gate = createSiegeCampaign()
    const ranks = createCampaignProgression()
    const plain = [doc.listeners, win.listeners]
    game.mode = 'city'
    let offs: (() => void)[] = []
    for (let i = 0; i < 2; i++) {
      offs = [gate, ranks].map((f) => f.mount!(ctx) as () => void)
      gate.onModeChange!(ctx, 'city')
      await settle()
    }
    expect(doc.listeners).toBe(plain[0] + 1)
    expect(body.querySelectorAll('.ebcg-note')).toHaveLength(1)
    for (const off of offs) off()
    expect([doc.listeners, win.listeners]).toEqual(plain)
    expect(CAMPAIGN.citadelStars).toBe(RANKS[0].stars)
  })
})

describe('the base that is opened again', () => {
  it('a picture lost on the way out does not use up a try', () => {
    const open = vi.fn(() => true)
    const r = new Reopen<string>(open)
    for (let i = 0; i < REOPEN.most * 2; i++) {
      r.lost('tide')
      r.step({ hidden: false, phase: 'intro', mode: 'siege' }, DT)
    }
    r.lost('tide')
    for (let i = 0; i < 5; i++) r.step({ hidden: false, phase: 'menu', mode: 'menu' }, DT)
    expect(open).toHaveBeenCalledTimes(1)
  })
})

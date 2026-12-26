// The stations without a browser: every adapter is mounted, updated and unmounted on a small stand-in page, with
// stand-ins for the ten modules that behave as theirs do (keys on the window, onClose, destroy). The real modules in the
// real city are lab/check.cjs.
import type { FeaturePlugin as RegistryPlugin } from '../types.ts'
import assert from 'node:assert/strict'
import { starterBaseLayout } from '../../bases/layout/index.ts'
import { Deck, type CityPort, type Station } from './deck.ts'
import type { Modules } from './modules.ts'
import plugin, { createCityStations } from './register.ts'
import { NEAR_KEYS, REACH, STATIONS, eyesAt, placeAt, spotsOf, stationsAt, type StationId } from './rules.ts'
import { turnKnob } from './settings-bridge.ts'
import { SiegeWatch, type Run, type WatchPort, type WatchedSiege } from './siege-watch.ts'
import { createStations, type StationPorts } from './stations.ts'
import { FakeElement, openPage, page, press, settled } from './test-page.ts'

/** The game's registry can run it: this line fails the typecheck if the two shapes part. */
const registered: RegistryPlugin = plugin

let n = 0
const test = async (name: string, run: () => void | Promise<void>): Promise<void> => {
  try {
    await run()
    n++
  } catch (e) {
    console.error(`FAIL ${name}`)
    throw e
  }
}

// ---- the rules ----

await test('every place of every faction has its stations, and nowhere more than there are keys', () => {
  for (const f of ['stone', 'tide', 'flame', 'gale'] as const) {
    const spots = spotsOf(starterBaseLayout(f, 1).interactions)
    for (const s of STATIONS) {
      if (!s.place) continue
      const spot = spots.find((q) => q.place === s.place)
      assert(spot, `${f}: nowhere for ${s.name}`)
      assert.equal(placeAt(spots, spot!.x, spot!.z), s.place)
      if (!s.hasDoor) assert(stationsAt(s.place).includes(s), `${s.name} has no key`)
    }
  }
  assert.equal(new Set(STATIONS.map((s) => s.id)).size, STATIONS.length)
  assert.deepEqual(stationsAt(null), [])
  // (E, M, N, the walking keys and the raid's are the city's)
  for (const k of NEAR_KEYS) assert(!['KeyE', 'KeyM', 'KeyN', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyB', 'KeyV'].includes(k))
})

await test('a place is left a little further off than it is reached', () => {
  const spots = [{ place: 'workshop' as const, x: 0, z: 0 }, { place: 'citadel' as const, x: 0, z: 20 }]
  const between = (REACH.near + REACH.out) / 2
  assert.equal(placeAt(spots, between, 0), null)
  assert.equal(placeAt(spots, between, 0, 'workshop'), 'workshop')
  assert.equal(placeAt(spots, REACH.out + 0.1, 0, 'workshop'), null)
})

await test('the tour looks where the hero looks', async () => {
  const { turnTo } = await import('../../bases/city-expansion/tutorial-onboarding-tour/onboardingSteps.ts')
  for (const yaw of [0, 1, -2.4, Math.PI]) {
    assert(Math.abs(turnTo(eyesAt(yaw), Math.sin(yaw), Math.cos(yaw))) < 1e-9, 'straight ahead')
    // (screen right is (-cos, sin) at this yaw)
    assert(Math.abs(turnTo(eyesAt(yaw), -Math.cos(yaw), Math.sin(yaw)) - Math.PI / 2) < 1e-9, 'to the right')
  }
})

// ---- a city, and modules that behave like the real ones ----

function makeCity() {
  const root = new FakeElement('div')
  root.className = 'ebct-root'
  const canvas = new FakeElement('canvas')
  root.append(canvas)
  page.body.append(root)
  const s = { on: true, free: true, held: false, holds: 0, at: { x: 100, z: 100, yaw: 0 }, left: 0 }
  const cityKeys = (e: { key: string }): void => { if (e.key === 'Escape') s.left++ }
  const port: CityPort = {
    look: () => (s.on ? { root: root as unknown as HTMLElement, faction: 'tide', free: s.free, at: s.at } : null),
    hold: (on) => { s.held = on; s.holds += on ? 1 : -1 },
    spots: (f) => spotsOf(starterBaseLayout(f, 1).interactions),
    faction: () => 'tide', accent: () => '#123456', reduceMotion: () => true,
  }
  return { root, canvas, s, port, enter: () => page.window.addEventListener('keydown', cityKeys, true) }
}

/** What was made and what is still there. */
const made = { open: 0, destroyed: 0, updates: 0, asked: [] as unknown[] }

/** A module's screen: on the page, keys on the window while it is open, Escape closes it. */
function screen(props: { onClose?: () => void }, cls: string) {
  const root = new FakeElement('div')
  root.className = cls
  root.hidden = true
  page.body.append(root)
  let isOpen = false
  const keys = (e: { key: string; stopImmediatePropagation(): void }): void => {
    e.stopImmediatePropagation()
    if (e.key === 'Escape') close()
  }
  const close = (): void => {
    if (!isOpen) return
    isOpen = false
    page.window.removeEventListener('keydown', keys, true)
    props.onClose?.()
  }
  made.open++
  return {
    open(...a: unknown[]) {
      made.asked = a
      isOpen = true
      page.window.addEventListener('keydown', keys, true)
      return true
    },
    close, get isOpen() { return isOpen },
    /** Closed for what comes next: `onClose` is not told. */
    hand() { props = {}; close() },
    refresh: () => void made.updates++,
    destroy() { close(); root.remove(); made.destroyed++ },
  }
}

let onPanel: (() => void) | undefined
const studio = () => {
  const root = new FakeElement('div')
  root.className = 'ebcs-studio'
  let step: ((dt: number) => void) | null = null
  const hero = { root: { position: { set() {} }, rotation: { y: 0 } }, update: () => void made.updates++, look: { faction: 'tide' } }
  made.open++
  return { root, canvas: root, camera: { position: { set() {} }, lookAt() {} }, hero,
    start(fn: (dt: number) => void) { page.body.append(root); step = fn; step(0.016) },
    dispose() { step = null; root.remove(); made.destroyed++ } }
}
let drawer: ReturnType<typeof screen> | null = null
let linked = 0
let tourDone = false

const fakes = {
  market: async () => ({ createMarketplace: (p: object) => screen(p, 'ebms') }),
  bounties: async () => ({ basePurse: {}, createBountyBoard: (p: object) => screen(p, 'ebdb') }),
  warRoom: async () => ({ createWarRoomUI: (p: object) => screen(p, 'ebwr'), cityFromLayout: () => ({}) }),
  bases: async () => ({ createBaseSlotsModal: (p: object) => screen(p, 'ebsl') }),
  campaign: async () => ({
    createCampaignMap: (p: { onLaunch(a: unknown, m: unknown): void; onClose?: () => void }) => {
      launch = () => p.onLaunch({}, { id: 'gale-keep' })
      return screen(p, 'ebsc')
    },
    nextMission: () => ({ id: 'flame-outpost' }), loadCampaign: () => ({ stars: {} }),
  }),
  planning: async () => ({ createPlanningMap: (p: { onConfirm(d: unknown, a: unknown): void; onCancel(a: unknown): void }) => {
    const s = screen({ onClose: () => p.onCancel('kept plan') }, 'ebap')
    confirm = () => p.onConfirm({ attackers: ['x'] }, 'sent plan')
    return s
  } }),
  drills: async () => ({
    yardSpots: () => ({ door: { x: 1, z: 2, yaw: 0 } }),
    createTrainingDrills: (p: object) => { const s = screen(p, 'ebdr'); return Object.create(s, { dispose: { value: () => s.destroy() }, update: { value: () => void made.updates++ } }) },
  }),
  wardrobe: async () => ({ createHeroWardrobe: (_h: unknown, p: object) => { const s = screen(p, 'ebwo'); return Object.create(s, { dressed: { value: Promise.resolve(true) }, dispose: { value: () => s.destroy() }, update: { value: () => void made.updates++ } }) } }),
  studio: async () => ({ makeStudio: async () => studio() }),
  settings: async () => ({
    settingsDrawer: {
      open(o: { onClose(): void; onMore(): void }) { drawer = screen(o, 'ebgq'); onPanel = o.onMore; drawer.open(); return true },
      close() { const d = drawer; drawer = null; d?.destroy() },
      get isOpen() { return !!drawer?.isOpen },
    },
    baseSettings: { link: () => (linked++, () => void linked--) }, gameLink: (x: unknown) => x,
  }),
  tour: async () => ({ createOnboardingTour: () => {
    made.open++
    return { restart() { tourDone = false }, update: () => void made.updates++, get active() { return !tourDone }, destroy: () => void made.destroyed++ }
  } }),
}
let confirm = (): void => {}
let launch = (): void => {}

/** The game's settings panel as its code puts it up: keys on the document, Done closes it. */
function gamePanel(_accent: string, onClose: () => void): void {
  const o = new FakeElement('div')
  o.id = 'ebs-settings-overlay'
  const done = new FakeElement('button')
  done.className = 'ebs-action-primary'
  o.append(done)
  page.body.append(o)
  const shut = (): void => {
    if (!o.isConnected) return
    page.document.removeEventListener('keydown', keys, true)
    o.remove()
    onClose()
  }
  const keys = (e: { key: string }): void => { if (e.key === 'Escape') shut() }
  page.document.addEventListener('keydown', keys, true)
  done.addEventListener('click', shut)
}

let base = 0
let marched: unknown[] = []
let why: string | null = null
let troops = 0
const ports = (): StationPorts => ({
  openBase: () => (base++, true), layout: (f) => starterBaseLayout(f, 1), turrets: () => 1,
  warStatus: () => ({ troops: troops++ }) as never, blocked: () => why, vault: {} as never,
  siege: () => ({ options: { seed: 1 }, baseName: 'Keep', fight: {} }) as never,
  march: (...a) => { marched = a; return true },
  settings: { read: () => ({}) as never, watch: () => () => {}, openAll: gamePanel },
})

const IDS = STATIONS.map((s) => s.id)
const SCREENS = IDS.filter((i) => i !== 'blacksmith' && i !== 'tour')
/** Listeners and elements that are on the page now. */
const census = (): string => JSON.stringify([page.window.heard.length, page.document.heard.length, page.body.all().length, page.head.all().length, page.body.className, page.timers.size, linked])

await test('every adapter mounts, is updated and unmounts cleanly', async () => {
  openPage()
  const bare = census()
  const c = makeCity()
  c.root.remove() // (counted without the city)
  page.body.append(c.root)
  const deck = new Deck(c.port, createStations(fakes as unknown as Modules, ports()))
  c.enter()
  deck.update(1)
  const idle = census()
  for (const id of SCREENS) {
    Object.assign(made, { open: 0, destroyed: 0, updates: 0 })
    // closed from inside (Escape), then from outside, then thrown out with the deck still loading
    for (const way of ['escape', 'shut', 'loading'] as const) {
      deck.open(id)
      assert.equal(deck.station, id)
      assert(c.s.held, `${id}: the city walks on`)
      if (way !== 'loading') {
        await settled()
        assert(made.open > made.destroyed, `${id} did not open`)
        for (let i = 0; i < 60; i++) deck.update(0.1)
        assert.equal(deck.station, id)
      }
      if (way === 'escape') press('Escape')
      else deck.shut()
      await settled()
      assert.equal(deck.station, null, `${id} is still open (${way})`)
      assert(!c.s.held && c.s.holds === 0, `${id}: the city stands still (${way})`)
      assert.equal(made.open, made.destroyed, `${id} left something (${way})`)
      deck.update(1)
      assert.equal(census(), idle, `${id} left something on the page (${way})`)
    }
    if (['war-room', 'drills', 'wardrobe'].includes(id)) assert(made.updates > 0, `${id} is not updated`)
  }
  assert.equal(c.s.left, 0, 'Escape reached the city')
  press('Escape')
  assert.equal(c.s.left, 1, 'and does again afterwards')
  deck.dispose()
  c.root.remove()
  page.window.heard.length -= 1 // (the city's own)
  assert.equal(census(), bare)
})

await test('the city keeps its keys from a station, and a station its own', async () => {
  openPage()
  const c = makeCity()
  const deck = new Deck(c.port, createStations(fakes as unknown as Modules, ports()))
  c.enter()
  deck.update(1)
  deck.open('market')
  await settled()
  // one screen, then another over it at once
  deck.open('bounties')
  await settled()
  assert.equal(deck.station, 'bounties')
  assert.equal(made.open - made.destroyed, 1)
  press('5')
  press('Escape')
  assert.equal(c.s.left, 0)
  assert.equal(deck.busy, false)
  assert(c.canvas.focused > 0, 'the walk has no keys')
  deck.dispose()
})

await test('the prompts at a door: shown, pressed, and gone when the city is busy', async () => {
  openPage()
  const c = makeCity()
  const deck = new Deck(c.port, createStations(fakes as unknown as Modules, ports()))
  const near = (): string[] => c.root.querySelectorAll('.ebcs-near button').map((b) => b.textContent)
  deck.update(1)
  assert.deepEqual(near(), [])
  const gate = c.port.spots('tide').find((s) => s.place === 'war-gate')!
  c.s.at = { x: gate.x, z: gate.z, yaw: 0 }
  deck.update(1)
  assert.deepEqual(near(), ['FSiege Campaign', 'GAttack Planning'])
  c.s.free = false
  deck.update(1)
  assert.deepEqual(near(), [])
  press('g', 'KeyG')
  assert.equal(deck.station, null)
  c.s.free = true
  deck.update(1)
  assert(press('g', 'KeyG').taken)
  assert.equal(deck.station, 'planning')
  await settled()
  deck.shut()
  // the drawer: the arrows go round, a button opens
  assert(deck.list())
  assert(!deck.list(), 'one is enough')
  press('ArrowUp')
  assert.equal(page.document.activeElement.textContent, 'Close')
  page.body.querySelector('.ebcs-drawer [data-station="bases"]')!.click()
  assert.equal(page.body.querySelector('.ebcs-drawer'), null)
  assert.equal(deck.station, 'bases')
  await settled()
  // the city is left with it open
  c.s.on = false
  deck.update(1)
  await settled()
  assert.equal(deck.station, null)
  assert.equal(c.root.querySelector('.ebcs-open'), null)
  deck.dispose()
})

await test('the Blacksmith is the base\'s own screen', async () => {
  openPage()
  const c = makeCity()
  const deck = new Deck(c.port, createStations(fakes as unknown as Modules, ports()))
  deck.update(1)
  base = 0
  deck.open('blacksmith')
  await settled()
  assert.equal(base, 1)
  assert(!deck.busy && !c.s.held)
  assert.equal(c.canvas.focused, 0, 'its keys were taken away')
  deck.dispose()
})

await test('the tour goes along on the walk, ends, and leaves with the city', async () => {
  openPage()
  const c = makeCity()
  const deck = new Deck(c.port, createStations(fakes as unknown as Modules, ports()))
  Object.assign(made, { open: 0, destroyed: 0, updates: 0 })
  deck.update(1)
  deck.open('tour')
  await settled()
  assert(!deck.busy && !c.s.held)
  assert.equal(deck.ambient, 'tour')
  assert(c.root.classList.contains('ebcs-touring'))
  deck.update(1)
  assert.equal(made.updates, 1)
  deck.open('market') // (it waits while a screen is open)
  await settled()
  deck.update(1)
  assert.equal(made.updates, 1)
  deck.shut()
  tourDone = true
  for (let i = 0; i < 100; i++) deck.update(0.1)
  await settled()
  assert.equal(deck.ambient, null)
  assert(!c.root.classList.contains('ebcs-touring'))
  deck.open('tour')
  await settled()
  deck.dispose()
  assert.equal(made.open, made.destroyed)
  assert(!c.root.classList.contains('ebcs-touring'))
})

await test('campaign to plan to siege, and back with Escape', async () => {
  openPage()
  const c = makeCity()
  const deck = new Deck(c.port, createStations(fakes as unknown as Modules, ports()))
  deck.update(1)
  deck.open('planning', { id: 'gale-keep' })
  await settled()
  press('Escape')
  assert.equal(deck.station, 'campaign', 'the campaign map comes back')
  await settled()
  assert.deepEqual(made.asked, ['tide', 'gale-keep'])
  launch()
  assert.equal(deck.station, 'planning', 'a march is planned first')
  await settled()
  assert.equal(made.asked[1], 'kept plan')
  confirm()
  assert.equal(deck.station, null)
  assert.equal((marched[1] as { id: string }).id, 'gale-keep')
  // nobody to send
  why = 'Train fighters first'
  deck.open('planning')
  await settled()
  assert.equal(deck.station, null)
  assert.match(page.body.querySelector('.ebcs-say')!.textContent, /Train fighters first/)
  why = null
  await settled()
  deck.dispose()
})

await test('settings: the drawer, then the game\'s whole panel, one Escape each', async () => {
  openPage()
  const c = makeCity()
  const deck = new Deck(c.port, createStations(fakes as unknown as Modules, ports()))
  c.enter()
  deck.update(1)
  const idle = census()
  deck.open('settings')
  await settled()
  const panel = (): FakeElement | null => page.document.getElementById('ebs-settings-overlay')
  assert.equal(panel()!.dataset.ebcs, 'away')
  // (the real drawer closes without its onClose when All settings is pressed)
  const d = drawer!
  drawer = null
  d.hand()
  onPanel!()
  await settled()
  assert.equal(deck.station, 'settings')
  assert.equal(panel()!.dataset.ebcs, undefined)
  deck.shut()
  await settled()
  d.destroy()
  assert.equal(panel(), null)
  assert.equal(census(), idle)
  assert.equal(c.s.left, 0)
  deck.dispose()
})

await test('one setting is one knob of the panel', () => {
  openPage()
  const panel = new FakeElement('div')
  const row = (key: string): FakeElement => {
    const w = new FakeElement('label')
    w.dataset.setting = key
    const i = new FakeElement('input')
    w.append(i)
    panel.append(w)
    return i
  }
  const music = row('musicVolume')
  const calm = row('reduceMotion')
  const low = new FakeElement('button')
  low.dataset.quality = 'low'
  panel.append(low)
  const told: string[] = []
  music.addEventListener('input', () => told.push(`music ${music.value}`))
  calm.addEventListener('change', () => told.push(`calm ${calm.checked}`))
  low.addEventListener('click', () => told.push('low'))
  const at = panel as unknown as ParentNode
  assert(turnKnob(at, 'musicVolume', 0.4) && turnKnob(at, 'reduceMotion', true) && turnKnob(at, 'quality', 'low') && turnKnob(at, 'musicOn', true))
  assert.deepEqual(told, ['music 0.4', 'calm true', 'low'])
  assert(!turnKnob(at, 'sfxVolume', 1), 'there is no such knob')
})

await test('a station that cannot be had says so, and the walk goes on', async () => {
  openPage()
  const c = makeCity()
  const log = console.error
  console.error = () => {}
  const broken = Object.fromEntries(IDS.map((id, i) => [id, i % 2 ? async () => { throw new Error('offline') } : async () => ({ open() { throw new Error('broken') } })])) as unknown as Record<StationId, Station>
  const deck = new Deck(c.port, broken)
  deck.update(1)
  for (const id of IDS) {
    deck.open(id)
    await settled()
    assert.equal(deck.station, null)
    assert(!c.s.held)
    assert.match(page.body.querySelector('.ebcs-say')!.textContent, /could not open/)
  }
  console.error = log
  deck.dispose()
})

// ---- sieges and bounties ----

function makeSiege(attackers: unknown[]) {
  class Match {
    o = { attackers, player: 'attacker', attacker: 'tide', defender: 'flame' }
    result: unknown = null
    stage = 'outer'
    scene = { squads: [{ id: 'a1', x: 0, z: 0, soldiers: 6 }] }
    inner: unknown = null
    events: unknown[] = []
    steps = 0
    step() { this.steps++ }
    command() { return { ok: true, squads: ['a1'] } }
  }
  return new Match()
}

await test('a siege: its plan, the player\'s word, its bounties, one payment, and the match as it was', () => {
  const army = [{ id: 'own' }]
  let m = makeSiege(army)
  const told: string[] = []
  let orders = 0
  let taken = 0
  let paid = 0
  let heard = 0
  let at: ReturnType<typeof makeSiege> | null = m
  const port: WatchPort = {
    siege: () => at as unknown as WatchedSiege | null,
    siegeBounties: () => ({ hear: () => (heard++, []), finish: (won) => [{ metric: 'sieges-won', n: won ? 1 : 0 }] }),
    counts: () => null, matchBounties: () => ({ step: () => [] }),
    report: (r) => r.filter((x) => x.n > 0).map(() => 'Win a siege'), say: (t) => void told.push(t),
  }
  const run = (): Run => ({
    attackers: army as never,
    orders: () => ({ outside: (_s, issue) => { orders++; issue({ command: 'regroup' } as never) }, inside: () => void orders++, takeOver: () => void taken++ }),
    settle: () => (paid++, 'Paid'),
  })
  const w = new SiegeWatch(port)
  w.expect(run())
  w.update(0.1)
  assert(w.watching)
  m.events.push({ from: 'walls', e: { type: 'breach' } })
  const live = m as unknown as WatchedSiege
  live.step(0.1)
  live.step(0.1) // (told twice before the game empties the list)
  assert.equal(heard, 1)
  m.events.length = 0
  m.events.push({ from: 'walls', e: { type: 'breach' } })
  live.step(0.4)
  assert.equal(heard, 2)
  assert.equal(m.steps, 3)
  assert(orders >= 2 && taken === 0, 'the plan took its own orders for the player\'s')
  live.command({ command: 'regroup' } as never)
  assert.equal(taken, 1)
  m.result = { winner: 'attacker' }
  w.update(0.1)
  live.step(0.1)
  at = null
  w.update(0.1)
  assert.equal(paid, 1)
  assert.match(told.shift()!, /^Your plan is under way/)
  assert.deepEqual(told, ['Paid. Bounty done: Win a siege. Collect it at the Bounty Board'])
  assert(!Object.hasOwn(m, 'step') && !Object.hasOwn(m, 'command'), 'the match was not given back')
  // played once more: a new match with the same army
  at = m = makeSiege(army)
  w.update(0.1)
  m.result = { winner: 'defender' }
  at = null
  w.update(0.1)
  assert.equal(paid, 2)
  // somebody else's
  at = m = makeSiege([])
  w.update(0.1)
  m.result = { winner: 'attacker' }
  w.dispose()
  assert.equal(paid, 2)
  assert(!w.watching && !Object.hasOwn(m, 'step'))
})

await test('a raid beaten off at the War Gate counts as a siege held, once, and only if it was seen to be fought', () => {
  const make = (phase: string) => ({ raid: { phase, raiders: [] as { kind: string; x: number; most: number }[] }, walls: { faction: 'tide' as const } })
  let at: ReturnType<typeof make> | null = make('wave')
  const got: string[][] = []
  const w = new SiegeWatch({
    siege: () => null, siegeBounties: () => ({ hear: () => [], finish: () => [] }), counts: () => null, matchBounties: () => ({ step: () => [] }),
    raid: () => at, foeOf: () => 'gale', say: () => undefined,
    report: (r) => (got.push(r.map((x) => `${x.metric} ${x.factions}`)), []),
  })
  w.update(0.1)
  // an engine beside the road is no champion
  at!.raid.raiders.push({ kind: 'ram', x: 17, most: 1e6 }, { kind: 'ram', x: 0, most: 1350 })
  w.update(0.1)
  at!.raid.phase = 'held'
  w.update(0.1)
  w.update(0.1)
  assert.deepEqual(got, [['sieges-won gale,tide', 'sieges-held gale,tide']])
  at = make('wave')
  at.raid.raiders.push({ kind: 'ram', x: 1, most: 1e6 })
  w.update(0.1)
  at.raid.raiders.length = 0
  at.raid.phase = 'held'
  w.update(0.1)
  assert.equal(got[1]?.[2], 'champions-felled gale,tide')
  // lost, over before it was seen, or left: nothing
  at = make('wave')
  w.update(0.1)
  at.raid.phase = 'lost'
  w.update(0.1)
  at = make('held')
  w.update(0.1)
  at = null
  w.update(0.1)
  assert.equal(got.length, 2)
})

await test('any match counts for the board, each from its own start', () => {
  let of = {}
  const starts: number[] = []
  let kills = 5
  const w = new SiegeWatch({
    siege: () => null, siegeBounties: () => ({ hear: () => [], finish: () => [] }),
    counts: () => ({ of, now: { hits: 0, rowOn: false, guards: 0, flips: 0, kills } }),
    matchBounties: (from) => (starts.push(from.kills), { step: (_dt, s) => (s.kills > from.kills ? [{ metric: 'kills', n: 1 }] : []) }),
    report: (r) => r.map((x) => x.metric), say: (t) => void said.push(t),
  })
  const said: string[] = []
  w.update(0.1)
  w.update(0.1)
  assert.equal(said.length, 0)
  kills = 6
  w.update(0.1)
  assert.equal(said.length, 1)
  of = {}
  kills = 0
  w.update(0.1)
  assert.deepEqual(starts, [5, 0])
})

// ---- the plugin ----

await test('the plugin: its shape, one mount, a mode change, and an unmount at any moment', async () => {
  assert.equal(plugin.id, 'city-stations')
  assert(plugin.label && plugin.mount && plugin.update && plugin.onModeChange)
  plugin.update!({}, 0.1) // (before it is mounted: nothing)
  plugin.onModeChange!(undefined, 'duel')
  const on = { started: 0, disposed: 0, closed: 0, dt: 0 }
  let context: (() => unknown) | null = null
  assert.equal(registered.id, 'city-stations') // (its folder's name)
  const p = createCityStations(async () => ({ startStations: (c) => {
    on.started++
    context = c
    return { update: (dt) => void (on.dt += dt), open() {}, close: () => void on.closed++, info: () => ({}) as never, dispose: () => void on.disposed++ }
  } }))
  const first = {}
  const off = p.mount!(first) as () => void
  assert.equal(p.mount!(first), off, 'mounted twice')
  await settled()
  assert.equal(on.started, 1)
  const now = { updateSettings() {} }
  p.update!(now, 0.5)
  assert.equal(on.dt, 0.5)
  assert.equal(context!(), now)
  p.onModeChange!(now, 'siege')
  assert.equal(on.closed, 1)
  off()
  off()
  assert.equal(on.disposed, 1)
  assert.equal(p.live, null)
  // unmounted while it loads, and mounted again at once
  const early = p.mount!({}) as () => void
  early()
  const again = p.mount!({}) as () => void
  await settled()
  assert.equal(on.started, 2)
  again()
  assert.equal(on.disposed, 2)
})

console.log(`city-stations: ${n} tests passed`)

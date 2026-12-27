// node --expose-gc --experimental-transform-types --disable-warning=ExperimentalWarning src/features/ov74-siege-campaign-map/ov74-siege-campaign-map.test.ts
import assert from 'node:assert/strict'
import { CAMPAIGN_KEY, MISSIONS, missionLock, type MissionId, type StarId, type Stars } from '../../bases/city-expansion/single-player-campaign/index.ts'
import type { FeatureContext } from '../types.ts'
import { standingOf, tally, wayOn } from './rules.ts'

const all: StarId[] = ['win', 'swift', 'spared']

// ---- where a siege leads ----
assert.deepEqual(standingOf({}).open, ['gale-outpost', 'tide-outpost', 'flame-outpost', 'stone-outpost'], 'four outposts to begin with')
let was = standingOf({})
let way = wayOn(was, { 'gale-outpost': ['win'] }, 'gale-outpost', true)
assert.deepEqual(way, { news: 'Now open: Whistling Keep.', label: 'Next stage', to: 'gale-keep' })

was = standingOf({ 'gale-outpost': ['win'] })
way = wayOn(was, { 'gale-outpost': ['win'], 'gale-keep': ['win'] }, 'gale-keep', true)
assert.match(way.news, /^Citadel of the Long Wind: win 8 more stars anywhere\.$/, 'what the land still asks')
assert.equal(way.to, 'tide-outpost', 'the easiest one left')

// one more star opens every citadel whose keep has fallen; the land that was just fought for goes first
const nine: Stars = { 'gale-outpost': all, 'gale-keep': all, 'tide-outpost': all }
const ten: Stars = { ...nine, 'tide-keep': ['win'] }
way = wayOn(standingOf(nine), ten, 'tide-keep', true)
assert.equal(way.news, 'Now open: Citadel of the Long Wind and Deepwell Citadel.')
assert.equal(way.to, 'tide-citadel')

way = wayOn(standingOf(ten), { ...ten, 'gale-citadel': ['win'] }, 'gale-citadel', true)
assert.equal(way.news, 'All of Highreed Passes is yours.')
const most = Object.fromEntries(MISSIONS.slice(0, -1).map((m) => [m.id, ['win']])) as Stars
way = wayOn(standingOf(most), { ...most, 'stone-citadel': ['win'] }, 'stone-citadel', true)
assert.equal(way.news, 'All four lands are yours.')
assert.equal(way.label, 'Campaign map', 'no stage is left, only stars')

assert.deepEqual(wayOn(was, was.stars, 'gale-keep', false), { news: '', label: 'Campaign map', to: 'gale-keep' }, 'lost: the same one again')
way = wayOn(was, was.stars, 'gale-outpost', true)
assert.equal(way.news, '', 'won once more: nothing is new')
assert.equal(wayOn(null, { 'gale-outpost': ['win'] }, 'gale-outpost', true).news, '', 'nobody looked before: nothing is called new')
assert.equal(wayOn(null, {}, null, true).to, 'gale-outpost')

// the whole campaign by the button alone: every stronghold once, none of them shut
let s: Stars = {}
let at: MissionId = 'gale-outpost'
const walked: MissionId[] = []
for (let i = 0; i < MISSIONS.length; i++) {
  assert.equal(missionLock(s, MISSIONS.find((m) => m.id === at)!), null, `${at} is open`)
  const before = standingOf(s)
  walked.push(at)
  s = { ...s, [at]: all }
  at = wayOn(before, s, at, true).to
}
assert.equal(new Set(walked).size, MISSIONS.length)
assert.equal(tally({}).text, '0/36')
assert.match(tally({}).spoken, /0 of 36 stars, 12 of 12 strongholds left/)
assert.match(tally(s).spoken, /36 of 36 stars, every star won/)
assert.match(tally({ ...s, 'gale-outpost': ['win'] }).spoken, /every stronghold taken/)

// ---- a page as small as it can be ----
const heard: string[] = []
const lists: Record<string, El[]> = { 'ebwg-root': [], 'ebga-gate': [], 'ebcf-card': [], 'ebct-veil': [] }
let over = false
class El {
  hidden = false
  textContent = ''
  innerHTML = ''
  type = ''
  className = ''
  readonly dataset: Record<string, string> = {}
  readonly attributes: Record<string, string> = {}
  readonly classList = { toggle() {}, add() {}, remove() {} }
  readonly parentElement = null
  readonly parts: Record<string, El> = {}
  readonly beside: El[] = []
  private readonly acts: (() => void)[] = []
  addEventListener(_t: string, f: () => void): void { this.acts.push(f) }
  click(): void { for (const f of this.acts) f() }
  setAttribute(k: string, v: string): void { this.attributes[k] = v }
  matches(q: string): boolean { return this.className === q.slice(1) }
  querySelector(q: string): El | null { return this.parts[q] ?? null }
  before(e: El): void { this.beside.push(e) }
  after(e: El): void { this.beside.push(e) }
  append(): void {}
  remove(): void {}
}
const store = new Map<string, string>()
Object.assign(globalThis, {
  localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
  window: { addEventListener: (t: string) => heard.push(`+${t}`), removeEventListener: (t: string) => heard.push(`-${t}`) },
})
const { default: stations } = await import('../city-stations/register.ts')
const { default: flow } = await import('../campaign-flow/register.ts')
const { CampaignDoors, LIVE } = await import('./live.ts')
const { EARLY } = await import('./page.ts')
Object.assign(globalThis, { document: { head: new El(), createElement: () => new El(), getElementsByClassName: (c: string) => lists[c], querySelector: () => (over ? new El() : null) } })

const opened: unknown[][] = []
let ready = true
Object.defineProperty(stations, 'live', { get: () => (ready ? { open: (...a: unknown[]) => opened.push(a) } : null) })
Object.defineProperty(flow, 'live', { get: () => ({ info: () => ({ mission: 'gale-outpost' }) }) })
let match: { result: { winner: string } | null } | null = null
const game = { mode: 'city', phase: 'menu', hook: () => match }
const doors = new CampaignDoors(game as unknown as FeatureContext)
const pressM = (): boolean => doors.key({ code: 'KeyM' } as KeyboardEvent)

// ---- at the War Gate ----
assert.equal(pressM(), false, 'no gate, no key')
const popup = new El()
popup.className = 'ebga-gate'
const notNow = (popup.parts['.ebga-x'] = popup.parts['.ebga-x,.ebwg-cancel:not(.ebcm-map)'] = new El())
let left = 0
notNow.addEventListener('click', () => { left++; lists['ebga-gate'] = [] })
lists['ebga-gate'].push(popup)
doors.update(0.016)
const door = notNow.beside[0]
assert.match(door.innerHTML, /0\/36/)
door.click()
assert.equal(left, 1, 'the gate is left by its own button')
assert.deepEqual(opened.pop(), ['campaign', undefined], 'nobody chosen: the next one, as the map has it')
popup.parts['.ebsr-pick[aria-pressed="true"]'] = Object.assign(new El(), { dataset: { pick: 'tide' } })
over = true
assert.equal(pressM(), false, 'another card over the gate has the keys')
over = false
assert.equal(pressM(), true)
assert.deepEqual(opened.pop(), ['campaign', 'tide-outpost'], 'the land chosen in the gate')
lists['ebga-gate'].length = 0
doors.update(0.016)
ready = false
lists['ebga-gate'].push(popup)
notNow.beside.length = 0
doors.update(0.016)
assert.equal(notNow.beside.length, 0, 'no stations, no button')
ready = true
lists['ebga-gate'].length = 0

// ---- after a siege ----
game.mode = 'siege'
game.phase = 'play'
doors.moved('siege')
match = { result: null }
for (let t = 0; t < 1.5; t += LIVE.look) doors.update(LIVE.look)
match.result = { winner: 'attacker' }
store.set(CAMPAIGN_KEY, JSON.stringify({ version: 1, stars: { 'gale-outpost': ['win'] } }))
const card = new El()
const stars = (card.parts['.ebcf-stars'] = new El())
const home = (card.parts['.ebcf-home'] = new El())
let homes = 0
home.addEventListener('click', () => void homes++)
lists['ebcf-card'].push(card)
doors.update(0.016)
assert.equal(stars.beside[0].textContent, 'Now open: Whistling Keep.')
const next = home.beside[0]
assert.equal(next.textContent, 'Next stage')
next.click()
assert.equal(homes, 0, 'a press still meant for the fight')
await new Promise((r) => setTimeout(r, EARLY + 30))
next.click()
assert.equal(homes, 1, 'the summary has its own way home')
lists['ebcf-card'].length = 0
match = null
game.mode = game.phase = 'menu'
doors.moved('menu')
doors.update(LIVE.look)
assert.equal(opened.length, 0, 'not before the player is home')
game.mode = 'base'
doors.moved('base')
doors.update(LIVE.look)
assert.deepEqual(opened, [['campaign', 'gale-keep']], 'home: the map, at the stage that has just opened')
for (let i = 0; i < 8; i++) doors.update(LIVE.look)
assert.equal(opened.length, 1, 'once')

// ---- a tick's garbage, in the walk, at the gate and in a siege ----
const { gc, process: node } = globalThis as unknown as { gc?: () => void; process: { memoryUsage(): { heapUsed: number } } }
if (gc) {
  const measure = (what: string): void => {
    let best = Infinity
    for (let k = 0; k < 6; k++) {
      gc()
      const from = node.memoryUsage().heapUsed
      for (let i = 0; i < 2000; i++) doors.update(1 / 60)
      best = Math.min(best, (node.memoryUsage().heapUsed - from) / 2000)
    }
    console.log(`${what}: ${best.toFixed(0)} bytes a tick`)
    assert.ok(best < 500, `${what}: ${best} bytes a tick`) // (the whole game's limit is 6,000)
  }
  game.mode = 'city'
  measure('on the walk')
  lists['ebga-gate'].push(popup)
  measure('at the gate')
  lists['ebga-gate'].length = 0
  game.mode = 'siege'
  match = { result: null }
  measure('in a siege')
}
doors.dispose()

// ---- the plugin ----
heard.length = 0
const { createCampaignMapDoors } = await import('./register.ts')
let made = 0
let gone = 0
let used = true
const plugin = createCampaignMapDoors(async () => (made++, { key: () => used, update() {}, moved() {}, dispose: () => void gone++ }))
const ctx = {} as FeatureContext
const off = plugin.mount!(ctx) as () => void
plugin.onModeChange!(ctx, 'menu')
plugin.onModeChange!(ctx, 'duel')
assert.equal(made, 0, 'nothing is loaded in the menu or a duel')
plugin.onModeChange!(ctx, 'city')
plugin.onModeChange!(ctx, 'siege')
assert.equal(made, 1, 'loaded once')
off()
await new Promise((r) => setTimeout(r))
assert.equal(gone, 1, 'a load nobody waits for is taken apart')
assert.deepEqual(heard, ['+keydown', '-keydown'])
used = false

console.log('ov74-siege-campaign-map: ok')

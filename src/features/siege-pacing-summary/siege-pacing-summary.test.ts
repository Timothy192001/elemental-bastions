// What is said of a siege's waves and when, the numbers on the end cards, whole sieges with the tempo laid over them, and the
// plugin as the game runs it on a small stand-in for the page: no write to the page and few bytes a frame, nothing left after.
// In the built game: lab/check.cjs.
// node --expose-gc --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-pacing-summary/siege-pacing-summary.test.ts
import assert from 'node:assert/strict'
import * as YUKA from 'yuka'
import type { FactionId } from '../../bases/core/index.ts'
import { stage2 } from '../../bases/integration/stage2/index.ts'
import { followersOf } from '../../bases/integration/stage3/followers.ts'
import { FACE } from '../../bases/integration/stage3/ground.ts'
import { Stage3, type SiegeMatch as Siege } from '../../bases/integration/stage3/index.ts'
import { SiegeMatch } from '../../bases/integration/stage3/match.ts'
import type { SiegeSide } from '../../bases/integration/stage3/types.ts'
import { generateAiBase } from '../../bases/matchmaking/ai-bases/index.ts'
import { INNER } from '../../bases/siege/inner/index.ts'
import { yukaSteering, type YukaLib } from '../../bases/siege/squads/index.ts'
import type { FeatureContext } from '../types.ts'
import { SiegePace } from './pace.ts'
import { EARLY, raidPage } from './page.ts'
import plugin from './register.ts'
import { STANDS, TEMPO, Toll, WaveStory, amount, raidFacts, siegeFacts, type Cue, type SiegeSeen } from './rules.ts'

/** Bytes a tick: the feature's own, on top of the siege's (the motion graph's limit is taken for it too). */
const BUDGET = 6000
const { gc, process: node } = globalThis as { gc?: () => void; process?: { memoryUsage(): { heapUsed: number } } }
const DT = 1 / 30

// ---- what is said, and when ----

type Mutable<T> = { -readonly [K in keyof T]: T[K] }
const PLACES = ['gate-court', 'plaza', 'barracks', 'forge', 'citadel']
const zones = (...taken: string[]) => ({ zones: PLACES.map((id) => ({ id, taken: taken.includes(id) })) })
const before = (): Mutable<SiegeSeen> => ({ phase: 'intro_cutscene', stage: 'closed', stage1Time: 0, stage2Time: 0, inner: null, result: null })

/** Everything said in the next `seconds`, with when. */
function hear(story: WaveStory, m: SiegeSeen, seconds: number): (Cue & { at: number })[] {
  const out: (Cue & { at: number })[] = []
  for (let t = 0; t < seconds; t += 0.1) {
    const cue = story.look(m, 0.1)
    if (cue) out.push({ ...cue, at: +t.toFixed(1) })
  }
  return out
}
const words = (list: readonly Cue[]): string[] => list.map((c) => `${c.kind}: ${c.title}, ${c.text}`)

{
  const story = new WaveStory('attack')
  const m = before()
  assert.deepEqual(hear(story, m, 8), [], 'nothing during the walk-up')
  Object.assign(m, { phase: 'stage1_outer_siege', stage: 'outer' })
  assert.deepEqual(words(hear(story, m, 9)), ['start: Wave 1 of 3, Break the wall'], 'once')
  Object.assign(m, { phase: 'breach_transition', stage: 'closed', stage1Time: 72.4 })
  assert.deepEqual(words(hear(story, m, 4)), ['clear: Wave 1 cleared, in 1:12'])
  Object.assign(m, { phase: 'stage2_inner_citadel', stage: 'inner', inner: zones() })
  assert.deepEqual(words(hear(story, m, 9)), ['start: Wave 2 of 3, Take the Plaza'])
  m.inner = zones('barracks')
  assert.deepEqual(hear(story, m, 3), [], 'other places are no wave')
  Object.assign(m, { stage2Time: 31, inner: zones('plaza') })
  const two = hear(story, m, 9)
  assert.deepEqual(words(two), ['clear: Wave 2 cleared, in 0:31', 'start: Wave 3 of 3, Storm the Citadel'])
  assert.ok(two[1].at >= STANDS.clear - 0.1 && two[1].at < STANDS.clear + 0.3, `the second when the first has gone (${two[1].at})`)
  Object.assign(m, { phase: 'results', stage: 'closed', stage2Time: 96, result: { winner: 'attacker' } })
  assert.deepEqual(words(hear(story, m, 9)), ['clear: Wave 3 cleared, in 1:05'])
}
{
  const story = new WaveStory('defend')
  const m = { ...before(), phase: 'stage1_outer_siege', stage: 'outer' } as Mutable<SiegeSeen>
  assert.deepEqual(words(hear(story, m, 2)), ['start: Wave 1 of 3, Hold the wall'])
  Object.assign(m, { phase: 'breach_transition', stage: 'closed', stage1Time: 80 })
  assert.deepEqual(words(hear(story, m, 4)), ['lost: The wall is lost, held for 1:20'], 'a defense has cleared nothing by that')
  Object.assign(m, { phase: 'stage2_inner_citadel', stage: 'inner', inner: zones() })
  assert.deepEqual(words(hear(story, m, 2)), ['start: Wave 2 of 3, Hold the Plaza'])
  Object.assign(m, { stage2Time: 20, inner: zones('plaza') })
  assert.deepEqual(words(hear(story, m, 1)), ['lost: The Plaza is lost, held for 0:20'])
  Object.assign(m, { phase: 'results', stage: 'closed', result: { winner: 'attacker' } })
  assert.deepEqual(hear(story, m, 5), [], 'a siege that is over begins no wave, and a loss is for the end card to tell')
}
{
  const story = new WaveStory('attack')
  const m = { ...before(), phase: 'stage2_inner_citadel', stage: 'inner', stage1Time: 60, stage2Time: 8, inner: zones() } as Mutable<SiegeSeen>
  hear(story, m, 2)
  Object.assign(m, { phase: 'results', stage: 'closed', result: { winner: 'attacker' } })
  assert.deepEqual(hear(story, m, 5).map((c) => c.title), ['Wave 3 cleared'], 'the core gone before the Plaza: that was all of them, as the end card says')
}
{
  const story = new WaveStory('defend')
  const m = { ...before(), phase: 'stage1_outer_siege', stage: 'outer' } as Mutable<SiegeSeen>
  hear(story, m, 2)
  Object.assign(m, { phase: 'results', stage: 'closed', result: { winner: 'defender' } })
  assert.deepEqual(words(hear(story, m, 5)), ['clear: Wave 1 held, The siege is broken'])
}

// ---- what it came to ----

const over = (winner: string): SiegeSeen => ({ ...before(), stage1Time: 72.4, stage2Time: 96, result: { winner } })
const values = (list: readonly { label: string; value: string }[]): string => list.map((f) => `${f.label} ${f.value}`).join(' | ')
assert.equal(values(siegeFacts('attack', over('attacker'), 3, 8449.6)), 'Damage dealt 8,450 | Waves cleared 3 of 3 | Time 2:48')
assert.equal(values(siegeFacts('attack', over('attacker'), 2, 0)), 'Damage dealt 0 | Waves cleared 3 of 3 | Time 2:48', 'the core was broken early: that is all of them')
assert.equal(siegeFacts('attack', over('defender'), 2, 1)[1].value, '1 of 3')
assert.equal(siegeFacts('attack', over('defender'), 1, 1)[1].value, '0 of 3')
assert.equal(siegeFacts('attack', over('defender'), 0, 1)[1].value, '0 of 3', 'given up before it began')
assert.deepEqual([1, 2, 3].map((wave) => siegeFacts('defend', over('defender'), wave, 1)[1].value), ['3 of 3', '2 of 3', '1 of 3'], 'the sooner it is broken, the better')
assert.equal(values(siegeFacts('defend', over('attacker'), 3, 1)), 'Damage dealt 1 | Waves held 0 of 3 | Time 2:48')
assert.deepEqual([amount(Number.NaN), amount(-3), amount(1234567)], ['0', '0', '1,234,567'])
assert.equal(values(raidFacts({ waves: 3, list: [{ seconds: 40.6, beaten: true }, { seconds: 61, beaten: false }] }, 5120)), 'Damage by all 5,120 | Waves cleared 1 of 3 | Time 1:41')

{
  const toll = new Toll()
  const men = [{ hp: 180, most: 180 }, { hp: 140, most: 140 }, { hp: 1350, most: 1350 }]
  const field = [...men]
  toll.look(field)
  men[0].hp = -35 // (a blow harder than was left of them)
  men[1].hp = 100
  toll.look(field)
  field.splice(0, 1) // (the dead are taken off the list)
  men[2].hp = 1000
  toll.look(field)
  assert.equal(toll.total, 180 + 40 + 350)
}

// ---- the tempo, over whole sieges ----

function siege(attacker: FactionId, defender: FactionId, seed: number, player: SiegeSide | null, trophies = 460): SiegeMatch {
  const base = generateAiBase(trophies, seed, defender)
  const army = generateAiBase(trophies, seed + 77, attacker)
  const m = new SiegeMatch({
    seed, attacker, defender, attackers: army.garrison, defenders: base.garrison, wallLevel: base.wallLevel, turretLevel: base.turretLevel,
    player, trophies: { attack: trophies, defend: trophies }, steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  m.begin()
  return m
}

/** Metres from a squad to where a gun reaches it, or to the wall. */
function toDanger(m: SiegeMatch, x: number, z: number): number {
  return Math.min(FACE - z, ...m.turrets.turrets.filter((t) => t.hp > 0).map((t) => Math.hypot(t.x - x, t.z - z) - t.range))
}

/** An attack that is told one thing: a Shield March. Where the shields went up, and when the first squad came within reach. */
function march(own: FactionId, foe: FactionId, tempo: boolean): { up: number[]; reached: number } {
  const m = siege(own, foe, 24, 'attacker')
  const pace = tempo ? new SiegePace(m) : null
  assert.ok(m.command({ command: 'shield-march' }).ok)
  const shielded = new Set<string>()
  const up: number[] = []
  for (let t = 0; t < 150 && !m.result; t += DT) {
    m.step(DT)
    pace?.step(DT)
    m.events.length = 0
    for (const b of m.bands.values()) {
      if (b.q.side !== 'attack' || !b.q.members.length) continue
      const { x, z } = b.proxy
      if (b.march.up && !shielded.has(b.id)) {
        shielded.add(b.id)
        up.push(toDanger(m, x, z))
      }
      if (toDanger(m, x, z) <= 0) return { up, reached: t }
    }
  }
  return { up, reached: Infinity }
}
{
  const far = TEMPO.wall + 1
  for (const [own, foe] of [['stone', 'flame'], ['tide', 'gale']] as const) {
    const was = march(own, foe, false)
    const now = march(own, foe, true)
    assert.ok(Math.max(...was.up) > 30, `without it they go up in the empty field (${was.up.map(Math.round)})`)
    assert.ok(now.up.length >= 2 && now.up.every((d) => d <= far), `with it where something can hit them (${now.up.map(Math.round)})`)
    assert.ok(now.up.some((d) => d > 0), 'and before it does')
    assert.ok(now.reached < was.reached - 8, `${own}: there after ${now.reached.toFixed(0)} s, not ${was.reached.toFixed(0)}`)
  }
}
{
  // a squad from the reserve keeps to it as well, and what was laid over is taken off again
  const m = siege('stone', 'flame', 24, 'attacker')
  const pace = new SiegePace(m)
  const band = [...m.bands.values()].find((b) => b.q.side === 'attack')!
  const camp = band.proxy.z
  assert.equal(band.march.raise(0, camp, 0, 6), false, 'far off: not yet')
  const late = { ...band, id: 'late', march: Object.create(band.march) as typeof band.march }
  late.march.raise = () => true
  m.bands.set('late', late)
  assert.equal(late.march.raise(0, camp, 0, 6), true)
  pace.step(DT)
  assert.equal(late.march.raise(0, camp, 0, 6), false)
  assert.equal(late.march.raise(0, FACE - TEMPO.wall + 1, 0, 6), true, 'before the wall in any case')
  pace.dispose()
  assert.equal(late.march.raise(0, camp, 0, 6), true)
  assert.equal(band.march.raise(0, camp, 0, 6), true)
}
{
  // each wave inside begins with fresh men on the other side, none are added, and the rest of a wave is as it was
  const inside = (player: SiegeSide | null) => ({ o: { player }, stage: 'inner', bands: new Map(), turrets: { turrets: [] }, inner: { ...zones(), relief: 4, reserve: 12, reliefWait: 25, reserveWait: 15 } })
  const fresh = (player: SiegeSide | null): number[] => {
    const m = inside(player)
    const pace = new SiegePace(m as unknown as Siege)
    pace.step(DT)
    const two = [m.inner.reliefWait, m.inner.reserveWait]
    Object.assign(m.inner, { reliefWait: 25, reserveWait: 15 })
    pace.step(DT)
    assert.deepEqual([m.inner.reliefWait, m.inner.reserveWait], [25, 15], 'once a wave')
    m.inner.zones[1].taken = true
    pace.step(DT)
    assert.deepEqual([m.inner.relief, m.inner.reserve], [4, 12])
    return [...two, m.inner.reliefWait, m.inner.reserveWait]
  }
  const [r2, r3] = TEMPO.relief
  const [a2, a3] = TEMPO.reserve
  assert.deepEqual(fresh('attacker'), [r2, 15, r3, 15], 'an attack meets the garrison\u2019s')
  assert.deepEqual(fresh('defender'), [25, a2, 25, a3], 'a defense the enemy\u2019s')
  assert.ok(r3 < r2 && r2 < INNER.relief.every && a3 < a2 && a2 <= INNER.reserve.first, 'each wave sooner than the one before')
}
{
  // a siege from end to end: every wave said once, in order, and what the end card says of it is what was seen
  const m = siege('flame', 'gale', 24, null)
  const pace = new SiegePace(m)
  const story = new WaveStory('attack')
  const heard: Cue[] = []
  for (let t = 0; t < 600 && !m.result; t += DT) {
    m.step(DT)
    pace.step(DT)
    m.events.length = 0
    const cue = story.look(m, DT)
    if (cue) heard.push(cue)
  }
  assert.equal(m.inner?.zones[1].id, 'plaza')
  const last = story.look(m, DT)
  if (last) heard.push(last)
  assert.equal(m.result?.winner, 'attacker')
  assert.deepEqual(heard.map((c) => c.title), ['Wave 1 of 3', 'Wave 1 cleared', 'Wave 2 of 3', 'Wave 2 cleared', 'Wave 3 of 3', 'Wave 3 cleared'])
  assert.equal(siegeFacts('attack', m, story.wave, 0)[1].value, '3 of 3')
}

// ---- a small page ----

/** Every change to the page, by anybody. */
let writes = 0
type Heard = (e: { preventDefault(): void; stopImmediatePropagation(): void }) => void

class El {
  id = ''
  type = ''
  hidden = false
  readonly tag: string
  readonly marks = new Map<string, string>()
  readonly heard = new Map<string, Heard[]>()
  kids: (El | string)[] = []
  parent: El | null = null
  constructor(tag: string, className = '', ...kids: (El | string)[]) {
    this.tag = tag
    this.className = className
    this.append(...kids)
  }
  readonly dataset = new Proxy({} as Record<string, string>, { set: (_o, k, v) => (this.setAttribute(`data-${String(k)}`, v), true) })
  get className(): string { return this.marks.get('class') ?? '' }
  set className(v: string) { this.setAttribute('class', v) }
  get textContent(): string { return this.kids.map((k) => (typeof k === 'string' ? k : k.textContent)).join('') }
  set textContent(v: string) { this.put(this.kids.length, [v], true) }
  setAttribute(k: string, v: string): void { writes++; this.marks.set(k, v) }
  toggleAttribute(k: string, on: boolean): void { writes++; if (on) this.marks.set(k, ''); else this.marks.delete(k) }
  private put(at: number, kids: (El | string)[], clear = false): void {
    writes++
    if (clear) this.kids = []
    for (const k of kids) if (k instanceof El) { k.parent?.kids.splice(k.parent.kids.indexOf(k), 1); k.parent = this }
    this.kids.splice(at, 0, ...kids)
  }
  append(...kids: (El | string)[]): void { if (kids.length) this.put(this.kids.length, kids) }
  prepend(...kids: (El | string)[]): void { this.put(0, kids) }
  after(...kids: (El | string)[]): void { this.parent!.put(this.parent!.kids.indexOf(this) + 1, kids) }
  remove(): void { writes++; this.parent?.kids.splice(this.parent.kids.indexOf(this), 1); this.parent = null }
  all(): El[] { return this.kids.flatMap((k) => (k instanceof El ? [k, ...k.all()] : [])) }
  /** `.a>b`: the few forms the plugin asks for. */
  querySelectorAll(sel: string): El[] {
    const [up, own] = sel.includes('>') ? sel.split('>') : ['', sel]
    const is = (e: El, s: string): boolean => s.startsWith('.') ? e.className.split(' ').includes(s.slice(1)) : s.startsWith('[') ? e.marks.get(s.slice(1, s.indexOf('='))) === s.slice(s.indexOf('=') + 1, -1) : e.tag === s
    return this.all().filter((e) => is(e, own) && (!up || (up === ':scope' ? e.parent === this : !!e.parent && is(e.parent, up))))
  }
  querySelector(sel: string): El | null { return this.querySelectorAll(sel)[0] ?? null }
  addEventListener(type: string, fn: Heard): void { this.heard.set(type, [...(this.heard.get(type) ?? []), fn]) }
  removeEventListener(type: string, fn: Heard): void { this.heard.set(type, (this.heard.get(type) ?? []).filter((f) => f !== fn)) }
  /** Says it to this one; true: somebody stopped it. */
  tell(type: string): boolean {
    let stopped = false
    for (const fn of this.heard.get(type) ?? []) fn({ preventDefault() {}, stopImmediatePropagation() { stopped = true } })
    return stopped
  }
  click(): void { this.tell('click') }
  focus(): void { focused = this }
  get buttons(): string[] { return this.all().filter((e) => e.tag === 'button' && !e.hidden).map((e) => e.textContent) }
}
let focused: El | null = null
const el = (tag: string, id: string, ...kids: (El | string)[]): El => Object.assign(new El(tag, '', ...kids), { id })
const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms))

const [rematch, resetup, rechoose] = [el('button', 'rematch', 'Play again'), el('button', 'resetup', 'Change setup'), el('button', 'rechoose', 'Back to base')]
const sheet = new El('div', 'sheet', el('p', 'endkicker'), el('h2', 'endtitle'), el('p', 'endbody'), el('p', 'ebst-end'), new El('div', 'row', rematch, resetup, rechoose))
const end = el('section', 'end', sheet)
const head = new El('head')
const body = new El('body', '', end)
const doc = {
  head, body,
  createElement: (tag: string) => new El(tag),
  getElementById: (id: string) => body.all().find((e) => e.id === id) ?? null,
  getElementsByClassName: (c: string) => ({ get length() { return body.querySelectorAll(`.${c}`).length }, get 0() { return body.querySelector(`.${c}`) } }),
  querySelector: (s: string) => body.querySelector(s),
}
/** As the game leaves the end screen of a base siege. */
const siegeEnds = (): void => {
  rematch.hidden = resetup.hidden = true
  rechoose.textContent = 'Back to base'
}

// ---- the plugin's doors, a frame, and the end cards ----

const g = globalThis as Record<string, unknown>
const had = g.document
const { again, info } = stage2
const kind = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(stage2) as object, 'kind') ?? Object.getOwnPropertyDescriptor(stage2, 'kind')!
const foe = Object.getOwnPropertyDescriptor(Stage3.prototype, 'foe')!
try {
  g.document = doc
  const asked: string[] = []
  const what = { kind: 'siege' }
  const fight = { state: 'over', what }
  const own = (): void => void asked.push(what.kind)
  const named = { name: 'Wave 3 \u00b7 Tide Warden', hp: 1, maxHp: 1, el: 'water' }
  const bar = { configurable: true, get: () => ({ ...named }) }
  stage2.again = own
  stage2.info = (() => ({ fight })) as unknown as typeof info
  Object.defineProperty(stage2, 'kind', { configurable: true, get: () => 'siege' })
  Object.defineProperty(Stage3.prototype, 'foe', bar)
  const nameNow = (): string => (Stage3.prototype.foe as { name: string }).name
  const stats = { damage: 8449.6 }
  const ctx = { mode: 'siege', phase: 'intro', hook: (name: string) => (name === 'flow' ? { stats } : null) } as unknown as FeatureContext & { mode: string; phase: string }
  const frame = (dt = DT): void => plugin.update!(ctx, dt)
  const off = plugin.mount!(ctx) as () => void

  stage2.again()
  assert.deepEqual([asked.pop(), what.kind], ['arena', 'siege'], 'a siege that is over may be fought again, and stays a siege')
  fight.state = 'running'
  stage2.again()
  assert.equal(asked.pop(), 'siege', 'one that is still on is left alone')
  assert.equal(nameNow(), 'Tide Warden')
  named.name = 'Stone Colossus'
  assert.equal(nameNow(), 'Stone Colossus')

  const m = siege('stone', 'flame', 24, 'attacker')
  const [pace] = followersOf(m as unknown as Siege)
  assert.ok(pace instanceof SiegePace)
  assert.ok(m.command({ command: 'shield-march' }).ok)
  for (let i = 0; i < 900; i++) m.step(DT)

  // the first wave is said, and the line goes by itself
  ctx.phase = 'play'
  frame()
  const line = body.querySelector('.ebps-wave')!
  assert.deepEqual([line.textContent, line.marks.get('data-kind'), line.marks.get('role')], ['Wave 1 of 3Break the wall', 'start', 'status'])
  assert.deepEqual(body.querySelectorAll('.ebps-wave>button'), [])
  line.tell('animationend')
  assert.equal(body.querySelector('.ebps-wave'), null)

  // a siege that stands before the wall: not one write to the page, and next to nothing for the collector
  const band = [...m.bands.values()].find((b) => b.q.side === 'attack' && b.q.members.length)!
  const men = Array.from({ length: 40 }, () => ({ hp: 100, most: 140 }))
  const toll = new Toll()
  const run = (n: number): void => {
    for (let i = 0; i < n; i++) {
      pace.step(DT)
      band.march.raise(0, -140, 0, 6)
      frame()
      toll.look(men)
    }
  }
  run(3000)
  gc?.()
  const from = node!.memoryUsage().heapUsed
  writes = 0
  run(3000)
  const bytes = (node!.memoryUsage().heapUsed - from) / 3000
  assert.equal(writes, 0, 'a frame writes nothing')
  if (gc) assert.ok(bytes < BUDGET / 10, `${bytes.toFixed(0)} bytes a tick`)
  console.log(`a tick: ${bytes.toFixed(0)} bytes (limit ${BUDGET})`)

  // the end: three numbers under the title, two ways on, nothing that was still meant for the fight
  m.inner ??= { zones: zones().zones } as unknown as SiegeMatch['inner']
  Object.assign(m, { stage1Time: 72.4, stage2Time: 96, result: { winner: 'attacker', reason: 'core-destroyed' } })
  ctx.phase = 'ending'
  frame()
  assert.equal(body.querySelector('.ebps-wave')?.textContent.startsWith('Wave 3 cleared'), true)
  siegeEnds()
  ctx.phase = 'ended'
  frame()
  assert.equal(body.querySelector('.ebps-wave'), null)
  const facts = (): string[] => body.querySelectorAll('.ebps-facts>li').map((e) => e.textContent)
  assert.deepEqual(facts(), ['8,450Damage dealt', '3 of 3Waves cleared', '2:48Time'])
  assert.equal(sheet.kids.indexOf(body.querySelector('.ebps-facts')!), 3, 'right under what happened, before what it paid')
  assert.deepEqual(end.buttons, ['Rematch', 'Return to Base'])
  assert.equal(focused, rechoose)
  assert.equal(end.tell('click'), true, 'a press that was meant for the fight')
  await wait(EARLY + 20)
  assert.equal(end.tell('click'), false)
  writes = 0
  for (let i = 0; i < 200; i++) frame()
  assert.equal(writes, 0)

  // the campaign's summary, a moment later
  let pressed = 0
  rematch.addEventListener('click', () => void pressed++)
  const home = new El('button', 'ebcf-home', 'Return to your city (12)')
  const card = new El('div', 'ebcf-card', new El('dl', 'ebcf-facts', new El('div', '', new El('dt', '', 'Time'), new El('dd', '', '2:48'))), new El('div', 'ebcf-acts', home, new El('button', '', 'Full report')))
  body.append(card)
  frame()
  assert.deepEqual(card.querySelectorAll('dt').map((e) => e.textContent), ['Damage dealt', 'Waves cleared', 'Time'])
  assert.deepEqual(card.buttons, ['Return to your city (12)', 'Rematch', 'Full report'])
  const second = card.querySelectorAll('button')[1]
  second.click()
  assert.equal(pressed, 0)
  await wait(EARLY + 20)
  second.click()
  assert.equal(pressed, 1)
  card.remove()

  // again: the page is as it was, and the next siege is told from its first wave
  ctx.phase = 'intro'
  frame()
  assert.deepEqual([facts(), rematch.textContent, end.heard.get('click')], [[], 'Play again', []])
  const next = siege('stone', 'flame', 25, 'attacker')
  followersOf(next as unknown as Siege)
  ctx.phase = 'play'
  frame()
  assert.equal(body.querySelector('.ebps-wave')?.textContent, 'Wave 1 of 3Break the wall')
  // left through the pause menu
  ctx.mode = 'menu'
  plugin.onModeChange!(ctx, 'menu')
  assert.equal(body.querySelector('.ebps-wave'), null)

  // the raid's scorecard
  const raidCard = new El('div', '', new El('h3', '', 'The gate held'), new El('p', '', 'One.'), new El('p', '', 'Two.'), new El('section', 'ebvs-score'), new El('footer', '', new El('button', '', 'Replay'), new El('button', '', 'Return to City')))
  raidCard.querySelectorAll('button').forEach((b, i) => { b.dataset.end = ['again', 'leave'][i] })
  raidPage(raidCard as unknown as Element, raidFacts({ waves: 3, list: [{ seconds: 40.6, beaten: true }] }, 5120))
  assert.deepEqual(raidCard.kids.map((k) => (k as El).className || (k as El).tag), ['h3', 'p', 'p', 'ebps-facts', 'ebvs-score', 'footer'])
  assert.deepEqual(raidCard.buttons, ['Rematch', 'Return to Base'])

  off()
  assert.deepEqual([stage2.again === own, nameNow(), head.kids.length, followersOf(m as unknown as Siege).length], [true, 'Stone Colossus', 0, 0], 'nothing is left')
  assert.equal(Object.getOwnPropertyDescriptor(Stage3.prototype, 'foe')?.get, bar.get)
} finally {
  Object.assign(stage2, { again, info })
  Object.defineProperty(stage2, 'kind', kind)
  Object.defineProperty(Stage3.prototype, 'foe', foe)
  g.document = had
}

console.log('siege-pacing-summary: ok')

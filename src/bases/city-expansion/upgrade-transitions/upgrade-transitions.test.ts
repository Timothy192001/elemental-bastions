// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/upgrade-transitions/upgrade-transitions.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../core/index.ts'
import { BUILDING_IDS, MAX_LEVEL, getBuildingStats } from '../../economy/upgrades/index.ts'
import { FANFARE_GAP } from './fanfare.ts'
import { CityUpgradeSequence, ScaffoldingEffect, bannerText, cityNews, siteOf, type BannerText, type CityUpgradeOptions, type DustCards, type UpgradeRequest, type UpgradeSite, type UpgradeToast } from './index.ts'
import { BEATS, BUDGET, CAPACITY, QUICK, SCAFFOLD, SECONDS, partUp, planSite, poseBlock, remaining, siteTimes, standing, type EffectTier } from './plan.ts'
import { bannerSeconds } from './upgradeBannerToast.ts'

const near = (a: number, b: number, by: number, what: string): void => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} and ${b}`)

// ---- the words ----

const city = bannerText({ kind: 'city', level: 2, unlocked: ['Outer Market District'], soldiers: 15 })
assert.equal(city.line, 'City Expanded to Level 2 — Outer Market District & +15 Soldiers Unlocked')
assert.equal(city.title, 'City Expanded to Level 2')
assert.equal(bannerText({ kind: 'city', level: 3 }).line, 'City Expanded to Level 3')
assert.equal(bannerText({ kind: 'city', level: 5, unlocked: ['A', 'B', 'C'], soldiers: 1480 }).detail, 'A, B, C & +1,480 Soldiers Unlocked')
assert.equal(bannerText({ kind: 'city', level: 5, unlocked: ['A', 'B', 'C', 'D', 'E'] }).detail, 'A, B & 3 More Unlocked')
assert.equal(bannerText({ kind: 'walls', tier: 2, unlocked: ['Stone Gatehouse'] }).line, 'City Walls Raised to Tier 2 — Stone Gatehouse Unlocked')
assert.equal(bannerText({ kind: 'building', id: 'training-ground', from: 1, to: 2 }).line, 'Training Ground Upgraded to Level 2 — +10 Soldiers & +15% Training Speed')
// what is promised is what the rules give
const hp = getBuildingStats('outer-walls', 4).hp - getBuildingStats('outer-walls', 3).hp
assert.ok(bannerText({ kind: 'building', id: 'outer-walls', from: 3, to: 4 }).detail.startsWith(`+${hp} Wall Health`))
for (const id of BUILDING_IDS)
  for (let to = 2; to <= MAX_LEVEL; to++) {
    const t = bannerText({ kind: 'building', id, from: to - 1, to })
    assert.ok(t.detail && !/NaN|undefined|\+0/.test(t.line), t.line)
  }
assert.deepEqual(cityNews({
  toTier: 5,
  unlocked: [{ name: 'Capital Wall', category: 'defence' }, { name: 'Outer West District', category: 'district' }, { name: 'Odd' }, { name: 'Great Landmark', category: 'landmark' }],
  stats: { garrison: { change: 1480 } },
}), { kind: 'city', level: 5, unlocked: ['Great Landmark', 'Outer West District', 'Capital Wall', 'Odd'], soldiers: 1480 })
assert.ok(bannerSeconds(city) > 3 && bannerSeconds(city) <= 6)

// ---- the plan ----

const boxes = [{ width: 9, depth: 7, height: 6 }, { width: 80, depth: 3, height: 12 }, { width: 2, depth: 2, height: 1.5 }, { width: 60, depth: 60, height: 30 }, { width: 0, depth: NaN, height: -3 }]
for (const tier of ['low', 'medium', 'high'] as EffectTier[])
  for (let n = 1; n <= BUDGET[tier].sites; n++) {
    const most = { poles: 0, planks: 0, blocks: 0 }
    for (const [i, box] of boxes.entries()) {
      const p = planSite(box, tier, n, 5 + i)
      assert.deepEqual(p, planSite(box, tier, n, 5 + i), 'one seed, one plan')
      for (const k of ['poles', 'planks', 'blocks'] as const) most[k] = Math.max(most[k], p[k].length)
      assert.ok(p.poles.length && p.planks.length && p.blocks.length)
      const w = p.box.width / 2, d = p.box.depth / 2
      for (const q of p.poles) {
        assert.ok([q.ax, q.ay, q.az, q.bx, q.by, q.bz].every(Number.isFinite))
        assert.ok(Math.max(Math.abs(q.ax) - w, Math.abs(q.az) - d) > 0, 'no pole stands in the building')
        assert.ok(q.by <= p.box.height + SCAFFOLD.over + 0.4)
      }
      for (const q of p.blocks) {
        assert.ok(q.at >= 0 && q.land <= 1 && q.y > 0 && q.y < p.box.height)
        assert.ok(q.pileZ - q.deep / 2 > d + SCAFFOLD.out, 'the pile is outside the scaffolding')
        const o = { x: 0, y: 0, z: 0, yaw: 0, tumble: 0, scale: 0 }
        assert.equal(poseBlock(q, 0, o).scale, 0)
        const rise = (r: number): number => BEATS.swap + (BEATS.topped - BEATS.swap) * r
        near(poseBlock(q, rise(q.at), o).scale, 1, 0.01, 'whole on its pile when it is taken')
        assert.ok(q.waits < q.at)
        if (q.waits >= 0) assert.equal(poseBlock(q, rise(q.waits), o).scale, 0, 'not there before the one before it has gone')
        assert.ok(q.pileY < 3 * q.high)
        poseBlock(q, rise(q.land), o)
        near(Math.hypot(o.x - q.x, o.y - q.y, o.z - q.z), 0, 1e-6, 'and laid in time')
        assert.equal(poseBlock(q, 1, o).scale, 0, 'nothing is left')
      }
    }
    for (const k of ['poles', 'planks', 'blocks'] as const) assert.ok(most[k] * n <= CAPACITY[k], `${tier} ${n}: ${most[k] * n} ${k}`)
  }

for (const at of [0, 0.5, 1]) {
  assert.equal(partUp(at, 0).up, 0)
  near(partUp(at, BEATS.scaffolded).up, 1, 0.01, 'up in time')
  near(partUp(at, BEATS.strike).up, 1, 0.01, 'and whole until it is struck')
  near(partUp(at, 1).up, 0, 1e-9, 'gone at the end')
}
let last = 0
for (let t = 0; t <= 1; t += 0.01) {
  assert.ok(standing(t) >= last - 1e-9 && standing(t) <= 1, 'the building only rises')
  assert.ok(standing(t) <= 1e-9 || remaining(t) <= 1e-9, 'never the old and the new at once')
  last = standing(t)
}
assert.equal(standing(BEATS.topped), 1)
assert.deepEqual(siteTimes(1, 3), { starts: [0], each: 3 })
const four = siteTimes(4, 4)
near(four.starts[3] + four.each, 4, 1e-9, 'the last ends with the time')

// ---- the effect ----

function building(h: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(8, h, 6).translate(0, h / 2, 0))
  m.position.set(3, 2, -4)
  return m
}
let cardsMade = 0
const card = (...a: unknown[]): void => {
  cardsMade++
  assert.ok(a.every(Number.isFinite), 'cards are whole numbers of something')
}
const cards = { count: (n: number) => Math.round(n), smoke: card, flame: card, wisp: card, coil: card } as unknown as DustCards

for (const faction of FACTION_IDS) {
  const scene = new THREE.Scene()
  const effect = new ScaffoldingEffect(scene, { ground: () => 2, cards })
  const before = building(4), after = building(7)
  after.matrixAutoUpdate = false
  after.updateMatrix()
  const site = siteOf(after, { before, after })
  assert.deepEqual([site.x, site.y, site.z, site.width, site.depth, site.height], [3, 2, -4, 8, 6, 7])
  const growing = effect.begin([site], faction, 3)
  near(growing, 3 * (BEATS.topped - BEATS.swap), 1e-9, 'time to grow')
  assert.ok(before.visible && !after.visible)
  const said: string[] = []
  const made = cardsMade
  for (let t = 0; t < 3.2; t += 1 / 60) {
    const e = effect.update(1 / 60)
    for (const k of ['swapped', 'topped', 'done'] as const) if (e[k]) said.push(k)
    if (said.length === 1) assert.ok(after.visible && !before.visible)
    if (e.topped) near(after.position.y, 2, 1e-9, 'it stands when the last stone is laid')
    assert.equal(after.matrix.elements[13], after.position.y)
  }
  assert.ok(cardsMade > made + 80, 'dust')
  assert.deepEqual(said, ['swapped', 'topped', 'done'])
  assert.ok(!effect.busy && !before.visible && after.visible)
  assert.deepEqual([before.position.y, after.position.y], [2, 2])
  assert.deepEqual(effect.info(), { sites: 0, poles: 0, planks: 0, blocks: 0 })
  effect.dispose()
  assert.equal(scene.children.length, 0)
}

{ // more sites than the tier works on: the others are changed over; one building may be both old and new
  const effect = new ScaffoldingEffect(new THREE.Scene(), { tier: 'low', cards: null })
  const sites: UpgradeSite[] = Array.from({ length: 6 }, (_, i) => ({ x: i * 20, z: 0, width: 8, depth: 6, height: 5, before: building(3), after: building(5) }))
  sites[0].after = sites[0].before
  effect.begin(sites, 'gale', 4)
  assert.equal(effect.info().sites, BUDGET.low.sites)
  assert.ok(sites[0].after!.visible, 'it does not blink away')
  assert.ok(sites[5].after!.visible && !sites[5].before!.visible)
  assert.ok(!sites[1].after!.visible)
  effect.update(1)
  effect.finish()
  for (const s of sites) assert.ok(s.after!.visible && s.after!.position.y === 2)
}

// ---- the sequence ----

function make(over: Partial<CityUpgradeOptions> = {}): { seq: CityUpgradeSequence; log: string[]; run: (s: number) => void } {
  const log: string[] = []
  const toast: UpgradeToast = {
    working: (t) => void log.push(`work ${t}`), show: (t: BannerText) => void log.push(`banner ${t.title}`), rest: () => {}, update: () => {}, dispose: () => void log.push('gone'),
  }
  const seq = new CityUpgradeSequence({
    faction: 'stone', scene: new THREE.Scene(), cards: null, toast,
    audio: { event: (k) => void log.push(k), element: (k) => void log.push(`el ${k}`), siege: (k) => void log.push(`siege ${k}`) }, ...over,
  })
  return { seq, log, run: (s) => { for (let t = 0; t < s - 1e-9; t += 1 / 60) seq.update(1 / 60) } }
}
const request = (log: string[], over: Partial<UpgradeRequest> = {}): UpgradeRequest => ({
  news: { kind: 'building', id: 'blacksmith', from: 1, to: 2 },
  sites: [{ x: 0, z: 0, width: 8, depth: 6, height: 5 }],
  onSwap: (s) => void log.push(`swap ${s > 0 ? 'grow' : 'now'}`), onDone: (s) => void log.push(s ? 'skipped' : 'done'), ...over,
})
const SMITH = 'banner Blacksmith Upgraded to Level 2'
const times = (log: string[], what: string): number => log.filter((l) => l === what).length

{ // from start to end
  const { seq, log, run } = make()
  seq.play(request(log))
  assert.ok(seq.playing)
  run(SECONDS.building + 0.5)
  assert.ok(!seq.playing)
  assert.deepEqual(log, ['work Building: Blacksmith', 'siege creak', 'siege creak', 'el groan', 'swap grow', 'siege grind', SMITH, 'el quake', 'drums', 'conch', 'done'])
}
{ // skipped at any moment: everything has happened, once, in that very call
  for (const at of [0, 0.3, 1, 1.9, 2.4]) {
    const { seq, log, run } = make()
    const after = building(5)
    seq.play(request(log, { sites: [siteOf(after, { after })] }))
    run(at)
    seq.skip()
    assert.ok(!seq.playing && after.visible && after.position.y === 2)
    assert.equal(log.filter((l) => l.startsWith('swap')).length, 1)
    assert.equal(times(log, SMITH), 1)
    assert.equal(log[log.length - 1], 'skipped')
    seq.skip()
    const n = log.length
    run(4)
    assert.ok(log.slice(n).every((l) => l === 'conch'), 'only the horn still sounds')
    assert.equal(times(log, 'conch'), 1)
  }
}
{ // upgrades bought one after the other: none waits, each is told, the horn does not pile up
  const { seq, log, run } = make()
  for (let i = 0; i < 10; i++) {
    seq.play(request(log))
    run(0.2)
  }
  assert.equal(times(log, SMITH), 9)
  assert.equal(times(log, 'skipped'), 9)
  run(SECONDS.building * QUICK)
  assert.ok(!seq.playing, 'the last was a quick one')
  assert.equal(times(log, 'drums'), 1)
  assert.equal(seq.nextPace(), 'quick')
  run(12)
  assert.equal(seq.nextPace(), 'full')
  seq.play(request(log), 'instant')
  assert.equal(times(log, 'drums'), 2, `again after ${FANFARE_GAP} s`)
}
{ // at once: by wish, with Reduce Motion, with nothing to build on, with no scene
  for (const over of [{ pace: () => 'instant' as const }, { reduceMotion: () => true }, { scene: undefined }, {}]) {
    const { seq, log } = make(over)
    const before = building(3), after = building(5)
    seq.play(request(log, { sites: Object.keys(over).length ? [siteOf(after, { before, after })] : [] }))
    assert.ok(!seq.playing)
    assert.deepEqual(log.slice(0, 1), [SMITH])
    assert.deepEqual(log.slice(-2), ['swap now', 'done'])
    if ('pace' in over) assert.ok(!before.visible && after.visible)
  }
}
{ // a host that skips, or buys the next, from its own callbacks
  const { seq, log, run } = make()
  seq.play(request(log, { onSwap: () => seq.skip() }))
  run(4)
  assert.equal(times(log, SMITH), 1)
  assert.equal(times(log, 'skipped'), 1)
  seq.play(request(log, { onDone: () => seq.play(request(log, { news: { kind: 'city', level: 2 } })) }))
  run(8)
  assert.equal(times(log, 'banner City Expanded to Level 2'), 1)
  assert.ok(!seq.playing)
}
{ // the host's own fanfare, and leaving in the middle
  const heard: string[] = []
  const { seq, log, run } = make({ onFanfare: (f, k) => void heard.push(`${f} ${k}`) })
  const after = building(5)
  seq.play(request(log))
  run(4)
  assert.deepEqual(heard, ['stone building'])
  assert.equal(times(log, 'drums'), 0)
  seq.play(request(log, { sites: [siteOf(after, { after })] }))
  run(0.5)
  seq.dispose()
  assert.ok(after.visible && after.position.y === 2)
  assert.equal(log[log.length - 1], 'gone')
}

console.log('upgrade transitions: ok')

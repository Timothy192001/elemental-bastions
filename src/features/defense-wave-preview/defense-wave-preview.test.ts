// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/defense-wave-preview/defense-wave-preview.test.ts
import assert from 'node:assert/strict'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { SOLDIER_ORDERS } from '../../bases/city-expansion/wall-defense/soldierOrders.ts'
import { RAID, Raid, type RaidHost } from '../../bases/integration/city-defense/raid.ts'
import type { FeatureContext } from '../types.ts'
import { FOES, advise, coming, forecast } from './forecast.ts'
import { PATIENCE, createWavePreview } from './register.ts'
import { SHOWN, plan, type Report } from './report.ts'
import { siblings } from './siblings.ts'

// ---- what is said is what comes ----
{
  const quiet: RaidHost = { onGate: () => undefined, onPot: () => undefined, targets: () => [], field: () => [], onMan: () => undefined }
  const raid = new Raid(quiet, 1)
  const waves = forecast()
  assert.equal(waves.length, RAID.waves)
  for (const [i, w] of waves.entries()) {
    const seen = new Map<number, string>()
    raid.sound()
    raid.update(0.1)
    assert.equal(raid.wave, i + 1)
    while (raid.phase === 'wave') {
      for (const r of raid.living) {
        seen.set(r.id, r.kind)
        raid.hurt(r.id, { damage: 1e5 })
      }
      raid.update(0.25)
    }
    const count = (k: string): number => [...seen.values()].filter((s) => s === k).length
    assert.deepEqual([w.blade, w.torch, w.ram], [count('blade'), count('torch'), count('ram')], `wave ${i + 1}`)
    assert.equal(w.champion + w.trebuchet + w.ladder + w.rope, 0, 'nothing the raid by itself has not got')
  }
  assert.deepEqual(coming(waves).map((f) => f.kind), ['blade', 'torch', 'ram'])
}

// ---- with what the other features add ----
{
  const own = <T>(path: string) => (): Promise<T> => import(path) as Promise<T>
  const all = await siblings({
    '../combat-siege/adapters/waves.ts': own('../combat-siege/adapters/waves.ts'),
    '../upper-wall-tactics/assault.ts': own('../upper-wall-tactics/assault.ts'),
    '../siege-commander-orders/orders.ts': own('../siege-commander-orders/orders.ts'),
    '../siege-champion-bosses/rules.ts': own('../siege-champion-bosses/rules.ts'),
    '../siege-ram-catapult/raid.ts': own('../siege-ram-catapult/raid.ts'),
  })
  // (these five are read by name: if one fails here, its folder has changed what `siblings.ts` reads)
  assert.ok(all.muster && all.climbs && all.orders && all.leads && all.trebuchets)
  const waves = forecast(all)
  assert.deepEqual(waves.map((w) => w.champion), [0, 1, 1, 1, 1], 'a champion leads every wave but the first')
  assert.deepEqual(waves.map((w) => w.trebuchet), [0, 1, 1, 1, 2])
  assert.deepEqual([waves[0].blade, waves[0].torch, waves[0].ram], [12, 2, 0])
  assert.ok(waves.some((w) => w.ladder > 0) && waves.some((w) => w.rope > 0))
  assert.equal(coming(waves).length, FOES.length)
  const tip = advise(waves, all)
  assert.deepEqual([tip.order, tip.key, tip.name], ['man-cannons', 2, 'Volley Wall Cannons'])
  assert.match(tip.why, /rams of wave 2/)
  // the drawer's words and keys, where there is one: they are what the player sees
  const drawn = advise(waves, await siblings({ '../orders-drawer/rules.ts': own('../orders-drawer/rules.ts'), '../siege-commander-orders/orders.ts': own('../siege-commander-orders/orders.ts') }))
  assert.deepEqual([drawn.order, drawn.key, drawn.name], ['man-cannons', 5, 'Wall cannons'])

  // one that is gone, broken or changed leaves only its own part out
  assert.deepEqual(await siblings({}), {})
  assert.deepEqual(await siblings({ '../combat-siege/adapters/waves.ts': () => Promise.reject(new Error('offline')), '../upper-wall-tactics/assault.ts': async () => ({ ASSAULT: {} }) }), {})
  const alone = advise(forecast())
  assert.equal(alone.key, SOLDIER_ORDERS.indexOf('man-cannons') + 1)
  assert.equal(alone.name, 'Man Cannons')
}

// ---- the plan shows no way that nobody takes ----
{
  const bare = plan(new Set(['blade'] as const))
  assert.ok(!/ebwp-(ram|torch|ladder|rope|champion|trebuchet)/.test(bare) && !/both sides/.test(bare))
  const full = plan(new Set(FOES.map((f) => f.kind)))
  for (const f of FOES) assert.ok(full.includes(`class="ebwp-${f.kind}"`), f.kind)
}

// ---- the raid waits, and then it does not ----
interface FakeRaid { raid: { phase: string; left: number }; walls: { hud: unknown } }
let manning = false
const fakeRaid = (page = true): FakeRaid => ({
  raid: { phase: 'muster', left: RAID.muster },
  walls: { hud: page ? { root: { closest: () => ({ classList: { contains: () => manning } }) } } : null },
})
const keys = new Set<(e: KeyboardEvent) => void>()
Object.assign(globalThis, { window: { addEventListener: (_: string, f: (e: KeyboardEvent) => void) => keys.add(f), removeEventListener: (_: string, f: (e: KeyboardEvent) => void) => keys.delete(f) } })

let opened = 0
let gone = 0
let left = 0
const report = (): Report => ({ update: (dt: number) => (left -= dt) > 0, key: (e: KeyboardEvent) => (e.key === 'Enter' ? 'done' : e.key === 'Tab' ? 'mine' : e.key === 'Shift' ? 'pass' : 'leave'), dispose: () => void gone++ }) as unknown as Report
let answer: () => Promise<Report | null> = async () => (opened++, (left = SHOWN), report())
const plugin = createWavePreview(() => answer())
let now: FakeRaid | null = null
let mode = 'city'
const ctx = { get mode() { return mode }, hook: () => now as unknown as CityDefense } as unknown as FeatureContext
const settle = (): Promise<void> => new Promise((go) => setTimeout(go, 0))
/** Seconds of the game: the raid's own clock, then the features. */
const run = async (seconds: number): Promise<void> => {
  for (let t = 0; t < seconds; t += 0.05) {
    if (now?.raid.phase === 'muster' && !manning && (now.raid.left -= 0.05) <= 0) now.raid.phase = 'wave'
    plugin.update!(ctx, 0.05)
    if (t < 0.2) await settle()
  }
}
const press = (key: string): boolean => {
  let taken = false
  for (const f of keys) f({ key, preventDefault: () => undefined, stopImmediatePropagation: () => (taken = true) } as unknown as KeyboardEvent)
  return taken
}
const unmount = plugin.mount!(ctx) as () => void
assert.equal(keys.size, 1)

await run(1)
assert.equal(opened, 0, 'no raid, no report')
manning = true
now = fakeRaid()
await run(3)
assert.deepEqual([opened, left], [1, SHOWN], 'fetched behind the veil, but its time has not begun')
manning = false
await run(SHOWN - 1)
assert.equal(now.raid.left, RAID.muster, 'the raid waits')
await run(2)
assert.equal(gone, 1)
assert.ok(now.raid.left < RAID.muster && now.raid.left > RAID.muster - 2, 'and then its whole countdown runs')
await run(RAID.muster)
assert.deepEqual([now.raid.phase, opened], ['wave', 1], 'once a raid')

// Defend again: a new raid; keys
now = fakeRaid()
await run(0.5)
assert.equal(opened, 2)
assert.equal(press('Shift'), false)
assert.equal(press('Tab'), true)
assert.equal(gone, 1, 'neither sends it away')
assert.equal(press('Enter'), true)
assert.equal(gone, 2)
assert.equal(press('Enter'), false, 'the keys are the raid\'s again')
now = fakeRaid()
await run(0.5)
assert.equal(press('2'), false, 'an order goes through to the raid')
assert.equal(gone, 3)

// somebody else calls the wave, or lets the raid run on
now = fakeRaid()
await run(0.5)
now.raid.phase = 'wave'
await run(0.1)
assert.equal(gone, 4)
now = fakeRaid()
await run(0.5)
now.raid.left -= 8
await run(0.1)
assert.ok(gone === 5 && now.raid.left < RAID.muster - 7, 'not wound back')

// left while it is up; one that comes late is thrown away
now = fakeRaid()
await run(0.5)
mode = 'menu'
await run(0.1)
assert.equal(gone, 6)
mode = 'city'
let late: (r: Report) => void = () => undefined
answer = () => new Promise((go) => (late = go))
now = fakeRaid()
await run(PATIENCE + 1)
assert.ok(now.raid.left < RAID.muster, 'a report that does not come is not waited for')
late(report())
await settle()
assert.equal(gone, 7)
// no page, a raid that has begun, a report that cannot be made
const before = opened
answer = async () => (opened++, report())
now = fakeRaid(false)
await run(1)
now = Object.assign(fakeRaid(), { raid: { phase: 'wave', left: 0 } })
await run(1)
assert.equal(opened, before)
const warn = console.warn
let warned = 0
console.warn = () => void warned++
answer = () => Promise.reject(new Error('offline'))
now = fakeRaid()
await run(1)
console.warn = warn
assert.ok(warned === 1 && now.raid.left < RAID.muster)

unmount()
assert.equal(keys.size, 0)
console.log('defense wave preview: forecast, siblings, plan and the waiting raid ok')

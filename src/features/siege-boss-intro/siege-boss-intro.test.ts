// node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-boss-intro/siege-boss-intro.test.ts
import assert from 'node:assert/strict'
import { BOSS, SiegeBossFight, SIEGE_BOSSES, bossHealth } from '../../bases/city-expansion/faction-siege-bosses/index.ts'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { RAID } from '../../bases/integration/city-defense/raid.ts'
import * as combatSiege from '../combat-siege/register.ts'
import { FakeElement, fakeCity, fakePage } from '../combat-siege/testing.ts'
import type { FeatureContext } from '../types.ts'
import { championOf } from './champion.ts'
import { LONGEST, hornOf, lengthOf } from './horn.ts'
import { createSiegeBossIntro } from './register.ts'
import { INTRO, LateShare, MARKS, heldBack, lineOf, nameOf, phaseCall, phaseOf, type ChampionNow, type Line } from './rules.ts'
import { Show, type ShowHost } from './show.ts'

const DT = 1 / 30
const { window } = fakePage()
const fightOf = (faction: FactionId): SiegeBossFight => new SiegeBossFight({ faction, x: 0, z: 100, yaw: Math.PI, goal: { x: 0, z: 48 } })
const step = (f: SiegeBossFight, seconds: number, each?: () => void): void => {
  for (let t = 0; t < seconds; t += DT) {
    f.step(DT)
    each?.()
  }
}
const line = (): Line => ({ kind: '', text: '', k: 0 })

// ---- the rules ----
assert.equal(INTRO.banner, 2.5)
assert.ok(INTRO.banner <= BOSS.enter, 'its bar is up before it can be hurt')
assert.deepEqual(MARKS, [0.5, 0.2])
for (const faction of FACTION_IDS) {
  const f = fightOf(faction)
  assert.equal(phaseOf(f), 1)
  assert.ok(heldBack(faction) && nameOf(faction).name === SIEGE_BOSSES[faction].name)
  assert.match(nameOf(faction).glow, /^#[0-9a-f]{6}$/)
  step(f, BOSS.enter + 0.1)
  assert.equal(lineOf(f, line()).kind, '')

  // hurt in quick succession: its stance breaks, and the line says so while it lasts
  const most = bossHealth(faction, 1)
  f.hurt(most * 0.14)
  let l = lineOf(f, line())
  assert.deepEqual([l.kind, l.text, l.k], ['open', 'Stance broken: strike!', 1])
  step(f, 1)
  assert.ok(lineOf(f, line()).k < 0.8)
  step(f, BOSS.poise.broken)

  // half its health gone: enraged, with the attack it kept back
  while (!f.enraged) f.hurt(most * 0.05)
  assert.equal(phaseOf(f), 2)
  l = lineOf(f, line())
  assert.deepEqual([l.kind, l.text], ['rage', `New: ${heldBack(faction)}`])
  step(f, BOSS.enrage.roar + 0.1)
  while (f.hp > most * INTRO.last) f.hurt(most * 0.04)
  assert.equal(phaseOf(f), 3)
  assert.equal(phaseCall(phaseOf(f)), 'Phase III · Faltering')

  // an attack is told by its name until it lands
  const g = fightOf(faction)
  const kinds = new Set<string>()
  const foe = [{ id: 1, kind: 'hero' as const, x: 0, z: 90, r: 0.45 }]
  for (let t = 0; t < 14; t += DT) {
    g.step(DT, foe)
    const now = lineOf(g, line())
    if (g.state === 'windup') assert.equal(now.text, g.attack!.name)
    kinds.add(now.kind)
  }
  assert.ok(kinds.has('attack') && kinds.has('now') && kinds.has(''), [...kinds].join())
}
{
  const late = new LateShare()
  assert.equal(late.step(DT, 0.8), 1, 'what was lost stays a moment')
  for (let i = 0; i < 90; i++) assert.ok(late.step(DT, 0.8) >= 0.8)
  assert.equal(late.share, 0.8)
}

// ---- the horns: no two alike, over with the banner ----
assert.equal(new Set(FACTION_IDS.map((f) => JSON.stringify(hornOf(f).notes))).size, 4)
for (const f of FACTION_IDS) {
  const call = hornOf(f)
  assert.ok(lengthOf(call) <= LONGEST && lengthOf(call) > 2, `${f}: ${lengthOf(call)} s`)
  for (const n of call.notes) assert.ok(n.hz >= 100 && Math.max(n.hz, n.to ?? 0) <= 500, `${f}: a phone can play ${n.hz} Hz`)
}

// ---- a show ----
function stage(): { log: string[]; host: ShowHost & { f: ChampionNow | null; done: boolean }; show: Show } {
  const log: string[] = []
  const host = { f: null as ChampionNow | null, done: false, champion: () => host.f, over: () => host.done, volumes: () => ({}) as never, muted: () => false }
  const show = new Show(host, {
    page: (faction) => {
      log.push(`page ${faction}`)
      return { showBar: () => void log.push('bar'), update: () => { if (log.at(-1) !== 'bar update') log.push('bar update') }, dispose: () => void log.push('gone') }
    },
    horn: { setLevel: () => undefined, sound: (f) => (log.push(`horn ${f}`), true), dispose: () => void log.push('horn put away') },
  })
  return { log, host, show }
}
{
  const { log, host, show } = stage()
  const f = fightOf('gale')
  show.update(DT)
  host.f = f
  show.update(DT)
  assert.deepEqual(log, [], 'one that is built but has not set out is not announced')
  let t = 0
  for (; !log.includes('bar') && t < 5; t += DT) {
    f.step(DT)
    show.update(DT)
  }
  assert.ok(Math.abs(t - INTRO.banner) < 0.1, `the banner stood ${t} s`)
  assert.deepEqual(log, ['page gale', 'horn gale', 'bar', 'bar update'])
  step(f, 1)
  f.hurt(1e6)
  step(f, BOSS.dying + 0.2, () => show.update(DT))
  assert.equal(f.state, 'gone')
  show.update(DT)
  show.update(DT)
  assert.deepEqual(log.slice(4), ['gone'], 'once, and not again')
  show.dispose()
}
{
  // the gate falls while the banner still stands
  const { log, host, show } = stage()
  host.f = fightOf('stone')
  step(host.f as SiegeBossFight, 0.2)
  show.update(DT)
  host.done = true
  show.update(DT)
  show.update(DT)
  show.dispose()
  assert.deepEqual(log, ['page stone', 'horn stone', 'gone', 'horn put away'])
}

// ---- the plugin, over the real raid with the real champion ----
{
  const city = fakeCity('tide', new FakeElement('hud'))
  const raid = city.defense
  Object.assign(raid.walls, { hud: { root: { closest: () => new FakeElement() }, update: () => undefined } })
  const modules = { '../combat-siege/register.ts': combatSiege }
  let shown: CityDefense | null = null
  let host: ShowHost | null = null
  let ends = 0
  let frames = 0
  const plugin = createSiegeBossIntro((_, h) => {
    host = h
    return Promise.resolve({ update: () => void frames++, dispose: () => void ends++ })
  }, (r) => championOf(r, modules))
  const ctx = { mode: 'menu', hook: (name: string) => (name === 'cityRaid' ? shown : { muted: true }) } as unknown as FeatureContext
  const unmount = plugin.mount!(ctx) as () => void
  plugin.update!(ctx, DT)
  Object.assign(ctx, { mode: 'city' })
  plugin.update!(ctx, DT)
  assert.equal(host, null, 'nothing without a raid')
  shown = raid
  plugin.update!(ctx, DT)
  await Promise.resolve()
  await Promise.resolve()
  plugin.update!(ctx, DT)
  assert.ok(host && frames === 1)
  assert.equal(host!.muted(), true)

  const stop = combatSiege.default.mount!({}) as () => void
  await combatSiege.load()
  const run = (n: number): void => {
    for (let i = 0; i < n; i++) {
      city.frame(DT)
      combatSiege.default.update!({ raid }, DT)
    }
  }
  assert.equal(championOf(raid, modules), null)
  run(12)
  assert.equal(championOf(raid, modules), null, 'no champion in the first waves')
  raid.raid.wave = RAID.waves - 1
  raid.raid.phase = 'rest'
  raid.raid.left = 9
  run(5)
  const f = host!.champion()!
  assert.ok(f && f.clock === 0 && f.faction === 'gale', 'it is built in the quiet before, and has not set out')
  // (the wave director has set the rest anew)
  raid.raid.sound()
  run(5)
  assert.ok(f.clock > 0 && f === host!.champion(), 'it walks')
  assert.equal(championOf({} as CityDefense, modules), null, 'another raid has none')
  for (const other of [{}, { '../combat-siege/register.ts': {} }, { '../combat-siege/register.ts': { running: () => null } }]) assert.equal(championOf(raid, other), null)
  stop()

  shown = null
  plugin.update!(ctx, DT)
  assert.equal(ends, 1)
  // left before it was loaded: what comes late is put away
  shown = raid
  plugin.update!(ctx, DT)
  unmount()
  await Promise.resolve()
  await Promise.resolve()
  assert.equal(ends, 2)
}
assert.equal(window.listening, 0)
console.log('siege-boss-intro: banner, horn, phases and the raid’s own champion')

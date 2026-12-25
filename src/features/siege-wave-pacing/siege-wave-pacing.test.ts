// node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-wave-pacing/siege-wave-pacing.test.ts
import assert from 'node:assert/strict'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { RAID, Raid, waveMen, waveRams, type RaiderKind, type RaidHost } from '../../bases/integration/city-defense/raid.ts'
import type { FeatureContext } from '../types.ts'
import { STANDS } from './banner.ts'
import { DEEP, FORMATIONS, compose, count, formationOf, laneOf, slots, squadRanks, type FormationId } from './formations.ts'
import { CALLS, lengthOf } from './horn.ts'
import { WavePacer, type PaceEvent } from './pacer.ts'
import { createSiegeWavePacing } from './register.ts'
import { PacingShow, cueOf, type Parts } from './show.ts'
import { TENSION, Tension, goal, pressure, restFor, stretch, type CityState } from './tension.ts'

const DT = 1 / 30
const IDS = Object.keys(FORMATIONS) as FormationId[]
const calm: CityState = { gate: 1, men: 1, near: 0 }
const dire: CityState = { gate: 0.3, men: 0.4, near: 14 }

// ---- formations ----
{
  const order = [1, 2, 3, 4, 5].map((w) => formationOf(w, RAID.waves, waveRams(w)))
  assert.deepEqual(order, ['skirmishers', 'shield-wall', 'siege-push', 'siege-push', 'champion-assault'])
  assert.deepEqual(new Set(order), new Set(IDS), 'every raid meets all four')

  // whatever is left, a squad takes only what is there, fills its ranks, and the queue runs out
  for (const id of IDS) for (let blade = 0; blade <= 24; blade += 3) for (let torch = 0; torch <= 12; torch += 4) for (let ram = 0; ram <= 3; ram++) {
    const left = { blade, torch, ram }
    const all: RaiderKind[] = []
    for (let n = 0; left.blade + left.torch + left.ram > 0; n++) {
      assert.ok(n < 20)
      const total = left.blade + left.torch + left.ram
      const ranks = squadRanks(id, total)
      const squad = compose(id, left, ranks)
      assert.equal(squad.length, Math.min(total, ranks * RAID.rank))
      assert.ok(Math.min(left.blade, left.torch, left.ram) >= 0)
      const rest = total - squad.length
      assert.ok(rest === 0 || rest > 3, `${id}: ${rest} left behind`)
      all.push(...squad)
    }
    assert.deepEqual(count(all), { blade, torch, ram }, 'nobody more, nobody less')
  }
  // a wall has its shields in front and its throwers behind; a push has one ram, at its head
  assert.deepEqual(compose('shield-wall', { blade: 14, torch: 7, ram: 0 }, 2).map((k) => k[0]).join(''), 'bbbbbbbbtttt')
  assert.equal(compose('siege-push', { blade: 20, torch: 8, ram: 2 }, 2).indexOf('ram'), 0)
  assert.equal(count(compose('siege-push', { blade: 20, torch: 8, ram: 2 }, 2)).ram, 1)

  const wide = (l: { x: number }[]): number => Math.max(...l.map((s) => s.x)) - Math.min(...l.map((s) => s.x))
  const six = Array<RaiderKind>(6).fill('blade')
  const at = (id: FormationId, kinds = six, rank = 0, ram: number | null = null) => slots(id, kinds, rank, ram, () => 0.5)
  assert.ok(wide(at('skirmishers')) > 2 * wide(at('shield-wall')), 'loose against closed')
  assert.ok(at('shield-wall').every((s) => s.back === 0), 'one line')
  assert.ok(at('shield-wall', six, 1).every((s) => s.back > 2), 'and one behind it')
  assert.deepEqual(at('champion-assault')[0], { x: 0, back: 0 }, 'a wedge has a point')
  const push = at('siege-push', ['ram', ...six.slice(1)], 0, -2)
  assert.deepEqual(push[0], { x: -2, back: 0 })
  assert.ok(push[1].x < -2 && push[2].x > -2, 'on both sides of it')
  for (const id of IDS) for (let rank = 0; rank < 3; rank++) for (const ram of [null, 2]) {
    const l = at(id, six, rank, ram)
    l.forEach((a, i) => {
      assert.ok(a.back >= 0 && a.back <= DEEP && Math.abs(a.x) < 12)
      for (const b of l.slice(i + 1)) assert.ok(Math.hypot(a.x - b.x, a.back - b.back) > 0.9, `${id}: two in one place`)
    })
  }
  assert.ok(Math.abs(laneOf('blade', 3.4) * 0.68 - 3.4) < 1e-9 && laneOf('torch', 3.4) === 3.4)
}

// ---- tension ----
{
  assert.equal(pressure(calm), 0)
  assert.ok(pressure(dire) > 0.9 && pressure({ gate: 0, men: 0, near: 99 }) === 1)
  const t = new Tension()
  for (let i = 0; i < 60; i++) t.step(DT, dire)
  const up = t.value
  for (let i = 0; i < 60; i++) t.step(DT, calm)
  assert.ok(up > 0.6 && t.value > up * 0.6, 'quick to rise, slow to let go')
  for (let w = 2; w <= 5; w++) assert.ok(goal(w, 5, 0) > goal(w - 1, 5, 0) && goal(w, 5, 1) > goal(w, 5, 0), 'the arc climbs')
  assert.ok(goal(5, 5, 1) < 0.8)
  assert.equal(stretch(1, 0), TENSION.beat.high)
  assert.equal(stretch(0, 1), TENSION.beat.low)
  assert.ok(restFor(26, calm, 0) < 26 && restFor(26, dire, 0.8) > 35)
  for (const planned of [5, 20, 26, 40, 60]) for (const c of [calm, dire]) for (const cost of [0, 0.5]) {
    const r = restFor(planned, c, cost)
    assert.ok(r >= Math.min(planned, TENSION.rest.low) && r <= Math.max(planned, TENSION.rest.high))
  }
}

// ---- whole raids by their rules ----
const host: RaidHost = { onGate: () => undefined, onPot: () => undefined, targets: () => [], field: () => [], onMan: () => undefined }

interface Log { events: PaceEvent[]; sent: number[]; squads: number[]; last: number[]; print: string }
/** Everybody is let live for `life` seconds. */
function play(city: CityState, life: number, seed = 3, dt = DT): Log {
  const raid = new Raid(host, seed)
  const pacer = new WavePacer(raid, seed)
  const log: Log = { events: [], sent: [], squads: [], last: [], print: '' }
  const born = new Map<number, number>()
  let began = 0
  let t = 0
  for (; t < 1500 && !raid.over; t += dt) {
    raid.update(dt)
    const got = pacer.update(dt, city)
    log.events.push(...got)
    if (got.some((e) => e.type === 'wave')) began = t
    for (const r of raid.raiders) {
      if (!born.has(r.id)) {
        born.set(r.id, t)
        log.sent[raid.wave - 1] = (log.sent[raid.wave - 1] ?? 0) + 1
        log.last[raid.wave - 1] = t - began
        log.squads[raid.wave - 1] = pacer.squads
      }
      if (r.hp > 0 && t - born.get(r.id)! > life) raid.hurt(r.id, { damage: 1e6 })
      assert.ok(Number.isFinite(r.x + r.z) && r.hp <= r.most, 'nobody is made stronger')
    }
    if (Math.round(t / dt) % 200 === 0) log.print += raid.raiders.map((r) => `${r.kind[0]}${r.x.toFixed(1)},${r.z.toFixed(1)}`).join(' ')
  }
  assert.equal(raid.phase, 'held', 'no wave is left hanging')
  return log
}
{
  const easy = play(calm, 14)
  const hard = play(dire, 14)
  const waves = [1, 2, 3, 4, 5]
  assert.deepEqual(easy.sent, waves.map((w) => waveMen(w) + waveRams(w)), 'the raid sends whom it always sent')
  assert.deepEqual(hard.sent, easy.sent)
  assert.ok(easy.squads.every((n) => n >= 2), 'every wave comes in more than one squad')
  waves.forEach((_, i) => assert.ok(hard.last[i] > easy.last[i] * 1.2, `wave ${i + 1}: a city in trouble has more time (${easy.last[i]} ${hard.last[i]})`))
  assert.ok(hard.last.every((s) => s < 95), `nor does a wave drag on: ${hard.last}`)
  const kinds = easy.events.filter((e) => e.type !== 'squad').map((e) => e.type)
  assert.deepEqual(kinds, [...waves.slice(1).flatMap(() => ['warning', 'wave', 'rest']), 'warning', 'wave', 'over'])
  const warned = easy.events.filter((e) => e.type === 'warning').map((e) => 'formation' in e && e.formation)
  const came = easy.events.filter((e) => e.type === 'wave').map((e) => 'formation' in e && e.formation)
  assert.deepEqual(warned, came, 'what the horns promise is what comes')
  assert.equal(play(calm, 14).print, easy.print, 'the same seed, the same raid')
  // a road swept clean gets the next squad soon: no dead air
  assert.ok(play(calm, 1).last[3] < easy.last[3])
  // a slow device: long steps lose nobody
  assert.deepEqual(play(calm, 14, 3, 0.1).sent, easy.sent)
}

/** A raid up to wave `n`. */
function reach(n: number): { raid: Raid; pacer: WavePacer; run: (s: number, each?: () => void) => void } {
  const raid = new Raid(host, 5)
  const pacer = new WavePacer(raid, 5)
  const run = (s: number, each?: () => void): void => {
    for (let t = 0; t < s; t += DT) {
      raid.update(DT)
      pacer.update(DT, calm)
      each?.()
    }
  }
  raid.wave = n - 1
  raid.phase = 'rest'
  run(DT)
  raid.sound()
  return { raid, pacer, run }
}
{
  // a wall keeps its line down the road, then breaks and runs
  const { raid, run } = reach(2)
  run(3)
  const line = raid.raiders.slice(0, 6).filter((r) => r.kind === 'blade')
  assert.ok(line.length >= 4)
  let worst = 0
  run(12, () => { worst = Math.max(worst, Math.max(...line.map((r) => r.z)) - Math.min(...line.map((r) => r.z))) })
  assert.ok(worst < 1.2, `the line is ${worst.toFixed(2)} m deep`)
  const pace = line[0].z
  run(1)
  assert.ok(pace - line[0].z < RAID.speed.blade * 0.9 && pace - line[0].z > 1.5, 'and walks slower than a man alone')
  // one of them frozen: the others do not stand and wait for them
  line[0].stun = 30
  const z = line[1].z
  run(4)
  assert.ok(z - line[1].z > 5)
  // a longer slow is a defender's: it is not touched
  raid.hurt(line[2].id, { damage: 0, slow: 4, drag: 0.8 })
  run(0.5)
  assert.ok(line[2].slow > 3 && line[2].drag === 0.8)
}
{
  // a push keeps beside its ram, and the ram is first
  const { raid, run } = reach(3)
  run(14)
  const ram = raid.living.find((r) => r.kind === 'ram')!
  assert.ok(ram, 'the ram has set out')
  run(12)
  const near = raid.living.filter((r) => r !== ram && Math.hypot(r.x - ram.x, r.z - ram.z) < 9)
  assert.ok(near.length >= 5, `${near.length} beside it`)
  assert.ok(raid.raiders.filter((r) => r.kind === 'ram').length === 1)
}
{
  // somebody else (a wave director, ladders) changes the queue under its hands: what is there is what comes
  const { raid, run } = reach(4)
  run(DT)
  const owed = (raid as unknown as { owed: RaiderKind[] }).owed
  owed.splice(0, owed.length, ...Array<RaiderKind>(9).fill('torch'))
  run(0.5)
  owed.pop()
  run(60)
  assert.equal(raid.raiders.filter((r) => r.kind === 'torch').length >= 8, true)
  assert.equal(owed.length, 0)
  // the champion's stand-in is left alone
  const { raid: last, run: go } = reach(5)
  go(DT)
  const boss = Object.freeze({ ...last.raiders[0], id: 900001, kind: 'ram' as const, most: 1e6, hp: 1e6, x: 0, z: 90, stun: 9 })
  assert.ok(boss)
  const pacer = new WavePacer(last, 1)
  last.raiders.push(boss)
  // (frozen: a write to it would throw)
  pacer.update(DT, calm)
}
{
  // a raid that no longer keeps its queue so: it marches as it always did, and the cues still come
  const raid = new Raid(host, 2)
  Object.assign(raid, { until: undefined })
  const pacer = new WavePacer(raid)
  raid.phase = 'wave'
  raid.wave = 1
  assert.equal(pacer.update(DT, calm)[0].type, 'wave')
}

// ---- cues ----
{
  const said = new Set<string>()
  for (const formation of IDS) for (const type of ['warning', 'wave', 'squad'] as const) {
    const c = cueOf({ type, formation, wave: 3 })!
    assert.ok(c.cue.title && lengthOf(CALLS[c.call]) < STANDS[c.cue.kind] + 0.6, `${c.call}: no longer than its line`)
    said.add(c.cue.title)
  }
  assert.equal(said.size, 12)
  assert.match(cueOf({ type: 'rest', wave: 1, seconds: 31.4, longer: true })!.cue.text, /^31 seconds to breathe, more/)
  assert.equal(cueOf({ type: 'over', held: true }), null)
  for (const c of Object.values(CALLS)) for (const [at, dur, hz, to] of c.notes) assert.ok(at >= 0 && dur > 0.1 && hz > 60 && hz < 400 && (to ?? hz) > 60)

  // the champion's own banner goes first; without one, this is said a second later
  const raid = new Raid(host, 4)
  const defense = { raid, city: { walls: { parts: [] } }, walls: { garrison: { living: [1], soldiers: [1] } }, time: 0 }
  const shown: string[] = []
  const blown: string[] = []
  let free = false
  let gone = 0
  const parts = {
    banner: { show: (c: { title: string }) => (free && shown.push(c.title), free), update: () => undefined, end: () => undefined, dispose: () => void gone++ },
    horn: { setLevel: () => undefined, sound: (c: string) => (blown.push(c), true), dispose: () => void gone++ },
  } as unknown as Parts
  const show = new PacingShow(defense as unknown as CityDefense, { volumes: () => ({}) as never, muted: () => false, still: () => false }, parts)
  const step = (s: number): void => {
    for (let t = 0; t < s; t += DT) {
      raid.update(DT)
      defense.time += DT
      show.update(DT)
    }
  }
  const last = (): void => {
    raid.raiders.length = (raid as unknown as { owed: RaiderKind[] }).owed.length = 0
    raid.wave = 4
    raid.left = 20
    raid.phase = 'rest'
    step(DT)
    raid.sound()
    blown.length = 0
    step(0.5)
    assert.deepEqual(blown, [])
    step(0.7)
  }
  last()
  assert.ok(!blown.includes('champion-assault'))
  free = true
  last()
  assert.ok(blown.includes('champion-assault') && shown.includes('Champion Assault'))
  // held (a page over the raid): its clock stands, and so does everything here
  const { squads } = show.pacer
  for (let i = 0; i < 900; i++) show.update(DT)
  assert.equal(show.pacer.squads, squads)
  show.dispose()
  assert.equal(gone, 2)
}

// ---- the plugin ----
{
  let made = 0
  let gone = 0
  let mode = 'menu'
  let raid: unknown = null
  const plugin = createSiegeWavePacing(async () => (made++, { update: () => undefined, dispose: () => void gone++ }))
  const ctx = { get mode() { return mode }, hook: () => raid } as unknown as FeatureContext
  const settle = (): Promise<void> => new Promise((r) => { queueMicrotask(() => queueMicrotask(r)) })
  const clean = plugin.mount!(ctx) as () => void
  plugin.update!(ctx, DT)
  mode = 'city'
  plugin.update!(ctx, DT)
  assert.equal(made, 0, 'no raid, nothing')
  raid = { walls: { hud: null } }
  plugin.update!(ctx, DT)
  plugin.update!(ctx, DT)
  await settle()
  assert.equal(made, 1)
  raid = { walls: { hud: null } }
  plugin.update!(ctx, DT)
  await settle()
  assert.deepEqual([made, gone], [2, 1], 'defend again: a new one, and the old one gone')
  raid = { walls: { hud: null } }
  plugin.update!(ctx, DT)
  mode = 'menu'
  plugin.update!(ctx, DT)
  await settle()
  assert.deepEqual([made, gone], [3, 3], 'left while it loads: thrown away')
  clean()
}
console.log('siege-wave-pacing: ok')

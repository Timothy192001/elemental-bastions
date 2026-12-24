import assert from 'node:assert/strict'
import { makeRng, type FactionId } from '../../core/index.ts'
import { PACE, WaveDirector, waveCue, type DefenceView, type WaveDirectorEvent } from './waveDirector.ts'
import { WAVES, WAVE_UNITS, buildWave, threatOf, waveOrder, type WavePlan } from './waveTemplates.ts'
import { groupsLine, roadsLine } from './waveBannerHud.ts'

const FACTIONS: FactionId[] = ['stone', 'tide', 'flame', 'gale']
const VERBOSE = !!(globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env.VERBOSE
const DT = 0.05
const whole = (): DefenceView => ({ walls: 1, gate: 1, defenders: 1 })
const heads = (list: readonly { count: number }[]): number => list.reduce((n, g) => n + g.count, 0)

// ---- templates: at every level, for all trophies and moods ----
for (let level = 1; level <= 10; level++) for (const trophies of [0, 1500, 4000, 9999, NaN]) for (let seed = 1; seed <= 12; seed++) {
  const rng = makeRng(seed)
  const o = { attacker: FACTIONS[seed % 4], level, trophies }
  const order = waveOrder(level)
  let before = 0
  order.forEach((kind, i) => {
    const w: WavePlan = buildWave(o, i, rng, [0.85, 1, 1.1][seed % 3], before)
    assert.equal(w.kind, kind)
    assert.ok(w.threat >= before * WAVES.least - 1e-9, `level ${level}: wave ${i + 1} is bigger than the last`)
    assert.ok(Math.abs(w.threat - w.groups.reduce((n, g) => n + threatOf(g), 0)) < 1e-9)
    // what is announced is what comes
    for (const g of w.groups) assert.equal(heads(w.squads.filter((s) => s.unit === g.unit)), g.count, `${kind}: ${g.unit}`)
    assert.equal(heads(w.squads), heads(w.groups))
    for (const s of w.squads) {
      assert.ok(s.count >= 1 && s.count <= WAVES.squad && w.lanes.includes(s.lane), `${kind}: ${s.count} ${s.unit} on ${s.lane}`)
      const road = WAVE_UNITS[s.unit].road
      if (road === 'gate') assert.equal(s.lane, 'center')
      if (road === 'flank') assert.notEqual(s.lane, 'center')
    }
    assert.equal(w.champion !== null, i === order.length - 1)
    before = w.threat
  })
  const has = (u: string): boolean => order.some((k) => k === u)
  assert.ok(order[0] === 'vanguard' && has('elementalists') && has('rams') && order.at(-1) === 'champion')
}
{
  // stronger bases and foes meet more
  const size = (level: number, trophies: number): number => buildWave({ attacker: 'flame', level, trophies }, 1, makeRng(1)).threat
  assert.ok(size(10, 1000) > size(5, 1000) && size(5, 1000) > size(1, 1000) && size(5, 4000) > size(5, 0))
}

// ---- a whole battle against defenders who fell one attacker every `every` seconds ----
interface Run { events: WaveDirectorEvent[]; time: number; most: number; d: WaveDirector; idle: number }
function battle(level: number, seed: number, every: number, view = whole(), hurt = 0, phone = false, early = false): Run {
  const d = new WaveDirector({ seed, attacker: 'tide', level, trophies: 1500, phone })
  const up: { id: string; hp: number; boss: boolean }[] = []
  const run: Run = { events: [], time: 0, most: 0, d, idle: 0 }
  let quiet = 0
  for (; !d.over && run.time < 3000; run.time += DT) {
    if (early && d.breakLeft < 10) d.callNow()
    for (const e of d.step(DT, view)) {
      run.events.push(e)
      if (e.type === 'spawn') for (let i = 0; i < e.order.count; i++) up.push({ id: e.order.id, hp: WAVE_UNITS[e.order.unit].role ? 1 : e.order.unit === 'champion' ? 10 : 4, boss: e.order.unit === 'champion' })
    }
    run.most = Math.max(run.most, up.length)
    quiet = d.phase === 'assault' && up.length === 0 ? quiet + DT : 0
    run.idle = Math.max(run.idle, quiet)
    view.walls = Math.max(0, view.walls - (up.length ? hurt * DT : 0))
    if (up.length && (up[0].hp -= DT / every) <= 0) d.fell(up.shift()!.id)
    if (up[0]?.boss) d.championHealth(up[0].hp / 10)
  }
  run.events.push(...d.step(DT, view))
  return run
}
for (const level of [1, 3, 5, 8, 10]) {
  const { events, time, most, d, idle } = battle(level, level * 7, 2.2 - level * 0.12)
  const n = waveOrder(level).length
  const of = (t: string): WaveDirectorEvent[] => events.filter((e) => e.type === t)
  assert.equal(d.phase, 'won')
  assert.equal(of('wave').length, n)
  assert.equal(of('breather').length, n)
  assert.equal(of('wave-cleared').length, n)
  assert.equal(of('count').length, n * PACE.count)
  assert.equal(of('champion').length, 1)
  assert.equal(of('champion-calls').length, 2)
  assert.deepEqual(of('over'), [{ type: 'over', won: true, waves: n, of: n }])
  assert.equal(events.at(-1)!.type, 'over')
  assert.ok(most <= PACE.cap.desktop + 1, `level ${level}: ${most} at once`)
  assert.ok(idle <= PACE.empty + 0.2, `level ${level}: an empty field for ${idle.toFixed(1)} s`)
  assert.ok(time > 120 && time < 720, `level ${level}: ${time.toFixed(0)} s`)
  if (VERBOSE) console.log(`level ${level}: ${n} waves, ${time.toFixed(0)} s, ${most} at once; ${events.filter((e) => e.type === 'wave').map((e) => (e.type === 'wave' ? groupsLine(e.plan.groups) : '')).join(' | ')}`)
  // the announced wave is the one that comes
  const said = of('breather').map((e) => (e.type === 'breather' ? e.next : null))
  assert.deepEqual(said, of('wave').map((e) => (e.type === 'wave' ? e.plan : null)))
}
assert.ok(battle(10, 3, 6, whole(), 0, true).most <= PACE.cap.phone + 1, 'a phone gets fewer at once')
assert.deepEqual(battle(6, 5, 1.4).events, battle(6, 5, 1.4).events, 'the same seed gives the same battle')
assert.ok(battle(5, 5, 1.5, whole(), 0, false, true).time < battle(5, 5, 1.5).time - 30, 'calling waves early saves time')

// ---- fair: a hard fight gets smaller waves and a longer break than an easy one ----
{
  const easy = battle(5, 9, 1).events
  const hard = battle(5, 9, 1, whole(), 0.012).events
  const nexts = (l: WaveDirectorEvent[]) => l.flatMap((e) => (e.type === 'breather' ? [e] : []))
  assert.ok(nexts(hard)[2].next.threat < nexts(easy)[2].next.threat)
  assert.ok(nexts(hard)[2].seconds > nexts(easy)[2].seconds)
  for (const b of nexts(hard).slice(1)) assert.ok(b.seconds >= PACE.breather && b.seconds <= PACE.breather + PACE.mend + PACE.champion)
}

/** Steps until the phase is `to`; the events on the way. */
function until(d: WaveDirector, to: string, view = whole(), most = 400): WaveDirectorEvent[] {
  const out: WaveDirectorEvent[] = []
  for (let t = 0; d.phase !== to && t < most; t += DT) out.push(...d.step(DT, view))
  assert.equal(d.phase, to)
  return out
}
const spawns = (l: WaveDirectorEvent[]) => l.flatMap((e) => (e.type === 'spawn' ? [e.order] : []))

// ---- the button ----
{
  const d = new WaveDirector({ seed: 1, attacker: 'gale', level: 4, trophies: 0 })
  assert.equal(d.breakLeft, PACE.prepare)
  assert.ok(d.canCall && d.callNow())
  assert.ok(!d.callNow(), 'once is enough')
  const wave = d.step(DT, whole()).find((e) => e.type === 'wave')
  assert.ok(wave && wave.type === 'wave' && wave.early)
  assert.ok(!d.canCall && !d.callNow(), 'nothing to call during a wave')
  assert.equal(d.step(DT, whole()).length, 1, 'the first squad comes at once')
}

// ---- stragglers and lost soldiers do not hold up the battle, and stay in the count ----
for (const leave of [2, 5]) {
  const d = new WaveDirector({ seed: 2, attacker: 'stone', level: 1, trophies: 0 })
  let out: ReturnType<typeof spawns> = []
  until(d, 'assault')
  while (d.remaining > d.onField) out = out.concat(spawns(d.step(DT, whole())))
  let total = heads(out)
  for (const s of out) for (let i = 0; i < s.count && total > leave; i++, total--) d.fell(s.id)
  assert.equal(d.onField, leave)
  let t = 0
  for (; d.phase === 'assault' && t < 200; t += DT) d.step(DT, whole())
  const want = leave <= PACE.stragglers ? PACE.straggle : PACE.overdue
  assert.ok(Math.abs(t - want) < 1.5, `${leave} left: ${t.toFixed(1)} s`)
  assert.equal(d.onField, leave)
}

// ---- pressed defenders get longer gaps ----
{
  const gap = (view: DefenceView): number => {
    const d = new WaveDirector({ seed: 3, attacker: 'flame', level: 6, trophies: 2000 })
    until(d, 'assault', view)
    const at: number[] = []
    for (let t = 0; at.length < 2; t += DT) if (spawns(d.step(DT, view)).length) at.push(t)
    return at[1] - at[0]
  }
  assert.ok(Math.abs(gap(whole()) - PACE.gap) < 0.11)
  assert.ok(Math.abs(gap({ walls: 0.1, gate: 1, defenders: 1 }) - PACE.gap * PACE.press) < 0.11)
}

// ---- the champion: a full field does not keep them away, only their fall ends it ----
{
  const d = new WaveDirector({ seed: 4, attacker: 'flame', level: 3, trophies: 1000 })
  for (let w = 1; w < d.of; w++) {
    d.callNow()
    const id: string[] = []
    while (d.held < w) for (const s of spawns(d.step(DT, whole()))) { id.push(s.id); d.fell(s.id, s.count) }
    assert.ok(id.length > 0)
  }
  assert.equal(d.plan.kind, 'champion')
  until(d, 'assault')
  let boss = ''
  for (let t = 0; t < 200; t += DT) for (const s of spawns(d.step(DT, whole()))) if (s.unit === 'champion') boss = s.id
  assert.ok(boss)
  assert.equal(d.phase, 'assault', 'the last wave has no time limit')
  d.fell('nobody'); d.fell(boss, -1); d.fell(boss, NaN)
  assert.equal(d.phase, 'assault')
  d.championHealth(0.2)
  assert.equal(d.step(DT, whole()).filter((e) => e.type === 'champion-calls').length, 1)
  assert.ok(d.remaining > 1)
  d.fell(boss)
  assert.deepEqual(d.step(DT, whole()).map((e) => e.type), ['rout', 'wave-cleared', 'over'])
  assert.equal(d.phase, 'won')
  assert.deepEqual(d.step(DT, whole()), [])
  d.lose()
  assert.equal(d.phase, 'won', 'a won battle stays won')
}

// ---- lost, paused, and broken numbers ----
{
  const d = new WaveDirector({ seed: 5, attacker: 'tide', level: NaN, trophies: NaN })
  d.step(0, whole())
  assert.equal(d.breakLeft, PACE.prepare, 'a pause')
  until(d, 'assault', { walls: NaN, gate: -3, defenders: 9 })
  d.lose()
  d.lose()
  const last = d.step(DT, whole())
  assert.deepEqual(last.filter((e) => e.type === 'over'), [{ type: 'over', won: false, waves: 0, of: d.of }])
  assert.equal(waveCue(last.at(-1)!), 'groan')
  assert.equal(d.remaining, d.onField, 'nobody else comes')
}

// ---- words, as on the siege HUD's road buttons ----
assert.equal(roadsLine(['left']), 'Left road')
assert.equal(roadsLine(['left', 'center']), 'Center and left road')
assert.equal(roadsLine(['left', 'center', 'right']), 'All three roads')
assert.equal(groupsLine([{ unit: 'champion', count: 1, tier: 1 }, { unit: 'ram', count: 1, tier: 1 }, { unit: 'elementalist', count: 4, tier: 1 }]), 'Siege Champion, 1 Battering ram, 4 Elementalists')
console.log('siege-wave-director: all good')

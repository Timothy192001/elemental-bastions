import assert from 'node:assert/strict'
import { FACTION_IDS } from '../../core/index.ts'
import { starterBaseLayout } from '../../layout/index.ts'
import { GREETING, LINE_KINDS, LINE_MOST, NPC_VOICES, ProximityGreetingController, STATION_IDS, stationOf, stationsFromLayout, type Callout, type GreetingInput } from './index.ts'

// ---- the lines: short, whole, one row of text, nobody says another's
{
  const seen = new Set<string>()
  const names = new Set<string>()
  for (const f of FACTION_IDS) for (const s of STATION_IDS) {
    const v = NPC_VOICES[f][s]
    assert.ok(!names.has(v.name), `${v.name} works in one place`)
    names.add(v.name)
    for (const k of LINE_KINDS) {
      assert.ok(v.lines[k].length >= 2, `${f} ${s} ${k}: more than one line`)
      for (const t of v.lines[k]) {
        assert.ok(t.length <= LINE_MOST && /^[A-Z][ -~]*[.!?]$/.test(t), `${f} ${s}: "${t}" (${t.length})`)
        assert.ok(!seen.has(t), `said twice: "${t}"`)
        seen.add(t)
      }
    }
  }
}

// ---- the stations of every starter base: all four, and whoever stands at one hears no other
for (const f of FACTION_IDS) for (let seed = 1; seed <= 12; seed++) {
  const list = stationsFromLayout(starterBaseLayout(f, seed))
  assert.deepEqual(list.map((s) => s.id).sort(), [...STATION_IDS].sort())
  for (const a of list) {
    assert.ok(a.spots.length && a.voices.length, `${f} ${seed} ${a.id}`)
    for (const b of list) if (a !== b) for (const p of a.spots) for (const q of b.spots) assert.ok(Math.hypot(p.x - q.x, p.z - q.z) > GREETING.reach + 2, `${f} ${seed}: ${a.id} and ${b.id}`)
  }
}
assert.equal(stationOf('army'), 'training')
assert.equal(stationOf('workshop'), 'blacksmith')
for (const none of ['arena', 'citadel', 'constructor', '']) assert.equal(stationOf(none), null, none)

// ---- when they speak
const spot = (id: (typeof STATION_IDS)[number], x: number) => ({ id, spots: [{ x, z: 0 }], voices: [{ x, z: 0 }] })
const FAR = { x: 500, z: 0 }
const SMITH = { x: 0, z: 0 }
const GATE = { x: 100, z: 0 }
function visit(seed = 1) {
  const c = new ProximityGreetingController('stone', [spot('blacksmith', 0), spot('war-gate', 100)], seed)
  /** stays somewhere; the lines that began meanwhile */
  const stay = (seconds: number, at: GreetingInput): Callout[] => {
    const out: Callout[] = []
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      const was = c.current
      const now = c.update(1 / 60, at)
      if (now && now !== was) out.push(now)
    }
    return out
  }
  return { c, stay }
}

// one line a visit, over by itself, and none again for standing there
{
  const { c, stay } = visit()
  assert.equal(stay(3, FAR).length, 0)
  const [first, ...more] = stay(120, SMITH)
  assert.equal(first.kind, 'greet')
  assert.equal(first.station, 'blacksmith')
  assert.equal(more.length, 0, 'standing there says nothing more')
  assert.equal(c.current, null)
  stay(1, FAR)
  assert.equal(stay(5, SMITH)[0].kind, 'tip', 'the next visit has a tip')
}

// in and out all the time: never faster than the rest allows; on the line itself: once
{
  const { stay } = visit()
  let n = 0
  for (let i = 0; i < 60; i++) n += stay(1, SMITH).length + stay(1, FAR).length
  assert.ok(n >= 2 && n <= Math.ceil(120 / GREETING.rest), `${n} lines in two minutes`)
  const edge = visit()
  let m = 0
  for (let i = 0; i < 600; i++) m += edge.stay(0.1, { x: GREETING.reach + (i % 2 ? 0.2 : -0.2), z: 0 }).length
  assert.equal(m, 1)
}

// walking off ends it; the next station waits a moment; a corner cut at a run is no visit
{
  const { c, stay } = visit()
  assert.equal(stay(1, SMITH).length, 1)
  assert.equal(stay(0.1, GATE).length, 0)
  assert.equal(c.current, null)
  assert.equal(stay(GREETING.gap - 0.3, GATE).length, 0)
  assert.equal(stay(1, GATE).length, 1)
  assert.equal(visit().stay(0.2, SMITH).length, 0)
}

// busy: the line stops at once, nothing is said and nothing is kept for afterwards
{
  const { c, stay } = visit()
  stay(1, SMITH)
  assert.equal(c.update(1 / 60, { ...SMITH, busy: true }), null)
  assert.equal(stay(60, SMITH).length, 0)
  const b = visit()
  assert.equal(b.stay(5, { ...SMITH, busy: true }).length, 0)
  assert.equal(b.stay(60, SMITH).length, 0, 'whoever comes out of a screen is not greeted')
}

// a siege on its way: said once more in spite of the rest, also to whoever stands there, after a fight too
{
  const { c, stay } = visit()
  assert.equal(stay(20, GATE).length, 1)
  const news = stay(60, { ...GATE, siegeSoon: true })
  assert.deepEqual(news.map((l) => l.kind), ['siege'])
  assert.deepEqual(stay(5, { ...SMITH, siegeSoon: true }).map((l) => l.kind), ['siege'])
  assert.equal(c.update(1 / 60, SMITH)?.kind, undefined, 'called off')
  const b = visit()
  assert.equal(b.stay(5, { ...GATE, siegeSoon: true, busy: true }).length, 0)
  assert.equal(b.stay(5, { ...GATE, siegeSoon: true }).length, 1)
}

// every line comes round, never the same one twice running; the same seed says the same
{
  const run = (seed: number): Callout[] => {
    const { stay } = visit(seed)
    return Array.from({ length: 40 }, () => [...stay(5, SMITH), ...stay(GREETING.rest, FAR)]).flat()
  }
  const lines = run(7)
  assert.equal(lines.length, 40)
  for (const k of ['greet', 'tip'] as const) {
    const said = lines.filter((l) => l.kind === k).map((l) => l.text)
    assert.equal(new Set(said).size, NPC_VOICES.stone.blacksmith.lines[k].length)
    said.forEach((t, i) => assert.ok(t !== said[i - 1], t))
  }
  assert.deepEqual(run(7), lines)
}

// a bad frame time does no harm
{
  const { c, stay } = visit()
  for (const dt of [NaN, -1, Infinity, 0]) c.update(dt, SMITH)
  assert.equal(stay(1, SMITH).length, 1)
}
console.log('city npc dialogues: ok')

// node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/gate-defense-traps/gate-defense-traps.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { DEFENSE_TRAPS } from '../../bases/city-expansion/base-defense-traps/index.ts'
import { buildCityPerimeter, perimeterFromLayout } from '../../bases/city-details/walls-gates-towers/index.ts'
import { createCityThemeKit } from '../../bases/city-details/theme-kits/index.ts'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { CityDefense, type CityDefenseOptions } from '../../bases/integration/city-defense/defense.ts'
import { RAID } from '../../bases/integration/city-defense/raid.ts'
import { starterBaseLayout } from '../../bases/layout/index.ts'
import { GROUND as LANE, SOCKETS } from '../buildable-defense-traps/rules.ts'
import { TRAP_SPOTS } from '../combat-siege/adapters/traps.ts'
import { PADS, TRAPS as PAD_TRAPS } from '../siege-tower-traps/rules.ts'
import plugin from './register.ts'
import { GROUND, GateTraps, KINDS, RISE, SINK, SITES, TRAPS, type TrapBlow, type TrapFoe } from './rules.ts'
import { GateWorks } from './works.ts'

// ---- where they come up: on nobody else's ground, before the gate and out of its way ----

/** Is there room between one of ours, with all it reaches, and theirs? */
const clear = (s: { x: number; z: number }, o: { x: number; z: number }, halfX: number, halfZ: number): boolean =>
  Math.abs(s.x - o.x) > GROUND.hx + GROUND.reach + halfX || Math.abs(s.z - o.z) > GROUND.hz + GROUND.reach + halfZ
for (const s of SITES) {
  assert.ok(s.z - GROUND.hz > RAID.gate + 2 && s.z < RAID.from, 'on the road')
  for (const p of PADS) for (const t of Object.values(PAD_TRAPS)) assert.ok(clear(s, p, t.hx + t.reach, t.hz + t.reach), `${s.x},${s.z}: clear of the pad ${p.id}`)
  for (const t of TRAP_SPOTS) {
    const { hx, hz, r } = DEFENSE_TRAPS[t.kind].reach
    assert.ok(clear(s, t, hx + r, hz + r), `${s.x},${s.z}: clear of ${t.kind}`)
  }
  for (const o of SOCKETS) assert.ok(clear(s, o, LANE.hx + LANE.reach, LANE.hz + LANE.reach))
  for (const o of SITES) if (o !== s) assert.ok(clear(s, o, GROUND.hx + GROUND.reach, GROUND.hz + GROUND.reach))
}

// ---- the rules ----

const foe = (id: number, x: number, z: number, more: Partial<TrapFoe> = {}): TrapFoe => ({ id, x, y: 0, z, r: 0.45, hp: 100, ...more })
const at = SITES[0]
for (const kind of KINDS) {
  const s = TRAPS[kind]
  const run = (foes: TrapFoe[], seconds: number, step = 1 / 60) => {
    const hits: { id: number; at: number; blow: TrapBlow }[] = []
    const said: string[] = []
    let now = 0
    const all = new GateTraps({ hurt: (id, blow) => hits.push({ id, at: now, blow: { ...blow } }), onEvent: (w) => w !== 'beat' && said.push(w) })
    all.lay(kind, [])
    for (; now < seconds; now += step) all.update(step, foes)
    return { hits, said, all, t: all.of(kind) }
  }
  assert.equal(run([foe(1, at.x, at.z, { y: 2 })], 5).t.phase, 'armed', 'not from the air')
  assert.equal(run([foe(1, at.x, at.z, { hp: 0 })], 5).t.phase, 'armed', 'not by the fallen')
  assert.equal(run([foe(1, at.x + 4, at.z)], 5).t.phase, 'armed', 'not from beside it')
  const per = s.every ? Math.round(s.active / s.every) : 1
  for (const step of [1 / 120, 1 / 30, 0.1, 0.5]) {
    const { hits, said } = run([foe(1, at.x, at.z), foe(2, at.x + GROUND.hx + GROUND.reach, at.z)], RISE + s.fuse + s.active + SINK + 3, step)
    assert.deepEqual(said, ['laid', 'stepped', 'fired'], `${kind}: once at a step of ${step}`)
    assert.deepEqual([1, 2].map((id) => hits.filter((h) => h.id === id).length), [per, per], `${kind}: ${per} hits at ${step}`)
  }
  const { hits } = run([foe(1, at.x, at.z)], 4)
  assert.ok(hits[0].at >= RISE + s.fuse - 1 / 30, 'not before it is up')
  const { blow } = hits[0]
  assert.ok(blow.dirZ > 0.9 && Math.abs(Math.hypot(blow.dirX, blow.dirZ) - 1) < 1e-9, 'away from the gate')
  if (kind === 'frost-snare') assert.ok(blow.stagger > 1 && blow.slow > 0 && blow.drag > 0.5)
  if (kind === 'oil-trench') assert.ok(blow.burn > 0 && per > 5)
  if (kind === 'push-ward') assert.ok(blow.knock > 10 && per > 1)
  if (kind === 'stone-spikes') assert.ok(blow.damage > TRAPS['frost-snare'].damage * 2 && blow.launch > 0)

  // one of a kind; made anew, it can be laid again
  const again = run([foe(1, at.x, at.z)], RISE + s.fuse + s.active + SINK + 0.3)
  assert.equal(again.t.phase, 'restock')
  assert.ok(again.t.site < 0 && !again.all.lay(kind, []), 'not while it is made')
  assert.ok(again.all.wait(again.t) > 0 && again.all.wait(again.t) <= s.restock)
  again.all.update(s.restock, [])
  assert.equal(again.t.phase, 'ready')
  assert.ok(again.all.lay(kind, []) && !again.all.lay(kind, []), 'one at a time')
}

{
  // every one finds a place of its own; and it is before the raiders, not behind them
  const all = new GateTraps({ hurt: () => undefined })
  for (const k of KINDS) assert.ok(all.lay(k, []))
  assert.equal(new Set(all.traps.map((t) => t.site)).size, KINDS.length)
  assert.equal(all.siteFor([]), -1)
  const late = new GateTraps({ hurt: () => undefined })
  assert.ok(late.lay('push-ward', [foe(1, 0, 60), foe(2, 1, 61), foe(3, 0, 58, { hp: 0 })]))
  assert.equal(late.of('push-ward').z, Math.min(...SITES.map((s) => s.z)))
}

// ---- over a real raid ----

const quiet = new Proxy({}, { get: () => () => undefined }) as unknown as CityDefenseOptions['cards']
const frame = { player: null, camera: { from: { x: 0, y: 5, z: 20 }, dir: { x: 0, y: 0, z: 1 } } }

function city(faction: FactionId, seed = 1): CityDefense {
  const layout = starterBaseLayout(faction, 1)
  const walls = buildCityPerimeter(perimeterFromLayout(layout, { textureSize: 64, detail: 'lite' }))
  const materials = new Map<string, THREE.Material>()
  walls.group.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | undefined
    if (m) materials.set(m.name, m)
  })
  return new CityDefense({ faction, layout, seed, quality: 'low', shadows: false, colliders: [], materials, kit: createCityThemeKit({ faction, seed: 1, textureSize: 64 }), cards: quiet })
}

{
  const d = city('stone')
  const before = Object.keys(d.raid).sort()
  const w = new GateWorks(d)
  const meshes = w.looks.group.children as THREE.Mesh[]
  let triangles = 0
  for (const m of meshes) {
    triangles += (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3
    m.geometry.computeBoundingBox()
    const b = m.geometry.boundingBox!
    assert.ok([...b.min.toArray(), ...b.max.toArray()].every(Number.isFinite))
  }
  assert.ok(meshes.length <= 10 && triangles < 6000, `${meshes.length} calls, ${triangles} triangles`)
  const drawn = (): number => meshes.filter((m) => m.visible).length
  d.update(1 / 30, frame)
  assert.equal(drawn(), 0, 'a raid without any draws nothing')
  for (const k of KINDS) assert.ok(w.lay(k), k)
  d.update(1 / 30, frame)
  assert.equal(drawn(), 10, 'their shafts of light too')
  for (let i = 0; i < 90; i++) d.update(1 / 30, frame)
  assert.equal(drawn(), 9, 'which go out')
  assert.ok(d.raid.sound())
  let [held, burnt, thrown] = [false, false, false]
  for (let s = 0; s < 40 && !d.raid.over; s += 1 / 30) {
    d.update(1 / 30, frame)
    for (const r of d.raid.raiders) {
      held ||= r.slow > 0 && r.drag === TRAPS['frost-snare'].drag
      burnt ||= r.burn > 0
      thrown ||= r.vz > 4
    }
  }
  assert.ok(w.fired >= KINDS.length && held && burnt && thrown, `fired ${w.fired}, held ${held}, burnt ${burnt}, thrown ${thrown}`)
  // taken off under somebody else's wrapping it only passes on; without one nothing is left
  const mine = d.raid.update
  d.raid.update = (dt) => mine.call(d.raid, dt)
  w.dispose()
  const { fired } = w
  d.update(1, frame)
  assert.equal(w.fired, fired)
  assert.equal(d.group.getObjectByName('gate-defense-traps'), undefined)
  delete (d.raid as { update?: unknown }).update
  new GateWorks(d).dispose()
  assert.deepEqual(Object.keys(d.raid).sort(), before)
  d.dispose()
}

// ---- whole raids nobody else helps in: laid as often as can be they are felt, and win none alone (`all`: every faction) ----

{
  const play = (f: FactionId, traps: boolean) => {
    const d = city(f)
    const w = traps ? new GateWorks(d) : null
    let seconds = 0
    for (; seconds < 500 && !d.raid.over; seconds += 1 / 12) {
      if (w) for (const k of KINDS) w.lay(k)
      d.update(1 / 12, frame)
    }
    const out = { phase: d.raid.phase, felled: d.raid.felled, seconds: Math.round(seconds), fired: w?.fired ?? 0 }
    w?.dispose()
    d.dispose()
    return out
  }
  const { argv } = (globalThis as unknown as { process: { argv: string[] } }).process
  for (const f of argv[2] === 'all' ? FACTION_IDS : (['tide'] as const)) {
    const [none, four] = [play(f, false), play(f, true)]
    console.log(f, JSON.stringify({ none, four }))
    assert.ok(four.felled > none.felled && four.seconds > none.seconds, `${f}: felt`)
    assert.equal(four.phase, 'lost', `${f}: no raid is won by traps`)
  }
}

{
  // the plugin: asks for nothing outside the base
  const heard: string[] = []
  Object.assign(globalThis, { window: { addEventListener: (n: string) => heard.push(`+${n}`), removeEventListener: (n: string) => heard.push(`-${n}`) } })
  const off = plugin.mount!({} as never) as () => void
  plugin.update!({ mode: 'duel', hook: () => { throw new Error('not asked') } } as never, 0.016)
  plugin.update!({ mode: 'city', hook: () => null } as never, 0.016)
  off()
  assert.deepEqual(heard, ['+keydown', '-keydown'])
  assert.equal(plugin.id, 'gate-defense-traps')
}
console.log('gate-defense-traps ok')

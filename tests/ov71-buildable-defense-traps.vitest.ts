// OV-71: the traps a defender places themselves, by the rules alone, in the real raid on the walkable city and in the real
// match of a War Gate siege. (docs/LESSONS_LEARNED.md: a folder's own node test runs only if something calls it.)
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import * as THREE from 'three'
import * as YUKA from 'yuka'
import { describe, expect, it, vi } from 'vitest'
import { DEFENSE_TRAPS } from '../src/bases/city-expansion/base-defense-traps/trapCatalog.ts'
import { buildCityPerimeter, perimeterFromLayout } from '../src/bases/city-details/walls-gates-towers/index.ts'
import { createCityThemeKit } from '../src/bases/city-details/theme-kits/index.ts'
import type { FactionId } from '../src/bases/core/index.ts'
import { CityDefense, type CityDefenseOptions } from '../src/bases/integration/city-defense/index.ts'
import { FACE, siegeMap } from '../src/bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { starterBaseLayout } from '../src/bases/layout/index.ts'
import { generateAiBase } from '../src/bases/matchmaking/ai-bases/index.ts'
import { isOpen, laneAt } from '../src/bases/siege/field/index.ts'
import { yukaSteering, type YukaLib } from '../src/bases/siege/squads/index.ts'
import { TRAP_SPOTS } from '../src/features/combat-siege/adapters/traps.ts'
import { RUINED_PLAIN } from '../src/game/map-defs.ts'
import { registerMap, useMap } from '../src/game/maps.ts'
import { surfaceAt } from '../src/game/terrain.ts'
import { meet } from '../src/features/ov71-buildable-defense-traps/hand.ts'
import { TrapLooks } from '../src/features/ov71-buildable-defense-traps/looks.ts'
import { RAID_OWN, ROAD, RaidFront, TAKEN, openRoad } from '../src/features/ov71-buildable-defense-traps/raid.ts'
import plugin from '../src/features/ov71-buildable-defense-traps/register.ts'
import { KINDS, RULES, TRAPS, TrapField, type Body, type Trap, type TrapHost } from '../src/features/ov71-buildable-defense-traps/rules.ts'
import { SIEGE_BLOWS, SIEGE_PLACE, SiegeFront, groundOf } from '../src/features/ov71-buildable-defense-traps/siege.ts'

const HERE = 'src/features/ov71-buildable-defense-traps'
const DT = 1 / 30
const spot = () => ({ x: 0, z: 0, ok: false })
const anywhere = () => true
const foe = (x: number, z: number, more: Partial<Body> = {}): Body => ({ id: 1, x, z, r: 0.4, hp: 100, ...more })

function field(more: Partial<TrapHost> = {}) {
  const struck: { trap: Trap; id: number; dirX: number; dirZ: number }[] = []
  const heard: string[] = []
  const f = new TrapField({ hurt: (trap, b, dirX, dirZ) => void struck.push({ trap, id: b.id, dirX, dirZ }), event: (what, t) => void heard.push(`${what} ${t.kind}`), ...more })
  const run = (seconds: number, bodies: readonly Body[] = []): void => {
    for (let t = 0; t < seconds - 1e-9; t += DT) f.update(DT, bodies)
  }
  return { f, struck, heard, run }
}

describe('the rules', () => {
  it('laid, it arms; stepped on, the fuse tells; it goes off once, cools and is armed again', () => {
    for (const kind of KINDS) {
      const { f, struck, heard, run } = field()
      const spec = TRAPS[kind]
      const t = f.lay(kind, 4, 5)!
      run(spec.arm - 0.1, [foe(4, 5)])
      expect(t.phase, 'not before it has armed').toBe('arming')
      run(0.2)
      expect(t.phase).toBe('armed')
      run(5, [foe(4 + spec.trigger + 0.6, 5)])
      expect(t.phase, 'beside it').toBe('armed')
      f.update(DT, [foe(4.5, 5)])
      expect(t.phase, 'the telegraph').toBe('fuse')
      run(spec.fuse - 2 * DT, [foe(4.5, 5)])
      expect(struck, 'nobody is hurt while it tells').toHaveLength(0)
      run(4 * DT, [foe(4.5, 5), foe(4 - spec.reach, 5, { id: 2 }), foe(4, 5 + spec.reach + 1, { id: 3 })])
      expect(struck.map((s) => s.id), 'everybody in reach, once').toEqual([1, 2])
      expect(struck[0].dirX).toBeCloseTo(1)
      run(spec.active + spec.cool - 0.5, [foe(4, 5)])
      expect(t.phase, 'it cools').toBe('cooling')
      expect(struck).toHaveLength(2)
      run(1)
      expect(t.phase).toBe('armed')
      expect(heard).toEqual([`laid ${kind}`, `armed ${kind}`, `stepped ${kind}`, `fired ${kind}`, `armed ${kind}`])
    }
  })

  it('the dead and those high in the air do not set it off', () => {
    const { f, run } = field()
    const t = f.lay('stone-spikes', 0, 0)!
    run(2)
    run(1, [foe(0, 0, { hp: 0 }), foe(0, 0, { y: 2 })])
    expect(t.phase).toBe('armed')
  })

  it('two of a kind; one more moves the oldest, and its cool-down goes with it', () => {
    const { f, run } = field()
    const a = f.lay('ember-mine', 0, 0)!
    const b = f.lay('ember-mine', 5, 0)!
    run(2)
    f.update(DT, [foe(0, 0)])
    expect(f.next('ember-mine'), 'one that is going off stays where it is').toBe(b)
    run(TRAPS['ember-mine'].fuse + TRAPS['ember-mine'].active + 1)
    expect(a.phase).toBe('cooling')
    const left = a.rest
    expect(f.lay('ember-mine', 10, 0)).toBe(a)
    run(TRAPS['ember-mine'].arm + 0.1)
    expect(a.phase, 'moving it is no way round the cool-down').toBe('cooling')
    run(left)
    expect(a.phase).toBe('armed')
    expect(f.traps).toHaveLength(KINDS.length * RULES.each)
  })

  it('finds the nearest free place, keeps them apart, and says when there is none', () => {
    const { f } = field()
    const out = spot()
    f.lay('frost-snare', 0, 0)
    f.find('ember-mine', 0.1, 0.1, anywhere, out)
    expect(out.ok).toBe(true)
    expect(Math.hypot(out.x, out.z)).toBeGreaterThanOrEqual(RULES.apart)
    expect(f.lay('ember-mine', 0.5, 0), 'never one on another').toBeNull()
    expect(f.lay('ember-mine', out.x, out.z)).not.toBeNull()
    expect(f.find('ember-mine', 50, 50, () => false, out).ok).toBe(false)
  })

  it('a finger points at the ground it is over, slopes too', () => {
    const slope = (x: number, z: number): number => z * 0.1 + Math.sin(x) * 0.2
    const eye = new THREE.Vector3(1, 9, -3)
    const way = new THREE.Vector3(0.1, -0.25, 1).normalize()
    const at = meet(eye, way, slope, spot())!
    const t = (at.z - eye.z) / way.z
    expect(eye.y + way.y * t).toBeCloseTo(slope(at.x, at.z), 1)
    expect(meet(eye, new THREE.Vector3(0, 1, 0), slope, spot()), 'at the sky: nowhere').toBeNull()
  })
})

// ---- the raid on the walkable city ----

const quiet = new Proxy({}, { get: () => () => 0 }) as unknown as CityDefenseOptions['cards']
const frame = { player: null, camera: { from: { x: 0, y: 5, z: 20 }, dir: { x: 0, y: 0, z: 1 } } }
function city(faction: FactionId): CityDefense {
  const layout = starterBaseLayout(faction, 1)
  const walls = buildCityPerimeter(perimeterFromLayout(layout, { textureSize: 64, detail: 'lite' }))
  const materials = new Map<string, THREE.Material>()
  walls.group.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | undefined
    if (m) materials.set(m.name, m)
  })
  return new CityDefense({ faction, layout, seed: 1, quality: 'low', shadows: false, colliders: [], materials, kit: createCityThemeKit({ faction, seed: 1, textureSize: 64 }), cards: quiet })
}

/** Lays what may be laid, spread over the road or the lanes. */
function layAll(front: { field: TrapField; open: (x: number, z: number) => boolean }, places: readonly (readonly [number, number])[]): void {
  const out = spot()
  places.forEach(([x, z], i) => {
    const kind = KINDS[i % KINDS.length]
    if (front.field.find(kind, x, z, front.open, out).ok) front.field.lay(kind, out.x, out.z)
  })
}

describe('the raid', () => {
  it('no place is another trap\'s, and there is one near wherever the road is pointed at', () => {
    TRAP_SPOTS.forEach((s, i) => {
      const { hx, hz, r } = DEFENSE_TRAPS[s.kind].footprint
      expect(RAID_OWN[i], s.kind).toEqual({ x: s.x, z: s.z, hx: hx + r, hz: hz + r })
    })
    const { f } = field()
    const out = spot()
    let near = 0
    let asked = 0
    for (let z = ROAD.from; z <= ROAD.to; z += 1) for (let x = -8; x <= 8; x += 1) {
      asked++
      f.find('ember-mine', x, z, openRoad, out)
      if (!out.ok) continue
      near++
      for (const b of TAKEN) expect(Math.hypot(Math.max(0, Math.abs(out.x - b.x) - b.hx), Math.max(0, Math.abs(out.z - b.z) - b.hz)), `${out.x}, ${out.z} and ${b.x}, ${b.z}`).toBeGreaterThanOrEqual(RULES.pad)
    }
    expect(near / asked).toBeGreaterThan(0.95)
  })

  it('raiders set them off; they are felt, win no raid alone, and leave no trace', () => {
    const play = (traps: boolean) => {
      const d = city('tide')
      const before = Object.keys(d.raid).sort()
      const front = traps ? new RaidFront(d) : null
      let held = false
      let burnt = false
      let seconds = 0
      for (; seconds < 500 && !d.raid.over; seconds += 1 / 12) {
        if (front && front.field.next('ember-mine')?.phase === 'free') layAll(front, [[0, 91], [-7, 78], [7, 72], [0, 71], [7, 85], [-7, 58]])
        d.update(1 / 12, frame)
        for (const r of d.raid.raiders) {
          held ||= r.stun > 1
          burnt ||= r.burn > 0
        }
      }
      const out = { phase: d.raid.phase, felled: d.raid.felled, seconds, fired: front?.field.fired ?? 0, held, burnt }
      front?.dispose()
      expect(d.group.getObjectByName('ov71-traps')).toBeUndefined()
      expect(Object.keys(d.raid).sort()).toEqual(before)
      d.dispose()
      return out
    }
    const [without, with6] = [play(false), play(true)]
    console.log('raid', JSON.stringify({ without, with6 }))
    expect(with6.fired).toBeGreaterThan(6)
    expect(with6.held && with6.burnt).toBe(true)
    expect(with6.felled).toBeGreaterThan(without.felled)
    expect(with6.phase, 'no raid is won by traps alone').toBe('lost')
  }, 90_000)
})

// ---- a siege ----

function siege(seed: number, trophies = 800, attacker: FactionId = 'flame', defender: FactionId = 'stone'): SiegeMatch {
  const base = generateAiBase(trophies, seed, defender)
  const m = new SiegeMatch({
    seed, attacker, defender, attackers: generateAiBase(trophies, seed + 77, attacker).garrison, defenders: base.garrison, wallLevel: base.wallLevel, turretLevel: base.turretLevel,
    player: null, trophies: { attack: trophies, defend: trophies }, steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  m.begin()
  return m
}
const LANES = [[0, 12], [35, 14], [-36, 14], [1, 26], [36, 26], [-38, 26]].map(([x, out]) => [x, FACE - out] as const)

describe('the siege', () => {
  it('they lie on the roads before the wall, clear of its rocks and of the base\'s own traps', () => {
    const m = siege(11)
    const out = spot()
    const { f } = field()
    const open = groundOf(m)
    let ok = 0
    for (let x = -50; x <= 50; x += 2) for (let z = FACE - 70; z <= FACE + 6; z += 2) {
      if (!f.find('stone-spikes', x, z, open, out).ok) continue
      ok++
      expect(out.z).toBeLessThanOrEqual(FACE - SIEGE_PLACE.wall)
      expect(out.z).toBeGreaterThanOrEqual(FACE - SIEGE_PLACE.out)
      for (const t of m.traps.traps) expect(Math.hypot(t.x - out.x, t.z - out.z)).toBeGreaterThanOrEqual(SIEGE_PLACE.own)
    }
    expect(ok).toBeGreaterThan(100)
    expect(open(0, FACE + 5), 'not inside the base').toBe(false)
    // (as the field itself has it)
    for (let x = -50; x <= 50; x += 1.5) for (let z = FACE - 58; z < FACE - 4; z += 1.5) {
      if (open(x, z)) expect(laneAt(m.ground.field, x, z) !== null && isOpen(m.ground.field, x, z, RULES.pad), `${x}, ${z}`).toBe(true)
    }
  })

  it('soldiers are struck, slowed and held, and the match goes on to its end', () => {
    const play = (seed: number, traps: boolean) => {
      const m = siege(seed)
      const front = traps ? new SiegeFront(m, new THREE.Scene(), () => 0, false) : null
      if (front) layAll(front, LANES)
      let slowed = false
      let bursts = 0
      let t = 0
      for (; t < 600 && !m.result; t += DT) {
        m.step(DT)
        front?.step(DT)
        for (const e of m.events) if (e.from === 'traps' && e.e.type === 'burst') bursts++
        m.events.length = 0
        slowed ||= m.traps.slowed.size > 0
      }
      expect(m.result, 'it ends').toBeTruthy()
      front?.dispose()
      return { winner: m.result!.winner, left: m.own('attacker').left, stage1: m.result!.stage1Time, fired: front?.field.fired ?? 0, hits: front?.field.hits ?? 0, slowed, bursts }
    }
    const seeds = [11, 24, 50]
    const all = seeds.map((s) => ({ s, without: play(s, false), with6: play(s, true) }))
    for (const a of all) console.log('siege', a.s, JSON.stringify(a.without), JSON.stringify(a.with6))
    for (const { with6 } of all) {
      expect(with6.fired).toBeGreaterThan(0)
      expect(with6.hits).toBeGreaterThan(0)
      expect(with6.bursts).toBeGreaterThanOrEqual(with6.fired)
    }
    expect(all.some((a) => a.with6.slowed)).toBe(true)
  }, 120_000)
})

describe('the siege\'s engines', () => {
  it('a ram that rolls up the gate road sets one off and is hurt', () => {
    const m = siege(11)
    // (as `siege-ram-catapult` lays its engines over the match)
    const ram = { id: 340_000, x: 0, z: FACE - 30, r: 1.2, tall: 2, thing: true }
    let hurt = 0
    const { heroTargets, strikeAt } = m
    m.heroTargets = (side) => [...heroTargets.call(m, side), ...(side === 'defender' ? [ram] : [])]
    m.strikeAt = (side, id, damage, ...rest) => (id === ram.id ? (hurt += damage) > 0 : strikeAt.call(m, side, id, damage, ...rest))
    const front = new SiegeFront(m, new THREE.Scene(), () => 0, false)
    layAll(front, [[0, FACE - 12]])
    for (let t = 0; t < 14; t += DT) {
      ram.z += 1.8 * DT
      front.step(DT)
    }
    expect(front.field.fired).toBe(1)
    expect(hurt).toBe(SIEGE_BLOWS['ember-mine'].damage)
    front.dispose()
  })
})

// ---- what it costs, and what it may not do ----

describe('the cost', () => {
  const uploads = (root: THREE.Object3D): number => {
    let n = 0
    root.traverse((o) => {
      if (!(o instanceof THREE.InstancedMesh)) return
      n += o.instanceMatrix.version + (o.instanceColor?.version ?? 0)
      for (const a of Object.values(o.geometry.attributes)) n += (a as THREE.BufferAttribute).version ?? 0
    })
    return n
  }
  function scene() {
    const root = new THREE.Group()
    const looks = new TrapLooks(root, { ground: (x, z) => x * 0.02 + z * 0.01, lift: 0.1, cards: null, shadows: false })
    const { f, run } = field({ hurt: () => {}, event: (what, t) => (what === 'laid' ? looks.laid(t) : what === 'fired' && looks.fired(t)) })
    for (let i = 0; i < 6; i++) f.lay(KINDS[i % 3], i * 4, 0)
    return { root, looks, f, run }
  }

  it('five draw calls at most, a few thousand triangles, no light', () => {
    const { root, looks, f } = scene()
    looks.hold('ember-mine', 0, 9, true, 2.6)
    looks.update(f, DT)
    const meshes: THREE.InstancedMesh[] = []
    let lights = 0
    root.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) meshes.push(o)
      if (o instanceof THREE.Light) lights++
    })
    const triangles = meshes.reduce((n, m) => n + (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3 * m.instanceMatrix.count, 0)
    console.log('looks', meshes.length, 'calls', triangles, 'triangles at the very most')
    expect(meshes).toHaveLength(5)
    expect(lights).toBe(0)
    expect(triangles).toBeLessThan(6000)
    expect(meshes[0].count, 'six on the ground and one in the hand').toBe(7)
    for (const m of meshes) {
      m.geometry.computeBoundingBox()
      expect(Object.values(m.geometry.boundingBox!.max).every(Number.isFinite)).toBe(true)
    }
    looks.hold(null)
    looks.update(f, DT)
    expect(meshes[0].count).toBe(6)
    looks.dispose()
    expect(root.children).toHaveLength(0)
  })

  it('armed and waiting they send nothing to the card; gone off, they do', () => {
    const { root, looks, f, run } = scene()
    for (let i = 0; i < 120; i++) {
      run(DT)
      looks.update(f, DT)
    }
    const rest = uploads(root)
    for (let i = 0; i < 300; i++) {
      run(DT)
      looks.update(f, DT)
    }
    expect(uploads(root) - rest).toBe(0)
    for (let i = 0; i < 30; i++) {
      run(DT, [foe(0, 0)])
      looks.update(f, DT)
    }
    expect(uploads(root) - rest).toBeGreaterThan(20)
    looks.dispose()
  })

  it('under 6,000 bytes a tick with one in the hand, pointing somewhere else on the siege\'s own ground each time', () => {
    const map = siegeMap('stone', 'earth', RUINED_PLAIN)
    registerMap(map)
    useMap(map.id)
    const m = siege(11)
    const { looks, f } = scene()
    const real = new TrapLooks(new THREE.Group(), { ground: surfaceAt, lift: 0.05, cards: null, shadows: false })
    const open = groundOf(m)
    const [eye, way, at, out] = [new THREE.Vector3(0, surfaceAt(0, FACE - 2) + 4, FACE - 2), new THREE.Vector3(), spot(), spot()]
    let n = 0
    let found = 0
    let y = surfaceAt(0, FACE - 10)
    const go = (ticks: number): void => {
      for (let i = 0; i < ticks; i++) {
        n++
        way.set(Math.sin(n * 0.7) * 0.6, -0.15 - 0.1 * Math.sin(n), -1).normalize()
        const hit = meet(eye, way, surfaceAt, at, y)
        if (hit && f.find('ember-mine', hit.x, hit.z, open, out).ok) found++
        y = real.hold('ember-mine', out.x, out.z, out.ok, 2.6)
        real.update(f, DT)
      }
    }
    // (as in a fight that has gone on for a while: until then the engine itself makes the rubbish)
    go(6000)
    const bytes = Array.from({ length: 41 }, () => {
      const was = process.memoryUsage().heapUsed
      go(200)
      return (process.memoryUsage().heapUsed - was) / 200
    }).sort((a, b) => a - b)
    console.log('bytes a tick, carried', Math.round(bytes[20]), 'the worst', Math.round(bytes[40]), `found ${found} of ${n}`)
    expect(found / n).toBeGreaterThan(0.3)
    expect(bytes[20]).toBeLessThan(6000)
    looks.dispose()
    real.dispose()
  })

  it('under 6,000 bytes a tick, with all of them going off again and again', () => {
    const { looks, f } = scene()
    const foes = Array.from({ length: 40 }, (_, i) => foe((i % 6) * 4, 0, { id: i, hp: 9e9 }))
    const none: Body[] = []
    const measure = (bodies: Body[]): number => {
      const tries: number[] = []
      for (let k = 0; k < 9; k++) {
        const was = process.memoryUsage().heapUsed
        for (let i = 0; i < 2000; i++) {
          f.update(DT, bodies)
          looks.update(f, DT)
        }
        tries.push((process.memoryUsage().heapUsed - was) / 2000)
      }
      // (the middle of nine: a collection in between makes one of them negative)
      return tries.sort((a, b) => a - b)[4]
    }
    measure(foes)
    const [fought, waited] = [measure(foes), measure(none)]
    console.log('bytes a tick', { fought: Math.round(fought), waited: Math.round(waited) })
    expect(fought).toBeLessThan(1500)
    expect(waited).toBeLessThan(1500)
    looks.dispose()
  })
})

describe('the plugin', () => {
  it('is on in the base and in a siege only, and asks for nothing elsewhere', () => {
    expect(plugin.id).toBe('ov71-buildable-defense-traps')
    expect(plugin.modes).toEqual(['city', 'base', 'siege'])
    const heard: string[] = []
    vi.stubGlobal('window', { addEventListener: (n: string) => heard.push(`+${n}`), removeEventListener: (n: string) => heard.push(`-${n}`) })
    const off = plugin.mount!({} as never) as () => void
    plugin.update!({ mode: 'duel', hook: () => { throw new Error('not asked') } } as never, 0.016)
    plugin.update!({ mode: 'city', hook: () => null } as never, 0.016)
    off()
    vi.unstubAllGlobals()
    expect(heard).toEqual(['+keydown', '-keydown'])
  })

  it('uses none of the words that are not ours', () => {
    const words = new RegExp(['ava' + 'tar', 'be' + 'nd'].join('|'), 'i')
    const files = [...readdirSync(HERE, { recursive: true }).map((f) => join(HERE, String(f))).filter((f) => /\.(ts|md|cjs)$/.test(f)), 'tests/ov71-buildable-defense-traps.vitest.ts']
    expect(files.length).toBeGreaterThan(8)
    for (const f of files) expect(readFileSync(f, 'utf8'), f).not.toMatch(words)
  })
})

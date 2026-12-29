// The crews of a base siege's turrets (src/features/siege-gun-crews): hands on their machine through a whole reload, soles on the
// platform, a fall that stays on it, the decks of the yard, what is read of the siege's private parts, and what a frame leaves behind.
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { BONE, BONES, FOOT, JOINT, P, RigSolver, newCloth, newPose } from '../src/bases/city-details/living-citizens/rig.ts'
import { FACTION_IDS, type FactionId } from '../src/bases/core/index.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { INNER, createInner } from '../src/bases/siege/inner/index.ts'
import { SiegeTurretVisuals } from '../src/bases/siege/turrets-visuals/index.ts'
import { CREW, crewPose, makeCrewPose, type TurretView } from '../src/bases/siege/turrets-visuals/rules.ts'
import type { Shape } from '../src/features/hero-grade-npcs/bake.ts'
import { GunCrews, MOST, type Wardrobe } from '../src/features/siege-gun-crews/crews.ts'
import { DECK, drawDeck } from '../src/features/siege-gun-crews/deck.ts'
import { SUNK, YARD, floor, level, muster, type Muster } from '../src/features/siege-gun-crews/register.ts'
import { SIZE, TRACK, tracksOf } from '../src/features/siege-gun-crews/tracks.ts'
import { FALL, fallTurn, lookOf, pose, worksOf } from '../src/features/siege-gun-crews/rules.ts'

beforeAll(() => {
  // A picture never arrives in node: the loader only needs something to hang its listeners on.
  if (!('document' in globalThis)) Object.assign(globalThis, { document: { createElementNS: () => ({ addEventListener() {}, removeEventListener() {} }) } })
})

const shape = (): Shape => ({
  position: new Float32Array([0, 0, 0, 0.2, 0, 0, 0, 1.7, 0]), normal: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]), uv: new Float32Array(6), bone: new Float32Array(9), part: new Float32Array(6),
  surf: new Float32Array(12).fill(0.5), hero: new Float32Array(12), heroUv: new Float32Array(6), index: new Uint32Array([0, 1, 2]),
})
const wardrobe = (faction: FactionId): Wardrobe => {
  const flat = new THREE.Texture()
  return { faction, hero: { pictures: { skin: flat, skinNormal: null, eyes: flat, hair: flat } }, shape } as unknown as Wardrobe
}
const turret = (kind: FactionId, o: Partial<{ -readonly [K in keyof TurretView]: TurretView[K] }> = {}) => ({ id: 'a', kind, x: 0, y: 4, z: 0, yaw: 0, phase: 'ready' as TurretView['phase'], timer: 0, ...o })
const eye = new THREE.Matrix4().makeTranslation(0, 4, 6) // (looks along -z, at them)

let on: Muster | null = null
afterEach(() => {
  on?.undo()
  on = null
})

describe('at work', () => {
  for (const kind of FACTION_IDS) it(`${kind}: hands where the machine wants them, elbows bent, boots on the platform`, () => {
    const w = makeCrewPose(), p = newPose(), solver = new RigSolver(), look = { yaw: 0, pitch: 0 }
    for (const [i, keys] of CREW[kind].entries()) {
      const cloth = newCloth(), works = worksOf(kind, i > 0)
      let worst = 0
      for (let u = 0; u <= 1; u += 0.01) {
        crewPose(keys, u, u * 3, w)
        pose(p, w, lookOf(w, u === 1, u * 3, 0.4, look), works)
        solver.solve(p, cloth, 0, 0.03)
        expect(p.every(Number.isFinite)).toBe(true)
        for (const [side, o] of [['propL', 0], ['propR', 3]] as const) {
          const at = solver.pos[BONE[side]]
          worst = Math.max(worst, works < 0 ? 0 : Math.hypot(at[0] - w.hands[o], at[1] - w.hands[o + 1], at[2] - w.hands[o + 2]))
        }
        for (const s of ['L', 'R'] as const) {
          expect(solver.jointAngle(`arm${s}`, `fore${s}`, `hand${s}`)).toBeLessThan(170)
          expect(solver.pos[BONE[`foot${s}`]][1]).toBeGreaterThan(0.07)
        }
        for (const f of [P.fL, P.fR]) expect(p[f + FOOT.y]).toBeLessThan(0.3)
        expect(Math.abs(look.yaw)).toBeLessThanOrEqual(1.05)
      }
      // (a hand's breadth, where somebody stoops for a pot on the ground)
      expect(worst).toBeLessThan(0.12)
    }
  })

  it('they look out over the field while the machine stands loaded', () => {
    const w = makeCrewPose(), look = { yaw: 0, pitch: 0 }
    crewPose(CREW.stone[1], 1, 0, w) // (at the windlass, side on to the field)
    let sum = 0
    for (let t = 0; t < 60; t++) sum += lookOf(w, true, (t / 60) * Math.PI * 2, 0.5, look).yaw
    expect(sum / 60).toBeLessThan(-0.7)
  })
})

it('what is recorded runs on without a jump, and the standing goes round', () => {
  const at = (t: Float32Array, i: number, b: number): number[] => {
    const o = ((i * SIZE) % t.length) + b * 12, r = JOINT[BONES[b]]
    return [0, 4, 8].map((k) => t[o + k] * r[0] + t[o + k + 1] * r[1] + t[o + k + 2] * r[2] + t[o + k + 3])
  }
  // (m a joint goes between two moments, a twenty-fifth of a second in a fall, where an elbow swings out at 8 m/s; what is held has no joint)
  for (const kind of FACTION_IDS) for (const { work, rest, fall } of tracksOf(kind)) for (const [name, t, n, most] of [['work', work, TRACK.work, 0.16], ['rest', rest, TRACK.rest + 1, 0.03], ['fall', fall, TRACK.fall, 0.36]] as const) {
    let worst = 0
    for (let i = 1; i < n; i++) for (let b = 0; b < BONE.propR; b++) {
      const p = at(t, i, b), q = at(t, i - 1, b)
      worst = Math.max(worst, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]))
    }
    expect(worst, `${kind} ${name}`).toBeGreaterThan(0)
    expect(worst, `${kind} ${name}`).toBeLessThan(most)
  }
})

it('whoever falls lies along the parapet, not over it', () => {
  for (const kind of FACTION_IDS) for (const keys of CREW[kind]) for (const k of keys) {
    const [, x, z, yaw] = k, a = yaw + fallTurn(x, z, yaw)
    for (const s of [1, -1]) expect(Math.hypot(x + Math.sin(a) * s, z + Math.cos(a) * s)).toBeLessThan(2.6)
    expect(Math.abs(fallTurn(x, z, yaw))).toBeLessThanOrEqual(Math.PI / 2 + 1e-6)
  }
})

describe('in the siege', () => {
  const start = (kind: FactionId): { v: SiegeTurretVisuals; c: GunCrews; root: THREE.Group; dolls: THREE.InstancedMesh[] } => {
    const scene = new THREE.Scene(), v = new SiegeTurretVisuals(scene, { ground: () => 0 })
    on ??= muster(() => eye, wardrobe)
    const c = on.man(v, kind, 'medium')
    const inside = v as unknown as { root: THREE.Group; crew: Record<string, { mesh: THREE.InstancedMesh }> }
    return { v, c, root: inside.root, dolls: Object.values(inside.crew).map((p) => p.mesh) }
  }

  for (const kind of FACTION_IDS) it(`${kind}: two people to a turret in place of the dolls, which come back at the end`, () => {
    const { v, c, root, dolls } = start(kind)
    v.update([turret(kind), turret(kind, { id: 'b', x: 5 })], [], [], 0.03)
    expect(c.info()).toMatchObject({ ready: true, fallen: 0 })
    expect(c.info().bands.reduce((a, b) => a + b)).toBe(4)
    expect(c.info().draws).toBeLessThanOrEqual(5)
    expect(dolls.map((m) => m.visible)).toEqual([false, false, false, false, false])
    expect(root.children).toContain(c.group)
    on!.undo()
    on = null
    expect(dolls.every((m) => m.visible)).toBe(true)
    expect(root.children).not.toContain(c.group)
  })

  it('a turret that is destroyed: they fall, lie there and are gone; made good, they are back', () => {
    const { v, c } = start('stone'), t = turret('stone')
    v.update([t], [], [], 0.03)
    t.phase = 'destroyed'
    v.update([t], [], [], 0.03)
    expect(c.info()).toMatchObject({ fallen: 2 })
    for (let s = 0; s < FALL.gone + 0.5; s += 0.1) v.update([t], [], [], 0.1)
    expect(c.info()).toMatchObject({ fallen: 0, draws: 0 })
    t.phase = 'ready'
    v.update([t], [], [], 0.03)
    expect(c.info()).toMatchObject({ fallen: 0 })
    expect(c.info().bands.reduce((a, b) => a + b)).toBe(2)
    // a turret that was a wreck from the start has nobody
    v.update([turret('stone', { id: 'old', phase: 'destroyed' })], [], [], 0.03)
    expect(c.info().draws).toBe(0)
  })

  it('a wreck leans; its crew lies level, on the platform', () => {
    const { v } = start('flame'), x = 3, z = -2, yaw = 0.8
    v.update([turret('flame', { x, z, yaw, phase: 'destroyed' })], [], [], 0)
    const m = level((v as unknown as { mTurret: THREE.Matrix4 }).mTurret).elements
    expect([m[12], m[13], m[14]].map((n) => +n.toFixed(4))).toEqual([x, 3, z])
    expect(SUNK).toBe(0.12)
    expect([m[4], m[5], m[6]]).toEqual([0, 1, 0])
    expect(Math.atan2(m[8], m[10])).toBeCloseTo(yaw, 5)
  })

  it('without the fighter\'s file everything stays as it was', () => {
    on = muster(() => eye, () => null)
    const { v, c, dolls } = start('gale')
    v.update([turret('gale')], [], [], 0.03)
    expect(c.info().ready).toBe(false)
    expect(dolls.every((m) => m.visible)).toBe(true)
  })

  it('a full field leaves next to nothing behind in a frame', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const cost = (manned: boolean): number => {
      const v = new SiegeTurretVisuals(new THREE.Scene(), { ground: () => 0 })
      if (manned) on!.man(v, 'tide', 'high')
      const list = Array.from({ length: MOST / 2 }, (_, i) => turret('tide', { id: `t${i}`, x: i * 3 - 20, z: -i, phase: i % 2 ? 'reload' : 'ready' }))
      const step = (n: number): void => {
        for (let k = 0; k < n; k++) {
          for (const t of list) t.timer = t.phase === 'reload' ? 2 - ((k * 0.02) % 2) : 0
          v.update(list, [], [], 0.02)
        }
      }
      step(1500)
      let least = Infinity
      for (let i = 0; i < 6; i++) {
        gc()
        const was = process.memoryUsage().heapUsed
        step(200)
        least = Math.min(least, (process.memoryUsage().heapUsed - was) / 200)
      }
      v.dispose()
      return least
    }
    on = muster(() => eye, wardrobe)
    const before = cost(false), now = cost(true)
    console.log(`turrets ${Math.round(before)} bytes a frame, with their crews ${Math.round(now)}`)
    expect(now - before).toBeLessThan(800)
  })
})

describe('the yard', () => {
  it('has its decks where its turrets stand', () => {
    const men = (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 1 as const, count: 4 }] })
    const m = new SiegeMatch({ seed: 7, attacker: 'flame', defender: 'stone', attackers: ['a', 'b'].map(men), defenders: ['f'].map(men), wallLevel: 2, turretLevel: 2, player: 'attacker', trophies: { attack: 700, defend: 700 } })
    const inner = createInner({ layout: m.ground.layout, attacker: 'flame', survivors: [], garrison: [] } as unknown as Parameters<typeof createInner>[0])
    const key = (l: readonly (readonly number[])[]): string[] => l.map(([x, z]) => `${Math.abs(x)},${Math.abs(z)}`).sort()
    expect(key(inner.turrets.map((t) => [t.x, t.z]))).toEqual(key(YARD))
  })

  it('a deck carries whoever works on it, covers the stone and leaves room to walk below', () => {
    const g = drawDeck(0x6b4a2c, 0x402a18), p = g.getAttribute('position'), n = g.getAttribute('normal')
    let top = 0, low = 9
    for (let i = 0; i < p.count; i++) {
      top = Math.max(top, p.getY(i))
      if (Math.hypot(p.getX(i), p.getZ(i)) > 1.9) low = Math.min(low, p.getY(i))
      expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i))).toBeCloseTo(1, 3)
    }
    expect(top).toBeCloseTo(DECK.top, 5)
    expect(DECK.top).toBeGreaterThan(3.1)
    expect(low).toBeGreaterThan(1.9)
    expect(p.count / 3).toBeLessThan(700)
    for (const k of FACTION_IDS) for (const keys of CREW[k]) for (const [, x, z] of keys) expect(Math.hypot(x, z) + 0.3).toBeLessThan(DECK.radius)
  })

  it('the yard\'s machines stand on the planks, those on the wall where they stood', () => {
    const v = new SiegeTurretVisuals(new THREE.Scene(), { ground: () => 0 }), root = new THREE.Group(), own: { dispose(): void }[] = []
    const deck = floor({ root, own, woodMat: new THREE.MeshStandardMaterial(), turrets: v }, 'stone')
    expect(root.children).toEqual([deck])
    expect(own).toEqual([deck.geometry])
    v.update([turret('stone', { y: INNER.turret.y }), turret('stone', { id: 'b', y: 11 })], [], [], 0.03)
    const { machines } = v as unknown as { machines: { used: boolean; floor: number }[] }
    expect(machines.filter((m) => m.used).map((m) => m.floor)).toEqual([DECK.top, 10])
  })
})

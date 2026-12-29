// The roads of a base siege (src/features/siege-worn-road): that the strip is read back as the siege laid it, that everything
// is put back, that three.js still has the places the shader is put in, and what of the siege's private parts is read.
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { FACTION_IDS } from '../src/bases/core/index.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { Stage3 } from '../src/bases/integration/stage3/index.ts'
import { SiegeWorld } from '../src/bases/integration/stage3/siege-world.ts'
import { PLACES } from '../src/features/siege-worn-road/looks.ts'
import { roadOf, settle, wear } from '../src/features/siege-worn-road/register.ts'
import { ACROSS, LANDS, ROAD, layOut } from '../src/features/siege-worn-road/rules.ts'

// (the game paints some of its ground's pictures on a page's canvas; there is no page here)
vi.mock('../src/game/nature.ts', async (own) => ({ ...(await own<object>()), rockDetail: () => ({ tRock: { value: null }, tPatch: { value: null } }) }))
vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation(() => new THREE.Texture())
vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockImplementation(async () => new THREE.Texture())

const men = (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 1 as const, count: 6 }] })
const siege = (defender: (typeof FACTION_IDS)[number] = 'stone', seed = 7): SiegeMatch => new SiegeMatch({
  seed, attacker: 'flame', defender, attackers: ['a', 'b'].map(men), defenders: ['f', 'g'].map(men),
  wallLevel: 2, turretLevel: 2, player: 'attacker', trophies: { attack: 700, defend: 700 },
})
const TONE = { wall: 0x888888, cap: 0x666666, roof: 0x444444, wood: 0x554433, plaster: 0xcccccc, cloth: 0x338833, glow: 0xffffff }
const HILL = (x: number, z: number): number => 0.4 + 0.01 * x - 0.004 * z

/** A real siege's field, without a page: pictures are not loaded, and nothing is drawn. */
function field(m: SiegeMatch) {
  const w = Object.create(SiegeWorld.prototype) as Record<string, unknown> & { root: THREE.Group }
  Object.assign(w, { root: new THREE.Group(), flags: [], own: [], front: new Map(), match: m, d: { heightAt: HILL, surfaceAt: HILL }, up: new THREE.Vector3(0, 1, 0), q: new THREE.Quaternion(), m: new THREE.Matrix4(), v: new THREE.Vector3(), s: new THREE.Vector3() })
  ;(w.buildWalls as (t: object) => void)(TONE)
  ;(w.buildField as (t: object) => void)(TONE)
  return { h: { tier: () => 'medium' } as never, world: w, match: m }
}
const undo: (() => void)[] = []
afterEach(() => undo.splice(0).forEach((f) => f()))

describe('the strip, read back', () => {
  it('has the three roads of every land, each as long as its road', () => {
    for (const land of FACTION_IDS) for (const seed of [1, 7, 23]) {
      const m = siege(land, seed)
      const pos = roadOf(field(m).world.root)!.geometry.getAttribute('position').array
      const at = layOut(pos)!.at
      const long = [0, 0, 0]
      for (let i = 0; i < at.length; i += 4) long[at[i + 3]] = Math.max(long[at[i + 3]], at[i + 1])
      Object.values(m.ground.field.lanes).forEach((l, i) => {
        const want = l.line.reduce((n, p, k) => (k ? n + Math.hypot(p.x - l.line[k - 1].x, p.z - l.line[k - 1].z) : 0), 0)
        expect(long[i], `${land} ${seed} ${l.id}`).toBeCloseTo(want, 1)
      })
    }
  })

  it('knows the middle, the sides and the rim, and the ruts lie well inside', () => {
    const { at, side } = layOut(roadOf(field(siege()).world.root)!.geometry.getAttribute('position').array)!
    for (let r = 0; r < at.length / 4 / ACROSS; r++) {
      const u = Array.from({ length: ACROSS }, (_, k) => at[(r * ACROSS + k) * 4])
      expect(u[2]).toBe(0)
      for (let k = 1; k < ACROSS; k++) expect(u[k]).toBeGreaterThan(u[k - 1])
      expect(Math.min(-u[1], u[3])).toBeGreaterThan(ROAD.gauge + ROAD.rut + ROAD.wander)
      expect(Math.hypot(side[r * ACROSS * 2], side[r * ACROSS * 2 + 1])).toBeCloseTo(1, 4)
    }
    expect([...at, ...side].every(Number.isFinite)).toBe(true)
  })

  it('turns down what is no such strip', () => {
    expect(layOut(new Float32Array(9))).toBeNull()
    expect(layOut(new Float32Array(30))).toBeNull()
  })
})

describe('the road', () => {
  it('is worn in place: same mesh, same corners, laid over the ground as before, and put back whole', () => {
    const s = field(siege())
    const road = roadOf(s.world.root)!
    const old = road.material
    const pos = road.geometry.getAttribute('position')
    const back = wear(s)!
    const mine = road.material
    expect(mine).not.toBe(old)
    for (const k of ['transparent', 'depthWrite', 'side', 'polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits', 'vertexColors'] as const) expect(mine[k], k).toBe(old[k])
    expect(road.geometry.getAttribute('position')).toBe(pos)
    expect(road.geometry.getAttribute('aSwrAt').count).toBe(pos.count)
    expect(road.geometry.getAttribute('aSwrSide').count).toBe(pos.count)
    back()
    expect(road.material).toBe(old)
    expect(Object.keys(road.geometry.attributes).filter((k) => k.startsWith('aSwr'))).toEqual([])
  })

  it('finds every place in the shader it is put in, and is one program for all lands', () => {
    const lib = THREE.ShaderLib.standard
    const keys = new Set<string>()
    for (const land of FACTION_IDS) {
      const s = field(siege(land))
      wear(s)
      const mat = roadOf(s.world.root)!.material
      const sh = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader }
      mat.onBeforeCompile(sh as never, null as never)
      for (const [, by] of PLACES.vertex) expect(sh.vertexShader).toContain(by)
      for (const [, by] of PLACES.fragment) expect(sh.fragmentShader).toContain(by)
      expect((sh.uniforms as { uSwrLand: { value: THREE.Vector4 } }).uSwrLand.value.x).toBe(LANDS[land].wet)
      keys.add(mat.customProgramCacheKey())
    }
    expect(keys.size).toBe(1)
  })

  it('takes no slope from the next pixel (it would glitter), and says so when a siege has no road', () => {
    expect(PLACES.fragment.some(([, by]) => /dFd[xy]|fwidth/.test(by))).toBe(false)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(wear({ h: { tier: () => 'low' }, world: { root: new THREE.Group() }, match: siege() } as never)).toBeNull()
    expect(warn).toHaveBeenCalledOnce()
    warn.mockRestore()
  })

  it('is laid as a siege begins and taken up as it is left, two sieges in a row', () => {
    const P = Stage3.prototype as unknown as { init(): void; dispose(): void }
    const real = { init: P.init, dispose: P.dispose }
    undo.push(() => Object.assign(P, real))
    P.init = function () {}
    P.dispose = function () {}
    const own = { init: P.init, dispose: P.dispose }
    const all = settle()
    for (const land of ['tide', 'gale'] as const) {
      const s = field(siege(land))
      const old = roadOf(s.world.root)!.material
      P.init.call(s)
      expect(roadOf(s.world.root)!.material.name).toBe('siege-worn-road')
      P.dispose.call(s)
      expect(roadOf(s.world.root)!.material).toBe(old)
    }
    const s = field(siege())
    const old = roadOf(s.world.root)!.material
    P.init.call(s)
    all.undo()
    expect(roadOf(s.world.root)!.material).toBe(old)
    expect(P.init).toBe(own.init)
    expect(P.dispose).toBe(own.dispose)
  })
})

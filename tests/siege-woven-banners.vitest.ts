// The woven banners of a base siege (src/features/siege-woven-banners): where they hang, how they wear and fall, that the flat
// boards are gone and nothing else with them, and what of the siege's private parts the feature reads.
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { FACTION_IDS } from '../src/bases/core/index.ts'
import { FACE, siegeGround } from '../src/bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { Stage3 } from '../src/bases/integration/stage3/index.ts'
import { SiegeWorld } from '../src/bases/integration/stage3/siege-world.ts'
import { PortcullisLooks } from '../src/features/ov83-gatehouse-portcullis/looks.ts'
import { FALL, WALL_HANG, WALL_SPOTS, fallAt, wornAt, type FallPose } from '../src/features/siege-woven-banners/rules.ts'
import { SIZES, clothLength } from '../src/features/city-banner-cloth-sway/looks.ts'
import { takeOut } from '../src/features/siege-woven-banners/planks.ts'
import plugin, { putAway, settle, stir } from '../src/features/siege-woven-banners/register.ts'

const men = (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 1 as const, count: 4 }] })
const siege = (o: Partial<SiegeMatch['o']> = {}): SiegeMatch => new SiegeMatch({
  seed: 7, attacker: 'flame', defender: 'stone', attackers: ['a', 'b', 'c', 'd', 'e'].map(men), defenders: ['f', 'g'].map(men),
  wallLevel: 2, turretLevel: 2, player: 'attacker', trophies: { attack: 700, defend: 700 }, ...o,
})
const pose = (): FallPose => ({ drop: 0, out: 0, tilt: 0, roll: 0, turn: 0, gone: false })
const triangles = (g: THREE.BufferGeometry): number => (g.index ?? g.getAttribute('position')).count / 3

/** A real siege's walls, camp and boards, without a page: pictures are not loaded, and nothing is drawn. */
function world(m: SiegeMatch) {
  vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation(() => new THREE.Texture())
  const scene = new THREE.Scene()
  const w = Object.create(SiegeWorld.prototype) as Record<string, unknown> & { root: THREE.Group; flags: { x: number; m: THREE.Mesh }[] }
  Object.assign(w, { root: new THREE.Group(), flags: [], own: [], front: new Map(), match: m, d: { heightAt: () => 0, surfaceAt: () => 0 }, up: new THREE.Vector3(0, 1, 0), q: new THREE.Quaternion(), m: new THREE.Matrix4(), v: new THREE.Vector3(), s: new THREE.Vector3() })
  scene.add(w.root)
  // what siege-world.ts's constructor does for walls and field
  const tone = { wall: 0x888888, cap: 0x666666, roof: 0x444444, wood: 0x554433, plaster: 0xcccccc, cloth: 0x338833, glow: 0xffffff }
  ;(w.buildWalls as (t: object) => void)(tone)
  ;(w.buildField as (t: object) => void)(tone)
  return { scene, w }
}

afterEach(() => {
  vi.restoreAllMocks()
  putAway()
})

describe('where they hang', () => {
  it('is on the front wall, clear of its towers and of its foot', () => {
    const wide = (SIZES.tapestry.width * WALL_HANG.scale) / 2 + 0.2
    const long = clothLength('tapestry', WALL_HANG.scale, WALL_HANG.middles)
    for (const f of FACTION_IDS) {
      const { field } = siegeGround(f, 7)
      const { parts } = siege({ defender: f }).walls
      for (const at of WALL_SPOTS) {
        expect(parts.filter((p) => p.outZ === -1 && p.kind === 'wall' && p.box.minX < at.x - wide && p.box.maxX > at.x + wide), `${f} ${at.x}`).toHaveLength(1)
        for (const t of field.turrets) expect(Math.abs(t.x - at.x) - 3.1, `${f}: a tower at ${t.x}`).toBeGreaterThan(wide)
        expect(at.z).toBeLessThan(FACE)
        expect(at.y - long).toBeGreaterThan(2)
        expect(at.y).toBeLessThan(field.wall.height - 0.5)
      }
    }
  })
})

describe('how they wear and fall', () => {
  it('goes with the wall, in steps, and never the whole way', () => {
    expect(wornAt(1)).toBe(0)
    let last = 0
    const seen = new Set<number>()
    for (let s = 1; s >= 0; s -= 0.001) {
      const w = wornAt(s)
      expect(w).toBeGreaterThanOrEqual(last)
      seen.add((last = w))
    }
    expect(last).toBeGreaterThan(0.7)
    expect(last).toBeLessThan(0.85)
    expect(seen.size).toBeLessThan(30)
    for (const odd of [-1, 2]) expect(wornAt(odd)).toBeGreaterThanOrEqual(0)
  })

  it('drops, lies flat before the wall with its face up, and goes', () => {
    const p = pose()
    expect(fallAt(0, 6, 1, p)).toMatchObject({ drop: 0, out: 0, tilt: 0, gone: false })
    let drop = 0
    for (let t = 0; t < 5; t += 1 / 60) {
      fallAt(t, 6, 1, p)
      expect(p.drop).toBeGreaterThanOrEqual(drop)
      expect(6 - p.drop, 'over the ground').toBeGreaterThanOrEqual(FALL.rest - 1e-9)
      drop = p.drop
    }
    expect(p.tilt).toBeCloseTo(Math.PI / 2)
    expect(p.roll).toBeCloseTo(0)
    // what hung down points away from the wall, and what faced the attackers faces the sky
    const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(p.tilt, 0, 0, 'YXZ'))
    expect(new THREE.Vector3(0, -1, 0).applyQuaternion(turn).z).toBeCloseTo(-1)
    expect(new THREE.Vector3(0, 0, -1).applyQuaternion(turn).y).toBeCloseTo(1)
    expect(fallAt(60, 6, 1, p).gone).toBe(true)
  })
})

describe('the boards', () => {
  it('are found by their size and leave the rest as it was', () => {
    const m = siege()
    const { w } = world(m)
    const dyed = w.flags[0].m.material
    const tents = w.root.children.find((o) => (o as THREE.Mesh).material === dyed && !w.flags.some((f) => f.m === o)) as THREE.Mesh
    const before = triangles(tents.geometry)
    const out = takeOut(tents.geometry, [[0.9, 3, 0.04]])
    expect(out).toHaveLength(7)
    expect(triangles(tents.geometry)).toBe(before - 7 * 12)
    expect(takeOut(tents.geometry, [[0.9, 3, 0.04]])).toHaveLength(0)
    const looks = new PortcullisLooks({ iron: { hp: 1, maxHp: 1 }, fallen: false, pikes: [], pikesN: 0 } as never, 'stone', () => 0)
    const gantry = (looks as unknown as { frame: THREE.Mesh }).frame
    expect(gantry.name).toBe('ov83-gantry')
    expect(takeOut(gantry.geometry, [[0.66, 1.5, 0.05], [0.66, 0.16, 0.06]])).toHaveLength(4)
  })
})

describe('in a siege', () => {
  /** `Stage3` as far as the feature goes through it. */
  function start(m: SiegeMatch) {
    const { scene, w } = world(m)
    const own = { init: vi.fn(), draw: vi.fn(), dispose: vi.fn() }
    for (const k of ['init', 'draw', 'dispose'] as const) vi.spyOn(Stage3.prototype, k).mockImplementation(own[k] as never)
    const on = settle()
    const s = Object.assign(Object.create(Stage3.prototype) as Stage3, { match: m, world: w, h: { scene, heightAt: () => 0, tier: () => 'medium' } })
    s.init()
    return { scene, w, own, on, s, hung: on.of(s)! }
  }

  it('hangs cloth for boards, moves it, brings it down with its wall and takes it away again', () => {
    const m = siege()
    const { scene, w, own, on, s, hung } = start(m)
    expect(hung.walls).toHaveLength(4)
    expect(hung.still.map((c) => c.name)).toEqual(['siege-woven-camp'])
    expect(w.flags.every((f) => !f.m.visible)).toBe(true)
    // every one of them at a time of its own
    expect(new Set(hung.walls.map((b) => b.mesh.geometry.getAttribute('aSway').getW(0))).size).toBe(4)
    expect(new Set(hung.walls.map((b) => b.mesh.material)).size).toBe(1)

    const b = hung.walls[1]
    const [y, wear] = [b.mesh.position.y, b.mesh.geometry.getAttribute('aWear')]
    s.draw(1 / 60, new THREE.Camera(), true, () => {})
    expect(own.draw).toHaveBeenCalledOnce()
    expect(wear.getX(0)).toBe(0)
    b.part.hp = b.part.maxHp * 0.4
    b.part.burnLeft = 3
    s.draw(1 / 60, new THREE.Camera(), true, () => {})
    expect(wear.getX(0)).toBeGreaterThan(0.4)
    expect(wear.getY(0)).toBe(1)
    expect(hung.walls[2].mesh.geometry.getAttribute('aWear').getX(0), 'only this wall').toBe(0)
    m.walls.openings.push({ id: b.part.id } as never)
    for (let i = 0; i < 40; i++) stir(s as never, hung, 1 / 30)
    expect(b.mesh.position.y).toBeLessThan(y - 3)
    expect(hung.walls[2].mesh.position.y).toBe(y)
    for (let i = 0; i < 600; i++) stir(s as never, hung, 1 / 30)
    expect(b.mesh.visible).toBe(false)

    // the gate's gantry comes a little later, and its boards go too
    const { frame } = new PortcullisLooks({ iron: { hp: 1, maxHp: 1 }, fallen: false, pikes: [], pikesN: 0 } as never, 'stone', () => 0) as unknown as { frame: THREE.Mesh }
    scene.add(frame)
    s.draw(1 / 60, new THREE.Camera(), true, () => {})
    expect(frame.children.map((c) => c.name)).toEqual(['siege-woven-gate'])
    expect(hung.looks).toBe(0)

    s.dispose()
    expect(own.dispose).toHaveBeenCalledOnce()
    expect(on.idle()).toBe(true)
    const left: string[] = []
    scene.traverse((o) => void (o.name.startsWith('siege-woven') && left.push(o.name)))
    expect(left).toEqual([])
    on.undo()
  }, 60_000)

  it('leaves a siege its boards when something is wrong', () => {
    const { w, on, s } = start(siege())
    s.dispose()
    for (const f of w.flags) f.m.visible = true
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    ;(s as unknown as { world: unknown }).world = { ...w, flags: undefined }
    s.init()
    expect(console.warn).toHaveBeenCalledOnce()
    expect(on.of(s)).toBeUndefined()
    expect(w.flags.every((f) => f.m.visible)).toBe(true)
    on.undo()
  }, 60_000)

  it('costs nearly no memory a frame', () => {
    const m = siege()
    const { on, s, hung } = start(m)
    m.walls.openings.push({ id: hung.walls[0].part.id } as never)
    const node = (globalThis as unknown as { process: { memoryUsage(): { heapUsed: number } } }).process
    const frames = (n: number): void => {
      for (let i = 0; i < n; i++) stir(s as never, hung, 1 / 600)
    }
    frames(4000)
    const runs: number[] = []
    for (let k = 0; k < 31; k++) {
      const h = node.memoryUsage().heapUsed
      frames(100)
      runs.push((node.memoryUsage().heapUsed - h) / 100)
    }
    const whole = runs.filter((b) => b >= 0).sort((a, b) => a - b)
    console.log(`siege-woven-banners: ${whole[whole.length >> 1].toFixed(0)} bytes a frame`)
    expect(whole[whole.length >> 1]).toBeLessThan(600)
    on.undo()
  }, 60_000)

  it('gives the siege back as it was', () => {
    const was = (['init', 'draw', 'dispose'] as const).map((k) => Stage3.prototype[k])
    const off = plugin.mount!({} as never) as () => void
    expect(Stage3.prototype.init).not.toBe(was[0])
    off()
    expect((['init', 'draw', 'dispose'] as const).map((k) => Stage3.prototype[k])).toEqual(was)
  })
})

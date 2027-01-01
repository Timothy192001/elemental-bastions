// The steady frame for the woven siege banners (src/features/main-ci-budget-tests-green-4/README.md): it stays compiled and
// looks as the feature's own does. Its hand-written matrix is three's own, the fall is the same to the last bit, wear follows
// the wall, and a whole fall in a Node of its own never throws the compiled frame away. The same frame goes into the feature
// through siege-woven-banners.patch (for the integrator), which must still apply and hold the same sums as steady.ts. The
// shared budget itself is tests/siege-woven-banners.vitest.ts, which only that patch can move.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { Stage3 } from '../src/bases/integration/stage3/index.ts'
import { SiegeWorld } from '../src/bases/integration/stage3/siege-world.ts'
import { FALL, WALL_SPOTS, fallAt, type FallPose } from '../src/features/siege-woven-banners/rules.ts'
import { putAway, settle, type Hung } from '../src/features/siege-woven-banners/register.ts'
import { dropAt, steady, stir, type Openings } from '../src/features/main-ci-budget-tests-green-4/steady.ts'
import plugin from '../src/features/main-ci-budget-tests-green-4/register.ts'

const HERE = 'src/features/main-ci-budget-tests-green-4'

const men = (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 1 as const, count: 4 }] })
const pose = (): FallPose => ({ drop: 0, out: 0, tilt: 0, roll: 0, turn: 0, gone: false })

/** A real siege's walls and camp, hung with cloth as `Stage3.init` would (as in the shared banner test): nothing drawn. */
function siege() {
  vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation(() => new THREE.Texture())
  for (const k of ['init', 'draw', 'dispose'] as const) vi.spyOn(Stage3.prototype, k).mockImplementation((() => {}) as never)
  const m = new SiegeMatch({
    seed: 7, attacker: 'flame', defender: 'stone', attackers: ['a', 'b', 'c', 'd', 'e'].map(men), defenders: ['f', 'g'].map(men),
    wallLevel: 2, turretLevel: 2, player: 'attacker', trophies: { attack: 700, defend: 700 },
  })
  const scene = new THREE.Scene()
  const w = Object.create(SiegeWorld.prototype) as Record<string, unknown> & { root: THREE.Group }
  Object.assign(w, {
    root: new THREE.Group(), flags: [], own: [], front: new Map(), match: m, d: { heightAt: () => 0, surfaceAt: () => 0 },
    up: new THREE.Vector3(0, 1, 0), q: new THREE.Quaternion(), m: new THREE.Matrix4(), v: new THREE.Vector3(), s: new THREE.Vector3(),
  })
  scene.add(w.root)
  const tone = { wall: 0x888888, cap: 0x666666, roof: 0x444444, wood: 0x554433, plaster: 0xcccccc, cloth: 0x338833, glow: 0xffffff }
  ;(w.buildWalls as (t: object) => void)(tone)
  ;(w.buildField as (t: object) => void)(tone)
  const on = settle()
  const s = Object.assign(Object.create(Stage3.prototype) as Stage3, { match: m, world: w, h: { scene, heightAt: () => 0, tier: () => 'medium' } })
  s.init()
  const hung = on.of(s) as Hung
  return { m, s: s as never as Openings, hung: { walls: steady(hung) }, scene, root: w.root, undo: on.undo }
}

/** The largest difference between two matrices' elements. */
function apart(a: THREE.Matrix4, b: THREE.Matrix4): number {
  let most = 0
  for (let i = 0; i < 16; i++) most = Math.max(most, Math.abs(a.elements[i] - b.elements[i]))
  return most
}

afterEach(() => {
  vi.restoreAllMocks()
  putAway()
})

describe('the falling banner', () => {
  it('is drawn where three would put it, frame by frame, until it is gone', () => {
    const { m, s, hung, root, undo } = siege()
    const b = hung.walls[1]
    const still = hung.walls.map((w) => w.mesh.matrix.clone())
    m.walls.openings.push({ id: b.part.id } as never)
    const ref = new THREE.Object3D()
    const p = pose()
    const world = new THREE.Vector3()
    let worst = 0
    let lowest = Infinity
    let frames = 0
    while (b.mesh.visible && frames < 60 * 30) {
      stir(s, hung.walls, 1 / 60)
      frames++
      fallAt(b.fell, b.high, b.seed, p)
      const at = WALL_SPOTS[1]
      ref.position.set(at.x + p.roll, at.y - p.drop, at.z - p.out)
      ref.rotation.set(p.tilt, p.turn, p.roll, 'YXZ')
      ref.updateMatrix()
      worst = Math.max(worst, apart(b.mesh.matrix, ref.matrix), b.mesh.position.distanceTo(ref.position))
      root.updateMatrixWorld()
      lowest = Math.min(lowest, world.setFromMatrixPosition(b.mesh.matrixWorld).y)
    }
    expect(b.mesh.visible, 'it goes in the end').toBe(false)
    expect(frames).toBeGreaterThan(60 * 10)
    expect(worst, 'the same place and matrix as three composes of fallAt').toBeLessThan(1e-12)
    expect(b.mesh.matrixAutoUpdate).toBe(false)
    // (it really comes down in the world, onto the ground before the wall)
    expect(lowest).toBeLessThan(WALL_SPOTS[1].y - (b.high - FALL.rest) + 0.01)
    for (const i of [0, 2, 3]) expect(apart(hung.walls[i].mesh.matrix, still[i]), `banner ${i} hangs still`).toBe(0)
    // (and they hang where they were put)
    const hangs = new THREE.Object3D()
    hangs.position.set(WALL_SPOTS[2].x, WALL_SPOTS[2].y, WALL_SPOTS[2].z)
    hangs.updateMatrix()
    expect(apart(hung.walls[2].mesh.matrix, hangs.matrix)).toBe(0)
    undo()
  }, 60_000)

  it('falls exactly as before: the sinking has lost its branch, not a bit of its value', () => {
    const p = pose()
    for (const height of [0, 2.5, 6, 6.2]) {
      for (let t = 0; t < 20; t += 1 / 240) expect(dropAt(t, height), `${height} m at ${t} s`).toBe(fallAt(t, height, 0.7, p).drop)
    }
  })
})

describe('the wear', () => {
  it('is put on the cloth when the wall loses strength or catches fire, and only then', () => {
    const { s, hung, undo } = siege()
    const b = hung.walls[0]
    const wear = b.mesh.geometry.getAttribute('aWear') as THREE.BufferAttribute
    stir(s, hung.walls, 1 / 60)
    const v = wear.version
    for (let i = 0; i < 30; i++) stir(s, hung.walls, 1 / 60)
    expect(wear.version, 'a whole wall: nothing to put on').toBe(v)
    b.part.hp = b.part.maxHp * 0.5
    stir(s, hung.walls, 1 / 60)
    expect(wear.version).toBe(v + 1)
    expect(wear.getX(0)).toBeGreaterThan(0.3)
    expect(wear.getY(0)).toBe(0)
    for (let i = 0; i < 30; i++) stir(s, hung.walls, 1 / 60)
    expect(wear.version).toBe(v + 1)
    b.part.burnLeft = 2
    stir(s, hung.walls, 1 / 60)
    expect(wear.getY(0)).toBe(1)
    b.part.burnLeft = 0
    stir(s, hung.walls, 1 / 60)
    expect(wear.getY(0)).toBe(0)
    // (a step too small to show changes nothing on the cloth)
    const n = wear.version
    b.part.hp -= b.part.maxHp * 0.001
    stir(s, hung.walls, 1 / 60)
    expect(wear.version).toBe(n)
    undo()
  }, 60_000)
})

describe('the compiled frame', () => {
  it('is never thrown away in a whole fall, at 600 or at 60 frames a second', () => {
    const out = execFileSync(process.execPath, [
      '--experimental-transform-types', '--disable-warning=ExperimentalWarning', '--trace-deopt',
      `${HERE}/fall-probe.ts`,
    ], { encoding: 'utf8', maxBuffer: 64 << 20 })
    expect(out).toMatch(/fall-probe: \d+ frames/)
    const thrown = out.split('\n').filter((l) => /deoptimizing .*<JSFunction (stir|fallAt|open) /.test(l))
    expect(thrown, thrown.join('\n')).toEqual([])
  }, 120_000)
})

describe('before it is compiled', () => {
  it('a fallen banner costs the shared budget test less than its 600 bytes a frame, however late the engine compiles it', () => {
    const out = execFileSync(process.execPath, [
      '--no-opt', '--experimental-transform-types', '--disable-warning=ExperimentalWarning',
      `${HERE}/fall-probe.ts`, 'cold',
    ], { encoding: 'utf8' })
    const bytes = Number(/fall-probe: cold (\d+) bytes a frame/.exec(out)?.[1])
    console.log(`main-ci-budget-tests-green-4: ${bytes} bytes a frame never compiled`)
    // (an engine that never compiles it: the shared test's limit, with room to spare)
    expect(bytes).toBeLessThan(450)
  }, 120_000)
})

describe('the patch for the integrator', () => {
  const patch = readFileSync(`${HERE}/siege-woven-banners.patch`, 'utf8')

  it('still applies to siege-woven-banners as it is', () => {
    let git = true
    try {
      execFileSync('git', ['--version'], { stdio: 'ignore' })
    } catch {
      git = false
    }
    if (!git) return
    // (throws, with git's reason, if it no longer does; a tree that already has it applied is fine too)
    try {
      execFileSync('git', ['apply', '--check', `${HERE}/siege-woven-banners.patch`], { stdio: 'pipe' })
    } catch {
      execFileSync('git', ['apply', '--check', '--reverse', `${HERE}/siege-woven-banners.patch`], { stdio: 'pipe' })
    }
  })

  it('puts the same frame in the feature as steady.ts has, sum for sum', () => {
    // (what the feature's file is once it is applied: the patch's new and unchanged lines)
    const added = patch.split('\n').filter((l) => (l.startsWith('+') && !l.startsWith('+++')) || l.startsWith(' ')).map((l) => l.slice(1))
    const from = added.findIndex((l) => l.startsWith('export function stir('))
    const to = added.findIndex((l) => l.startsWith('function open('))
    expect(from).toBeGreaterThan(-1)
    expect(to).toBeGreaterThan(from)
    const ours = new Set(readFileSync(`${HERE}/steady.ts`, 'utf8').split('\n').map((l) => l.trim()))
    // (the frame's own lines: not its comments, nor where it gets the banners and the wind's pace from)
    const sums = added.slice(from + 1, to).map((l) => l.trim())
      .filter((l) => l && !l.startsWith('//') && !l.startsWith('time.value') && l !== 'const walls = on.walls')
    expect(sums.length).toBeGreaterThan(60)
    expect(sums.filter((l) => !ours.has(l))).toEqual([])
  })
})

describe('the plugin', () => {
  it('is a feature with a name and does nothing a frame', () => {
    expect(plugin.id).toBe('main-ci-budget-tests-green-4')
    expect(plugin.label.trim()).not.toBe('')
    expect(plugin.update).toBeUndefined()
    const off = plugin.mount!({} as never)
    expect(typeof off).toBe('function')
    ;(off as () => void)()
  })
})

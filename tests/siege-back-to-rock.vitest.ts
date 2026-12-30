// The camera with a boulder at the hero's back in a base siege (src/features/siege-back-to-rock): where it stands, which
// boulders are left out of the picture, and which of the siege's own measures the feature relies on.
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { fixedCircles, siegeGround } from '../src/bases/integration/stage3/ground.ts'
import { Stage3 } from '../src/bases/integration/stage3/index.ts'
import { AudioBus } from '../src/game/audio.ts'
import { feelWalls, overHead, reachRise, stepReach } from '../src/game/camera.ts'
import { Input } from '../src/game/input.ts'
import type { Circle } from '../src/game/sim.ts'
import { BOULDER, LINE, addCut, cutInto } from '../src/features/siege-back-to-rock/cut.ts'
import { createBackToRock } from '../src/features/siege-back-to-rock/register.ts'
import { CUT, ROCK, height, isRock, left, newEye, step } from '../src/features/siege-back-to-rock/rules.ts'
import { OLD } from '../src/features/siege-field-boulders/rules.ts'

const ground = siegeGround('stone', 7)
const field = ground.field.obstacles
const all: Circle[] = fixedCircles(ground)
const hard = all.filter((c) => !isRock(c, field))
const rocks = all.filter((c) => isRock(c, field))
/** Up against a rock's north side, looking on toward the enemy: the way every attacker goes. */
const before = (c: Circle) => ({ x: c.x, z: c.z + c.r + 0.5 })
const clear = (x: number, z: number, r = 0.4) => !all.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + r)
const undo: (() => void)[] = []
afterEach(() => undo.splice(0).forEach((f) => f()))

describe('the siege’s rocks', () => {
  it.each(['stone', 'tide', 'flame', 'gale'] as const)('are told from its walls, towers and houses (%s)', (f) => {
    const g = siegeGround(f, 3)
    const list = fixedCircles(g)
    const mine = list.filter((c) => isRock(c, g.field.obstacles))
    const singles = g.field.obstacles.filter((o) => o.kind === 'rock')
    expect(singles.length).toBeGreaterThan(10)
    expect(mine.length).toBeGreaterThan(singles.length)
    for (const o of singles) expect(mine.some((c) => c.x === o.a.x && c.z === o.a.z && c.r === o.radius)).toBe(true)
    // (the base begins at -42: nothing of it is a rock)
    expect(mine.every((c) => c.z < -45)).toBe(true)
    expect(list.length - mine.length).toBeGreaterThan(20)
  })

  it('are drawn as wide as the cut takes them to be', () => {
    expect(CUT.drawn * OLD.wide).toBeCloseTo(1)
  })
})

describe('with a rock at the hero’s back', () => {
  it('the camera keeps its distance, where the game’s own went over the head', () => {
    let tried = 0
    for (const c of rocks) {
      const h = before(c)
      if (!clear(h.x, h.z)) continue
      const game = feelWalls(h.x, h.z, h.x - 0.72, h.z - 6, all)
      expect(game).toBeLessThan(1.5)
      const e = newEye()
      step(e, h.x, h.z, 0, 0.72, game, 2.9, all, hard, 1 / 60)
      expect(e.dist).toBeGreaterThan(5.5)
      expect(e.own).toBe(1)
      tried++
    }
    expect(tried).toBeGreaterThan(12)
  })

  it('keeps out of walls and houses all the same, wherever one stands and looks', () => {
    for (let x = -50; x <= 50; x += 6.1) for (let z = -150; z < 38; z += 5.3) for (let yaw = 0; yaw < 6.28; yaw += 0.6) {
      if (!clear(x, z)) continue
      const e = newEye()
      const game = feelWalls(x, z, x - Math.sin(yaw) * 6, z - Math.cos(yaw) * 6, all)
      step(e, x, z, yaw, 0, game, 3, all, hard, 1 / 60)
      expect(e.dist).toBeGreaterThanOrEqual(game)
      if (e.own === 0) continue
      const ex = x - Math.sin(yaw) * e.dist
      const ez = z - Math.cos(yaw) * e.dist
      for (const c of hard) expect(Math.hypot(c.x - ex, c.z - ez)).toBeGreaterThan(c.r)
    }
  })

  it('goes out over some frames, stays in a pause, and gives the place back', () => {
    const c = rocks[0]
    const h = before(c)
    const e = newEye()
    // in the open first: this is the distance to keep
    for (let i = 0; i < 5; i++) step(e, 0, -160, 0, 0, 7, 4, [], [], 1 / 60)
    expect(e.full).toBe(7)
    expect(e.own).toBe(0)
    e.dist = 1
    let was = 1
    for (let i = 0; i < 200; i++) {
      step(e, h.x, h.z, 0, 0, 0.5, 2.9, all, hard, 1 / 60)
      expect(e.dist - was).toBeLessThan(0.1)
      was = e.dist
    }
    expect(e.dist).toBeCloseTo(7)
    expect(e.gone).toBeCloseTo(1)
    step(e, h.x, h.z, 0, 0, 0.5, 2.9, all, hard, 0)
    expect(e.dist).toBe(was)
    for (let i = 0; i < 120; i++) step(e, 0, -160, 0, 0, 7, 4, [], [], 1 / 60)
    expect([e.own, e.gone]).toEqual([0, 0])
  })

  it('is calmer than the game’s own camera on a sprint through the field, and never close', () => {
    const dt = 1 / 60
    const worst = { game: 0, ours: 0 }
    let near = 0
    let was = 0
    for (let x0 = -44; x0 <= 44; x0 += 8) for (const yaw of [0, 0.5, -0.5]) {
      let x = x0
      let z = -164
      let reach = 6
      const e = newEye()
      const cx = -Math.sin(yaw) * 6 + Math.cos(yaw) * 0.72
      const cz = -Math.cos(yaw) * 6 - Math.sin(yaw) * 0.72
      const len = Math.hypot(cx, cz)
      let last: number[] | null = null
      while (Math.abs(x) < 50 && z < -46) {
        const [ox, oz] = [x, z]
        x += Math.sin(yaw) * 7 * dt
        z += Math.cos(yaw) * 7 * dt
        for (const c of all) {
          const d = Math.hypot(x - c.x, z - c.z)
          const r = c.r + 0.45
          if (d < r) { x = c.x + ((x - c.x) / d) * r; z = c.z + ((z - c.z) / d) * r }
        }
        // (stuck in a corner between two rocks)
        if (Math.hypot(x - ox, z - oz) < 0.01) break
        reach = stepReach(reach, feelWalls(x, z, x + cx, z + cz, all), dt)
        const up = Math.max(1.45 + 2.5 * (reach / len) + reachRise(reach, len), overHead(reach))
        step(e, x, z, yaw, 0.72, reach, up, all, hard, dt)
        const back = reach + (e.dist - reach) * e.own
        const now = [reach, up, back, up + (height(e.dist, e.tip) - up) * e.own]
        if (last) {
          worst.game = Math.max(worst.game, Math.hypot(now[0] - last[0], now[1] - last[1]))
          worst.ours = Math.max(worst.ours, Math.hypot(now[2] - last[2], now[3] - last[3]))
        }
        last = now
        if (reach < 3.1) was++
        if (back < 3.1) near++
      }
    }
    expect(was).toBeGreaterThan(100)
    expect(near).toBe(0)
    expect(worst.ours).toBeLessThan(worst.game / 2)
  })

  it('leaves the game’s own camera alone in the open and before a wall', () => {
    for (const [x, z, yaw] of [[0, -160, 0], [15, -43.6, Math.PI]]) {
      const e = newEye()
      const game = feelWalls(x, z, x - Math.sin(yaw) * 6, z - Math.cos(yaw) * 6, all)
      step(e, x, z, yaw, 0, game, 3, all, hard, 1 / 60)
      expect([e.own, e.gone, e.dist]).toEqual([0, 0, game])
    }
  })

  it('stands as high as the game’s camera, and higher when it is near', () => {
    expect(height(6, 0.4)).toBeCloseTo(1.45 + Math.tan(0.4) * 6)
    expect(height(0.4, 0.3)).toBeGreaterThan(2.5)
    expect(ROCK.tipLeast).toBeLessThan(ROCK.tip)
  })
})

describe('what is left out', () => {
  it('the rock in between, all of it; none before the hero, beside them or far off', () => {
    // hero at the origin, the eye 6 m behind
    expect(left(0, 0, 0, -6, 0, -2.5, 2.2)).toBe(1)
    expect(left(0, 0, 0, -6, 0, 2.7, 2.2)).toBe(0)
    expect(left(0, 0, 0, -6, 2.9, 0, 2.2)).toBe(0)
    expect(left(0, 0, 0, -6, 7, -4, 2.2)).toBe(0)
    // round the eye itself, for the picture's sake
    expect(left(0, 0, 0, -6, 0, -8, 2.2)).toBe(1)
  })

  it('every rock that keeps the game’s camera in is among them', () => {
    for (const c of rocks) {
      const h = before(c)
      if (!clear(h.x, h.z)) continue
      expect(left(h.x, h.z, h.x - 0.7, h.z - 6, c.x, c.z, c.r * OLD.wide)).toBeGreaterThan(0.95)
    }
  })

  it('is written into the boulders’ shader once, on top of what is there', () => {
    const mat = new THREE.MeshStandardMaterial({ name: BOULDER })
    const was = vi.fn()
    mat.onBeforeCompile = was
    const scene = new THREE.Scene()
    expect(cutInto(scene)).toBe(false)
    const g = new THREE.Group()
    g.name = 'siege-field-boulders'
    g.add(new THREE.InstancedMesh(new THREE.BufferGeometry(), mat, 1))
    scene.add(g)
    expect(cutInto(scene)).toBe(true)
    expect(addCut(mat)).toBe(false)
    const s = { uniforms: {} as Record<string, unknown>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader }
    mat.onBeforeCompile(s as never, null as never)
    expect(was).toHaveBeenCalledOnce()
    expect(s.vertexShader).toContain('* uEbbrGone;')
    expect(s.fragmentShader).toContain('* 1.01) discard;')
    expect(s.uniforms.uEbbrLine).toBe(LINE.at)
    expect(mat.customProgramCacheKey()).toContain('|siege-back-to-rock')
  })
})

describe('in the game', () => {
  const setup = (boulders = true) => {
    const plugin = createBackToRock()
    const camera = new THREE.PerspectiveCamera(58, 390 / 844, 0.1, 500)
    const rock = rocks.find((c) => { const h = before(c); return clear(h.x, h.z) })!
    const hero = { ...before(rock), y: 0, yaw: 0, hp: 1, maxHp: 1 }
    const scene = new THREE.Scene()
    if (boulders) {
      const g = new THREE.Group()
      g.name = 'siege-field-boulders'
      g.add(new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ name: BOULDER }), 1))
      scene.add(g)
    }
    const ctx = { mode: 'siege', phase: 'intro', paused: false, scene, camera, player: () => hero, hook: () => 0 }
    const draw = vi.spyOn(Stage3.prototype, 'draw').mockImplementation(() => {})
    const hear = vi.spyOn(AudioBus.prototype, 'setListener').mockImplementation(() => {})
    const methods = () => [Stage3.prototype.draw, AudioBus.prototype.setListener, Input.prototype.takeLook]
    const had = methods()
    const leave = plugin.mount!(ctx as never) as () => void
    undo.push(() => { draw.mockRestore(); hear.mockRestore() })
    const siege = Object.create(Stage3.prototype) as Stage3
    Object.defineProperties(siege, { cutscene: { value: null, writable: true }, solidsKey: { value: 0 }, circles: { value: () => all }, match: { value: { ground } } })
    siege.draw(0, camera, true, false)
    ctx.phase = 'play'
    // over the hero's head, looking down: where the game's own camera ends up
    const frame = () => {
      camera.position.set(hero.x, 2.9, hero.z - 0.4)
      camera.lookAt(hero.x, 1.25, hero.z + 0.3)
      plugin.update!(ctx as never, 1 / 60)
      AudioBus.prototype.setListener.call({} as AudioBus, hero.x, 1.6, hero.z, 0)
    }
    return { plugin, ctx, camera, hero, siege, frame, leave, had, methods }
  }

  it('the hero is in the picture from head to foot, and the view is not of the ground', () => {
    const { camera, frame, hero, leave } = setup()
    for (let i = 0; i < 60; i++) frame()
    expect(hero.z - camera.position.z).toBeGreaterThan(5)
    camera.updateMatrixWorld()
    for (const y of [0.1, 1.7]) {
      const p = new THREE.Vector3(hero.x, y, hero.z).project(camera)
      expect(Math.abs(p.x)).toBeLessThan(0.1)
      expect(Math.abs(p.y)).toBeLessThan(0.9)
    }
    expect(-camera.getWorldDirection(new THREE.Vector3()).y).toBeLessThan(0.5)
    expect(LINE.gone.value).toBeGreaterThan(0.9)
    leave()
    expect(LINE.gone.value).toBe(0)
  })

  it('leaves the camera to a cutscene, a filmed moment, another mode, and boulders it cannot leave out', () => {
    const { camera, frame, ctx, hero, siege, leave } = setup()
    const still = () => { frame(); return Math.abs(hero.z - camera.position.z - 0.4) < 1e-9 && LINE.gone.value === 0 }
    expect(still()).toBe(false)
    ctx.hook = () => 3
    expect(still()).toBe(true)
    ctx.hook = () => 0
    ;(siege as unknown as { cutscene: unknown }).cutscene = {}
    expect(still()).toBe(true)
    ;(siege as unknown as { cutscene: unknown }).cutscene = null
    ctx.mode = 'duel'
    expect(still()).toBe(true)
    leave()
    const bare = setup(false)
    bare.frame()
    expect(bare.hero.z - bare.camera.position.z).toBeCloseTo(0.4)
    bare.leave()
  })

  it('takes everything away again', () => {
    const { leave, had, methods } = setup()
    expect(methods()).not.toEqual(had)
    leave()
    expect(methods()).toEqual(had)
  })
})

// The camera with a wall at the hero's back in a base siege (src/features/siege-back-to-wall): where it may stand, what is left
// out of the picture, and which of the siege's own measures the feature relies on.
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { FACE, buildingBoxes, fixedCircles, siegeGround } from '../src/bases/integration/stage3/ground.ts'
import { Stage3 } from '../src/bases/integration/stage3/index.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { siegeCircles } from '../src/bases/integration/stage3/siege-world.ts'
import { AudioBus } from '../src/game/audio.ts'
import { feelWalls } from '../src/game/camera.ts'
import { Input } from '../src/game/input.ts'
import type { Circle } from '../src/game/sim.ts'
import { CUT, addCut, clear, show } from '../src/features/siege-back-to-wall/cut.ts'
import { createBackToWall } from '../src/features/siege-back-to-wall/register.ts'
import { BACK, DRUM, RING, cuts, depth, drums, height, soft, step, tipOf, type Gap } from '../src/features/siege-back-to-wall/rules.ts'
import { stairCircles } from '../src/features/siege-wall-stairs/rules.ts'

const men = (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 1 as const, count: 6 }] })
const match = (player: 'attacker' | 'defender') => new SiegeMatch({
  seed: 7, attacker: 'flame', defender: 'stone', attackers: ['a', 'b'].map(men), defenders: ['f', 'g'].map(men),
  wallLevel: 2, turretLevel: 2, player, trophies: { attack: 700, defend: 700 },
})
const { W, D, T, TOWER } = RING
const m = match('defender')
const all: Circle[] = siegeCircles(m, fixedCircles(m.ground), 'defender')
drums(all)
all.push(...stairCircles(1), ...stairCircles(-1))
const hard = all.filter((c) => !soft(c, null))
const full = 6
const out = { dist: 0, own: 0 }
/** The hero at (x, z), the camera looking along `yaw`. */
const at = (x: number, z: number, yaw: number, gaps: { area: Gap }[] = []) => {
  const cx = x - Math.sin(yaw) * full
  const cz = z - Math.cos(yaw) * full
  const game = feelWalls(x, z, cx, cz, all)
  step(x, z, cx, cz, game, all, hard, gaps, out)
  return { game, ...out, ex: x - Math.sin(yaw) * out.dist, ez: z - Math.cos(yaw) * out.dist }
}
const undo: (() => void)[] = []
afterEach(() => undo.splice(0).forEach((f) => f()))

describe('the siege is built as the rules have it', () => {
  it('the towers in the wall and those behind the gate', () => {
    for (const f of ['stone', 'tide', 'flame', 'gale'] as const) for (const seed of [1, 7, 40]) {
      const g = siegeGround(f, seed)
      expect(g.field.turrets.map((t) => Math.abs(t.x)).sort((a, b) => a - b)).toEqual(DRUM.x.flatMap((x) => [x, x]))
      expect(g.field.turrets.every((t) => t.z === -DRUM.z)).toBe(true)
      const towers = buildingBoxes(g.layout).filter((b) => b.id.startsWith('gate-tower'))
      expect(towers).toHaveLength(2)
      for (const b of towers) expect([Math.min(Math.abs(b.minX), Math.abs(b.maxX)), Math.max(Math.abs(b.minX), Math.abs(b.maxX)), b.minZ, b.maxZ]).toEqual([TOWER.in, TOWER.out, TOWER.back, TOWER.front])
    }
    expect(FACE).toBe(-D - T)
  })

  it('a tower that stops the hero stands in nobody’s way through the wall', () => {
    const round: Circle[] = []
    drums(round)
    // (the gate, and the two sections that can be broken: ground.ts PART_OF)
    for (const id of ['war-gate', 'front-left-1', 'front-right-3']) {
      const { box, kind } = m.walls.parts.find((p) => p.id === id)!
      const mid = (box.minX + box.maxX) / 2
      const half = kind === 'gate' ? (box.maxX - box.minX) / 2 : 1
      for (const c of round) expect(Math.abs(c.x - mid) - c.r).toBeGreaterThan(half + 0.45)
    }
    for (const c of round) for (const s of stairCircles(1)) expect(Math.hypot(c.x - s.x, c.z - s.z)).toBeGreaterThan(c.r)
  })
})

describe('with a wall at the hero’s back', () => {
  const spots: [string, number, number, number][] = [
    ['beside the stairs', 28, -39.4, 0], ['the shut gate', 0, -39.4, 0], ['the left wall', -36.4, 5, Math.PI / 2],
    ['the right wall', 36.4, 5, -Math.PI / 2], ['the back wall', 0, 39.4, Math.PI], ['the front wall, on the field', 17, -43.6, Math.PI], ['its wing', -44, -43.6, Math.PI],
  ]
  it.each(spots)('%s: the camera has room', (_n, x, z, yaw) => {
    const s = at(x, z, yaw)
    expect(s.game).toBeLessThan(1)
    expect(s.dist).toBeGreaterThan(3)
  })

  it('it never comes out on the other side of the wall, wherever one stands and looks', () => {
    for (let x = -W + 0.6; x < W; x += 1.7) for (const z of [-D + 0.6, -D + 1.5, -D + 3, D - 0.6]) for (let yaw = 0; yaw < 6.28; yaw += 0.17) {
      if (all.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + 0.4)) continue
      const s = at(x, z, yaw)
      expect(s.dist).toBeGreaterThanOrEqual(s.game)
      if (s.own === 0) continue
      expect(Math.abs(s.ex)).toBeLessThan(W + T - BACK.shell + 1e-6)
      expect(Math.abs(s.ez)).toBeLessThan(D + T - BACK.shell + 1e-6)
      for (const c of hard) expect(Math.hypot(c.x - s.ex, c.z - s.ez)).toBeGreaterThan(c.r)
    }
    for (let x = -50; x < 50; x += 2.3) for (let yaw = 0; yaw < 6.28; yaw += 0.17) {
      const s = at(x, FACE - 0.6, yaw)
      if (s.own > 0) expect(s.ez).toBeLessThan(-D - BACK.shell + 1e-6)
    }
  })

  it('keeps out of the rubble of a breach', () => {
    const gaps = [{ area: { minX: -5, maxX: 5, minZ: FACE, maxZ: -D } }]
    expect(at(5.4, -39.4, 0).own).toBeGreaterThan(0.9)
    const beside = at(5.4, -39.4, 0, gaps)
    expect(beside.own).toBe(0)
    expect(beside.dist).toBe(beside.game)
    expect(at(28, -39.4, 0, gaps)).toEqual(at(28, -39.4, 0))
  })

  it('leaves the game’s own camera alone in the open, and before what is no wall', () => {
    expect(at(0, 0, 0).own).toBe(0)
    // (a rock, the smithy: solid to it as ever)
    const smithy = at(29, -2.9, 0)
    expect(smithy.game).toBeLessThan(BACK.room)
    expect(smithy.dist).toBe(smithy.game)
    expect(depth(0, 0, 0, 1)).toBeCloseTo(D + T - BACK.shell)
  })
})

describe('what is left out', () => {
  const x = { side: 1, at: 0, share: 0 }
  const z = { side: 1, at: 0, share: 0 }
  it('nothing while the eye is before the wall, all behind its face once it is in it', () => {
    cuts(0, -39.4, 0, -39.9, x, z)
    expect([x.share, z.share]).toEqual([0, 0])
    cuts(0, -39.4, 0, -42, x, z)
    expect([x.share, z.share, z.side, z.at]).toEqual([0, 1, -1, D - BACK.proud])
    cuts(-36.4, 5, -39, 5, x, z)
    expect([x.share, z.share, x.side, x.at]).toEqual([1, 0, -1, W - BACK.proud])
    // from the field it is the base that goes, and never the field
    cuts(10, -43.6, 10, -41, x, z)
    expect([x.share, z.share, z.side, z.at]).toEqual([0, 1, 1, FACE - BACK.proud])
  })

  it('is written into a material’s shader once, on top of what is there', () => {
    const mat = new THREE.MeshStandardMaterial()
    const was = vi.fn()
    mat.onBeforeCompile = was
    expect(addCut(mat)).toBe(true)
    expect(addCut(mat)).toBe(false)
    const s = { uniforms: {} as Record<string, unknown>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader }
    mat.onBeforeCompile(s as never, null as never)
    expect(was).toHaveBeenCalledOnce()
    expect(s.vertexShader).toContain('vEbbw = (modelMatrix')
    expect(s.fragmentShader).toContain('< ebbwCut) discard;')
    expect(s.uniforms.uEbbwX).toBe(CUT.x)
    expect(mat.customProgramCacheKey()).toContain('|siege-back-to-wall')
    const torch = new THREE.MeshStandardMaterial({ name: 'siege-torches' })
    addCut(torch)
    expect(torch.customProgramCacheKey()).not.toBe(mat.customProgramCacheKey())
  })

  it('shows and clears', () => {
    cuts(0, -39.4, 0, -42, x, z)
    show(x, z)
    expect(CUT.z.value.toArray()).toEqual([-1, D - BACK.proud, 1, 0])
    clear()
    expect(CUT.x.value.z + CUT.z.value.z).toBe(0)
  })
})

it('stands as high as the game’s camera would, and knows its tip again', () => {
  for (const tip of [0.25, 0.4, 0.9]) expect(tipOf(height(5, tip), 5)).toBeCloseTo(tip, 5)
  expect(height(0.4, 0.4)).toBeGreaterThan(height(3, 0.4) - 0.2)
})

describe('in the game', () => {
  const setup = () => {
    const plugin = createBackToWall()
    const camera = new THREE.PerspectiveCamera(58, 844 / 390, 0.1, 500)
    const hero = { x: 0, y: 0, z: -39.4, yaw: 0, hp: 1, maxHp: 1 }
    const ctx = { mode: 'siege', phase: 'play', paused: false, scene: new THREE.Scene(), camera, player: () => hero, hook: () => 0 }
    const draw = vi.spyOn(Stage3.prototype, 'draw').mockImplementation(() => {})
    const hear = vi.spyOn(AudioBus.prototype, 'setListener').mockImplementation(() => {})
    const before = [Stage3.prototype.draw, Stage3.prototype.circles, AudioBus.prototype.setListener, Input.prototype.takeLook]
    const leave = plugin.mount!(ctx as never) as () => void
    undo.push(() => { draw.mockRestore(); hear.mockRestore() })
    const siege = Object.assign(Object.create(Stage3.prototype), { world: { stoneMat: new THREE.MeshStandardMaterial() }, match: m, fixed: fixedCircles(m.ground), side: 'defender' }) as Stage3
    Object.defineProperties(siege, { cutscene: { value: null, writable: true }, solidsKey: { value: 0, writable: true } })
    siege.draw(0, camera, true, false)
    // over the hero's head, looking down: where the game's own camera ends up
    const frame = () => {
      camera.position.set(0, 2.9, hero.z - 0.5)
      camera.lookAt(0, 1.25, hero.z + 0.3)
      plugin.update!(ctx as never, 1 / 60)
      AudioBus.prototype.setListener.call({} as AudioBus, hero.x, 1.6, hero.z, 0)
    }
    return { plugin, ctx, camera, hero, siege, frame, leave, before }
  }

  it('steps back into the wall, over some frames, and the hero is in the picture', () => {
    const { camera, frame, leave, hero, siege } = setup()
    let was = 0.5
    for (let i = 0; i < 120; i++) {
      frame()
      const d = hero.z - camera.position.z
      // (no jump: under 7 m/s)
      expect(d - was).toBeLessThan(0.115)
      was = d
    }
    expect(was).toBeGreaterThan(2.9)
    expect(CUT.z.value.z).toBe(1)
    camera.updateMatrixWorld()
    for (const y of [0.1, 1.7]) {
      const p = new THREE.Vector3(0, y, hero.z).project(camera)
      expect(Math.abs(p.x)).toBeLessThan(0.4)
      expect(Math.abs(p.y)).toBeLessThan(0.95)
    }
    // the towers stop the hero while the feature is on
    expect(siege.circles().filter((c) => c.r === DRUM.solid)).toHaveLength(6)
    leave()
    expect(CUT.z.value.z).toBe(0)
  })

  it('leaves the camera to a cutscene, a filmed moment and a hero on the wall', () => {
    const { camera, frame, ctx, hero, siege, leave } = setup()
    const still = () => { frame(); return Math.abs(hero.z - camera.position.z - 0.5) < 1e-9 && CUT.z.value.z === 0 }
    ctx.hook = () => 3
    expect(still()).toBe(true)
    ctx.hook = () => 0
    hero.y = 7
    expect(still()).toBe(true)
    hero.y = 0
    ;(siege as unknown as { cutscene: unknown }).cutscene = {}
    expect(still()).toBe(true)
    ;(siege as unknown as { cutscene: unknown }).cutscene = null
    ctx.mode = 'duel'
    expect(still()).toBe(true)
    leave()
  })

  it('takes everything away again', () => {
    const { leave, before } = setup()
    leave()
    expect([Stage3.prototype.draw, Stage3.prototype.circles, AudioBus.prototype.setListener, Input.prototype.takeLook]).toEqual(before)
  })
})

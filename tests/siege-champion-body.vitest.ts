// A siege champion has a body (src/features/siege-champion-body): what of it is left out of the picture, where the hero is held,
// the piece of shader on the champion's real materials, the plugin on a real siege, and that a step makes no garbage.
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { FACTION_IDS, type FactionId } from '../src/bases/core/index.ts'
import { SiegeBossModel } from '../src/bases/city-expansion/faction-siege-bosses/index.ts'
import { followersOf, type Followers } from '../src/bases/integration/stage3/followers.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { SEE } from '../src/game/see-through.ts'
import { watch, type Seen } from '../src/features/siege-champion-body/body.ts'
import { ON } from '../src/features/siege-champion-body/glass.ts'
import plugin from '../src/features/siege-champion-body/register.ts'
import { GLASS, HOLD, Hold, leftOut } from '../src/features/siege-champion-body/rules.ts'
import { radiusOf } from '../src/features/siege-champions/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'

/** The match's camera on a phone: 6.7 m behind the hero, a little over their head; the chest is 1.3 m up. */
const CAM = [0, 3, -6.5] as const
const CHEST = [0, 1.3, 0] as const
const left = (x: number, y: number, z: number): number => leftOut(x, y, z, ...CAM, ...CHEST)
/** the point that hides (x, y, z), `share` of the way from the camera to it */
const before = (share: number, x: number, y: number, z: number): [number, number, number] => [x * share, CAM[1] + (y - CAM[1]) * share, CAM[2] + (z - CAM[2]) * share]

const VIEW = { state: 'walk', at: 0, attack: null, walked: 0, pace: 0, speed: 2, enraged: false, y: 0, sinceHurt: 99 } as const
const undo: (() => void)[] = []
afterEach(() => {
  for (const f of undo.splice(0).reverse()) f()
  ON.value = SEE.on.value = 0
})

describe('what is left out of the picture', () => {
  it('is nearly all that hides the hero, from the soles to the crown', () => {
    for (const y of [0.05, 0.9, 1.3, 1.8]) for (const x of [-0.35, 0, 0.35]) for (const share of [0.3, 0.5, 0.7, 0.85]) {
      expect(left(...before(share, x, y, 0)), `${x} ${y}, ${share} of the way`).toBeGreaterThan(0.9)
    }
  })

  it('is nothing of what stands beside or behind them', () => {
    expect(left(0, 1.3, 1)).toBe(0)
    expect(left(0, 3, 0.4)).toBe(0)
    expect(left(4, 1.3, -0.5)).toBe(0)
    expect(left(-3.5, 2, -1)).toBe(0)
  })

  it('leaves a ghost of the champion, but nothing at the lens', () => {
    for (let t = 0.3; t < 1.2; t += 0.05) for (let x = -5; x <= 5; x += 0.5) expect(left(...before(t, x, 1.3, 0))).toBeLessThanOrEqual(GLASS.most)
    expect(left(0.2, 2.9, -5.8)).toBe(1)
  })

  it('changes softly: no edge runs over the champion', () => {
    for (const y of [0.5, 2, 3.4]) {
      let was = left(-6, y, -3)
      for (let x = -6; x <= 6; x += 0.02) {
        const now = left(x, y, -3)
        // (2 cm at a time over an edge some 40 cm wide)
        expect(Math.abs(now - was)).toBeLessThan(0.08)
        was = now
      }
    }
  })
})

/** A hero who runs at `v` m/s in `yaw` for `s` seconds, held by the champion at the origin; the siege steps first, as in the game. */
function run(hold: Hold, at: { x: number; z: number }, v: number, yaw: number, s: number, dt: number, r = 1.3): { near: number; drawn: number[] } {
  let near = Infinity
  const drawn: number[] = []
  for (let t = 0; t < s; t += dt) {
    if (hold.press(dt, at.x, at.z, 0, 0, r, 0)) {
      at.x = hold.x
      at.z = hold.z
    }
    at.x += Math.sin(yaw) * v * dt
    at.z += Math.cos(yaw) * v * dt
    const d = Math.hypot(at.x, at.z)
    near = Math.min(near, d)
    drawn.push(d)
  }
  return { near, drawn }
}

describe('the hero is held at its surface', () => {
  const surface = 1.3 + HOLD.hero
  it('at any pace and frame rate, and does not shiver there', () => {
    // (the game's longest step is 0.05 s; 12 m/s is a sprint with a blow's step in)
    for (const dt of [1 / 20, 1 / 30, 1 / 60, 1 / 120]) for (const v of [1.6, 5, 9.9, 12]) {
      const { near, drawn } = run(new Hold(), { x: 0, z: -5 }, v, 0, 4, dt)
      // (one step in before it is noticed)
      expect(near).toBeGreaterThan(surface - v * dt - 0.02)
      for (const d of drawn.slice(-Math.round(0.4 / dt))) expect(Math.abs(d - surface), `${v} m/s at ${dt}`).toBeLessThan(0.021)
    }
  })

  it('and slides round it', () => {
    const at = { x: 0.5, z: -4 }
    run(new Hold(), at, 5, 0, 4, 1 / 60)
    expect(at.z).toBeGreaterThan(3)
  })

  it('lets whoever it came down on out at a walk, never throws them', () => {
    const hold = new Hold()
    const at = { x: 0.1, z: 0 }
    let was = 0.1
    for (let i = 0; i < 60; i++) {
      run(hold, at, 0, 0, 1 / 61, 1 / 60)
      const d = Math.hypot(at.x, at.z)
      expect(d - was).toBeLessThanOrEqual(HOLD.out / 60 + 1e-6)
      was = d
    }
    expect(was).toBeCloseTo(surface, 2)
    // (it leapt, or they flew over it: whoever is inside afterwards has not walked in)
    hold.free()
    expect(hold.press(1 / 60, 0.5, 0, 0, 0, 1.3, 0)).toBe(true)
    expect(hold.x).toBeLessThan(0.6)
    const mid = new Hold()
    expect(mid.press(1 / 60, 0, 0, 0, 0, 1.3, 0.4)).toBe(true)
    expect(Number.isFinite(mid.x + mid.z) && Math.hypot(mid.x, mid.z) > 0).toBe(true)
  })

  it('leaves everybody else alone', () => {
    const hold = new Hold()
    expect(hold.press(1 / 60, 0, 2, 0, 0, 1.3, 0)).toBe(false)
    expect(hold.press(0, 0, 0.2, 0, 0, 1.3, 0)).toBe(false)
  })
})

describe('on the champion\'s own body', () => {
  for (const f of FACTION_IDS) it(`of ${f}: every material has it before it is compiled, and keeps its own shader`, () => {
    const seen: Seen = { model: null, y: 0, state: 'enter' }
    undo.push(watch(seen, () => {}))
    const model = new SiegeBossModel(f, 'low')
    undo.push(() => model.dispose())
    model.pose(0, 1, 0, 2, 0.5, VIEW)
    model.pose(1 / 60, 1, 0, 2, 0.5, VIEW)
    expect(seen.model === model && seen.state === 'walk').toBe(true)
    const mats = new Set(model.root.children.filter((o): o is THREE.Mesh => (o as THREE.Mesh).isMesh).map((o) => o.material as THREE.Material))
    expect(mats.size).toBeGreaterThan(3)
    for (const m of mats) {
      expect(m.customProgramCacheKey()).toMatch(/^eb-siege-boss\|\w+\|\w+\|eb-champion-glass$/)
      const lib = (m as THREE.MeshBasicMaterial).isMeshBasicMaterial ? THREE.ShaderLib.basic : THREE.ShaderLib.standard
      const s = { uniforms: {} as Record<string, unknown>, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader }
      m.onBeforeCompile(s as unknown as THREE.WebGLProgramParametersWithUniforms, null as unknown as THREE.WebGLRenderer)
      expect([s.uniforms.uCbA, s.uniforms.uCbB, s.uniforms.uCbOn].every((u, i) => u === [SEE.a, SEE.b, ON][i])).toBe(true)
      expect(s.uniforms.uGone).toBeDefined()
      expect(s.vertexShader.match(/vCbW/g)).toHaveLength(2)
      expect(s.fragmentShader.match(/if \(uCbOn/g)).toHaveLength(1)
    }
  })
})

const men = (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 1 as const, count: 4 }] })
const siege = (player: 'attacker' | 'defender' | null, defender: FactionId = 'stone'): SiegeMatch => new SiegeMatch({
  seed: 7, attacker: 'gale', defender, attackers: ['a', 'b'].map(men), defenders: ['f', 'g'].map(men),
  wallLevel: 2, turretLevel: 2, player, trophies: { attack: 700, defend: 700 },
})

describe('the plugin', () => {
  it('holds the hero while the champion stands, and only then', async () => {
    let mode = 'siege'
    const player = { x: 0, y: 0, z: 0, yaw: 0, hp: 1, maxHp: 1 }
    const warp = vi.fn()
    const ctx = { get mode() { return mode }, hook: warp, player: () => player } as unknown as FeatureContext
    undo.push(plugin.mount!(ctx) as () => void)
    plugin.onModeChange!(ctx, 'siege')
    await vi.dynamicImportSettled()

    expect(followersOf(siege(null))).toHaveLength(0)
    const m = siege('attacker')
    const [keeper] = followersOf(m) as [Followers]
    m.hero = { x: 0, z: 5, yaw: 0, up: true }
    keeper.step(1 / 60) // (nobody there yet)
    const model = new SiegeBossModel('stone', 'low')
    undo.push(() => model.dispose())
    const step = (view: object): number => {
      warp.mockClear()
      m.hero!.x = 0
      m.hero!.z = 1.5
      model.pose(1 / 60, 0, 0, 0, 0, { ...VIEW, ...view })
      keeper.step(1 / 60)
      return warp.mock.calls.length
    }
    model.pose(1 / 60, 0, 0, 0, 0, VIEW)
    keeper.step(1 / 60) // (they see each other)
    expect(warp).not.toHaveBeenCalled()
    expect(step({})).toBe(1)
    expect(warp.mock.calls[0]).toEqual(['warp', m.hero.x, m.hero.z])
    expect(m.hero.z).toBeGreaterThanOrEqual(radiusOf('stone') + HOLD.hero)
    expect(m.hero.z).toBeLessThan(radiusOf('stone') + HOLD.hero + HOLD.pace / 59)
    // coming down, in a leap, falling apart; and a hero who has fallen or glides over it
    for (const v of [{ state: 'enter' }, { state: 'windup', y: 3 }, { state: 'dying' }, { state: 'gone' }]) expect(step(v)).toBe(0)
    player.y = 4
    expect(step({})).toBe(0)
    player.y = 1.5
    expect(step({})).toBe(1)
    m.hero.up = false
    expect(step({})).toBe(0)
    m.hero.up = true
    model.root.visible = false
    expect(step({})).toBe(0)
    model.root.visible = true

    // seen through in the siege, not in a raid on the walkable city: it has another camera
    SEE.on.value = 1
    step({})
    expect(ON.value).toBe(1)
    mode = 'city'
    step({})
    expect(ON.value).toBe(0)
  })

  it('gives everything back', async () => {
    const { pose, dispose } = SiegeBossModel.prototype
    const ctx = { mode: 'siege', hook: () => {}, player: () => null } as unknown as FeatureContext
    const off = plugin.mount!(ctx) as () => void
    plugin.onModeChange!(ctx, 'siege')
    await vi.dynamicImportSettled()
    expect(SiegeBossModel.prototype.pose).not.toBe(pose)
    off()
    expect(SiegeBossModel.prototype.pose === pose && SiegeBossModel.prototype.dispose === dispose).toBe(true)
    expect(followersOf(siege('attacker'))).toHaveLength(0)
  })
})

it('a step at its surface makes next to no garbage', { timeout: 30_000 }, async () => {
  // (plain node, which can be asked to tidy its memory first)
  const script = `
    import { Hold } from './src/features/siege-champion-body/rules.ts'
    const h = new Hold()
    const at = { x: 0.3, z: -3 }
    const go = (n) => { for (let i = 0; i < n; i++) { if (h.press(1 / 60, at.x, at.z, 0, 0, 1.3, 0)) { at.x = h.x; at.z = h.z } at.z += at.z > 2 ? -5 : 0.08 } }
    go(50000); gc(); const a = process.memoryUsage().heapUsed; go(20000); console.log((process.memoryUsage().heapUsed - a) / 20000)`
  const { stdout } = await promisify(execFile)(process.execPath, ['--expose-gc', '--experimental-strip-types', '--disable-warning=ExperimentalWarning', '--input-type=module', '-e', script], { cwd: fileURLToPath(new URL('..', import.meta.url)) })
  expect(Number(stdout)).toBeLessThan(200)
})

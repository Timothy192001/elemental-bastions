// The fire bowls round the duel ring (src/features/fire-bowls-aside): which are left out of the picture, that the shader and the
// fires go by the same rule, and what the feature relies on in `astra-combat-realism`, which draws them.
import { afterEach, describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { SEE } from '../src/game/see-through.ts'
import { DUEL } from '../src/game/duel.ts'
import { Effects } from '../src/features/astra-combat-realism/effects.ts'
import { Court } from '../src/features/astra-combat-realism/stage.ts'
import { ON, addCut } from '../src/features/fire-bowls-aside/cut.ts'
import plugin, { BOWLS } from '../src/features/fire-bowls-aside/register.ts'
import { ASIDE, aside } from '../src/features/fire-bowls-aside/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'

const undo: (() => void)[] = []
afterEach(() => {
  undo.splice(0).reverse().forEach((f) => f())
  SEE.on.value = 0
  SEE.a.value.set(0, 0, 0)
  SEE.b.value.set(0, 0, 0)
})

const court = () => {
  const root = new THREE.Group()
  const c = new Court(root, false)
  const fx = new Effects(root, false)
  undo.push(() => { c.dispose(); fx.dispose() })
  return { root, c, fx, bowls: root.getObjectByName(BOWLS) as THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> }
}
const places = (m: THREE.InstancedMesh) => Array.from({ length: m.count }, (_, i) => ({ x: m.instanceMatrix.array[i * 16 + 12], z: m.instanceMatrix.array[i * 16 + 14] }))
/** Everybody's own back to the ring: the eye `back` m behind a hero `out` m from the middle, who looks `turn` rad off it. */
const looks = function* (outs: readonly number[], back = 5.7) {
  for (const out of outs) for (let i = 0; i < 180; i++) for (const turn of [-0.6, -0.3, 0, 0.3, 0.6]) {
    const a = (i / 180) * Math.PI * 2
    const [hx, hz, yaw] = [Math.sin(a) * out, Math.cos(a) * out, a + Math.PI + turn]
    yield { hx, hz, ex: hx - Math.sin(yaw) * back, ez: hz - Math.cos(yaw) * back, yaw }
  }
}
const context = (scene: THREE.Object3D, more: Partial<{ phase: string; hp: number }> = {}) => {
  const state = { phase: 'play', hp: 100, ...more }
  return { state, ctx: { scene, mode: 'duel', get phase() { return state.phase }, player: () => ({ hp: state.hp }) } as unknown as FeatureContext }
}
const mount = (ctx: FeatureContext) => {
  const off = plugin.mount!(ctx) as () => void
  undo.push(off)
  plugin.onModeChange!(ctx, 'duel')
  return off
}

describe('which bowls go', () => {
  it('one between the eye and the hero is gone, one beyond the hero stays', () => {
    expect(aside(0, 0, 0, 6, 0, 3)).toBe(1)
    expect(aside(0, 0, 0, 6, 1.2, 4)).toBe(1)
    expect(aside(0, 0, 0, 6, 0, 6)).toBe(0)
    expect(aside(0, 0, 0, 6, 0.5, 14)).toBe(0)
  })

  it('one far off to the side stays, one right beside the eye goes', () => {
    expect(aside(0, 0, 0, 12, 7, 6)).toBe(0)
    expect(aside(0, 0, 0, 12, 3, 1)).toBe(1)
    expect(aside(0, 0, 0, 12, 1, -1)).toBe(1)
  })

  it('goes and comes back softly, without a jump, whichever way the camera swings', () => {
    let last = NaN
    for (let a = 0; a < Math.PI * 2; a += 0.002) {
      const v = aside(Math.sin(a) * 5.7, Math.cos(a) * 5.7, 0, 0, 3, 2)
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThanOrEqual(1)
      if (!Number.isNaN(last)) expect(Math.abs(v - last)).toBeLessThan(0.02)
      last = v
    }
  })

  it('is a number even with the eye in the hero’s own place', () => {
    expect(Number.isFinite(aside(3, 3, 3, 3, 3, 3))).toBe(true)
  })

  it('leaves no large bowl in the picture, wherever in the ring one stands', () => {
    const all = places(court().bowls)
    let gone = 0
    for (const { hx, hz, ex, ez, yaw } of looks([DUEL.ring, 20, 18, 16, 12, 6])) for (const b of all) {
      const [dx, dz] = [b.x - ex, b.z - ez]
      const ahead = dx * Math.sin(yaw) + dz * Math.cos(yaw)
      const side = Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw))
      const cut = aside(ex, ez, hx, hz, b.x, b.z)
      if (ahead > 0.3 && side < ahead && Math.hypot(dx, dz) < 4.5) {
        expect(cut).toBeGreaterThan(0.5)
        gone++
      }
      // and the ring keeps its bowls: of what is in the picture only what is nearer than the hero ever goes
      if (ahead > 5.7) expect(cut).toBe(0)
    }
    expect(gone).toBeGreaterThan(200)
  })
})

describe('the bowls’ shader', () => {
  const compile = (m: THREE.Material) => {
    const sh = { ...THREE.ShaderLib.standard, uniforms: {} } as Parameters<THREE.Material['onBeforeCompile']>[0]
    m.onBeforeCompile(sh, {} as THREE.WebGLRenderer)
    return sh
  }

  it('has the rule’s own numbers, reads the game’s sight line and keeps what was there', () => {
    const m = new THREE.MeshStandardMaterial()
    let called = 0
    m.onBeforeCompile = () => { called++ }
    m.customProgramCacheKey = () => 'before'
    expect(addCut(m)).toBe(true)
    expect(addCut(m)).toBe(false)
    const sh = compile(m)
    expect(called).toBe(1)
    expect(m.customProgramCacheKey()).toBe('before|fire-bowls-aside')
    expect(sh.uniforms.uEbfbEye).toBe(SEE.a)
    expect(sh.uniforms.uEbfbHero).toBe(SEE.b)
    expect(sh.uniforms.uEbfbOn).toBe(ON)
    for (const [a, b] of [ASIDE.along, ASIDE.side, ASIDE.near]) expect(sh.vertexShader).toContain(`smoothstep(${a.toFixed(3)}, ${b.toFixed(3)}`)
    expect(sh.fragmentShader).toContain('discard')
    m.dispose()
  })

  it('is in place as the duel is set up, before the bowls are first drawn', () => {
    const { root, bowls } = court()
    mount(context(root).ctx)
    expect(bowls.material.customProgramCacheKey()).toContain('fire-bowls-aside')
  })

  it('nothing happens where there are no bowls', () => {
    expect(() => mount(context(new THREE.Group()).ctx)).not.toThrow()
  })
})

describe('their fires', () => {
  /** how bright each fire is drawn: three sprites a fire, opacity in the instance's second column */
  const light = (c: Court, fx: Effects) => {
    fx.begin(0)
    c.show(fx)
    const a = fx.batch.instanceMatrix.array
    return Array.from({ length: fx.batch.count }, (_, i) => ({ x: a[i * 16], z: a[i * 16 + 2], a: a[i * 16 + 7] }))
  }
  const eye = (b: { x: number; z: number }) => {
    // the hero 2 m inside the ring before that bowl, the eye behind them
    const r = Math.hypot(b.x, b.z)
    SEE.b.value.set((b.x / r) * 20, 1.3, (b.z / r) * 20)
    SEE.a.value.set((b.x / r) * 25.7, 3, (b.z / r) * 25.7)
  }

  it('go with their bowls; every other fire burns as before', () => {
    const { root, c, fx, bowls } = court()
    const { ctx } = context(root)
    const before = light(c, fx)
    mount(ctx)
    const b = places(bowls)[4]
    eye(b)
    expect(light(c, fx)).toEqual(before) // (nobody plays: whole)
    SEE.on.value = 1
    plugin.update!(ctx, 1 / 60)
    const now = light(c, fx)
    expect(now.length).toBe(before.length - 3)
    expect(now).toEqual(before.filter((s) => Math.hypot(s.x - b.x, s.z - b.z) > 0.01))
  })

  it('are dimmed with a bowl that is half gone, and sparks of a blow never are', () => {
    const { root, c, fx, bowls } = court()
    const { ctx } = context(root)
    const before = light(c, fx)
    mount(ctx)
    const b = places(bowls)[4]
    eye(b)
    SEE.on.value = 0.5
    plugin.update!(ctx, 1 / 60)
    const mine = (s: { x: number; z: number }) => Math.hypot(s.x - b.x, s.z - b.z) < 0.01
    const [was, now] = [before.filter(mine), light(c, fx).filter(mine)]
    expect(now.length).toBe(3)
    now.forEach((s, i) => expect(s.a / was[i].a).toBeCloseTo(0.5, 5))
    const n = fx.batch.count
    ;(fx as unknown as { draw(...a: number[]): void }).draw(b.x, 1, b.z, 1, 0xffffff, 0.7, 0)
    expect(fx.batch.instanceMatrix.array[n * 16 + 7]).toBeCloseTo(0.7, 5)
  })

  it('everything is as it was once the feature is gone', () => {
    const own = Effects.prototype.torch
    const off = mount(context(new THREE.Group()).ctx)
    expect(Effects.prototype.torch).not.toBe(own)
    off()
    expect(Effects.prototype.torch).toBe(own)
    expect(ON.value).toBe(0)
  })
})

describe('when', () => {
  it('follows the game’s sight line, and photo mode’s own camera has every bowl', () => {
    const { ctx } = context(new THREE.Group())
    mount(ctx)
    for (const v of [0, 0.4, 1, 0.6, 0]) {
      SEE.on.value = v
      plugin.update!(ctx, 1 / 60)
      expect(ON.value).toBe(v)
    }
  })

  it('no bowl comes back in front of a hero who lies beaten; all do with the results', () => {
    const { ctx, state } = context(new THREE.Group())
    mount(ctx)
    SEE.on.value = 1
    plugin.update!(ctx, 1 / 60)
    state.hp = 0
    SEE.on.value = 0
    for (const phase of ['play', 'ending']) {
      state.phase = phase
      plugin.update!(ctx, 1 / 60)
      expect(ON.value).toBe(1)
    }
    state.phase = 'ended'
    plugin.update!(ctx, 1 / 60)
    expect(ON.value).toBe(0)
  })

  it('leaves next to nothing behind a tick (Node 22)', () => {
    const { root, c, fx } = court()
    const { ctx } = context(root)
    SEE.on.value = 1
    const run = (n: number) => { for (let i = 0; i < n; i++) { plugin.update!(ctx, 1 / 60); SEE.a.value.x += 0.001; fx.begin(0); c.show(fx) } }
    const cost = () => {
      let least = Infinity
      for (let k = 0; k < 12; k++) {
        const was = process.memoryUsage().heapUsed
        run(400)
        const more = (process.memoryUsage().heapUsed - was) / 400
        if (more >= 0) least = Math.min(least, more)
      }
      return least
    }
    run(6000)
    const without = cost()
    mount(ctx)
    run(6000)
    const mine = cost()
    console.log(`fires: ${without.toFixed(0)} bytes a tick without, ${mine.toFixed(0)} with`)
    expect(mine - without).toBeLessThan(600)
  })
})

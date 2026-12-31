// Firelight on the duel ring's bronze bowls (src/features/astra-duel-firelit-bronze): which parts of a bowl its fire reaches,
// that the shader says the same and keeps what was there, that it goes in before the bowls are first drawn and is never built
// again in the fight, that it lives with fire-bowls-aside's cut, and what a frame of it leaves for the garbage collector.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import * as THREE from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { BANNED } from '../docs/elemental-bases/ip-audit/safe.mjs'
import { SEE } from '../src/game/see-through.ts'
import { Effects } from '../src/features/astra-combat-realism/effects.ts'
import { Court } from '../src/features/astra-combat-realism/stage.ts'
import { ON, addCut } from '../src/features/fire-bowls-aside/cut.ts'
import { FIRELIT, KEY, addFirelight, compose, hasFirelight, removeFirelight } from '../src/features/astra-duel-firelit-bronze/bronze.ts'
import plugin, { BOWLS, FIRES } from '../src/features/astra-duel-firelit-bronze/register.ts'
import { BRONZE, flicker, glint as shine, insideRadius, lit, look, rimAngle, rimPlace } from '../src/features/astra-duel-firelit-bronze/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'

const FOLDER = 'src/features/astra-duel-firelit-bronze'
// Stricter than BANNED: any substring, any case. Built from pieces so this file never spells the words.
const STRICT_WORDS = new RegExp([['ava', 'tar'].join(''), ['be', 'nd'].join('')].join('|'), 'i')
const undo: (() => void)[] = []
afterEach(() => {
  undo.splice(0).reverse().forEach((f) => f())
  SEE.on.value = 0
  ON.value = 0
})

/** The ring's bowls and fires as astra-combat-realism builds them (its own lights left out, as on a phone). */
const court = () => {
  const root = new THREE.Group()
  const c = new Court(root, false)
  const fx = new Effects(root, false)
  undo.push(() => { c.dispose(); fx.dispose() })
  return { root, c, fx, bowls: root.getObjectByName(BOWLS) as THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> }
}
const context = (scene: THREE.Object3D, more: Partial<{ paused: boolean; tier: string }> = {}) => {
  const state = { paused: false, tier: 'high', ...more }
  const info = { tier: 'high' }
  const hook = (name: string) => {
    if (name !== 'perfInfo') throw new Error('no hook ' + name)
    info.tier = state.tier
    return info
  }
  return { state, ctx: { scene, mode: 'duel', phase: 'play', get paused() { return state.paused }, player: () => null, hook } as unknown as FeatureContext }
}
const mount = (ctx: FeatureContext, mode = 'duel') => {
  const off = plugin.mount!(ctx) as () => void
  undo.push(off)
  plugin.onModeChange!(ctx, mode)
  return off
}
const compile = (m: THREE.Material) => {
  const sh = { ...THREE.ShaderLib.standard, uniforms: {} } as Parameters<THREE.Material['onBeforeCompile']>[0]
  m.onBeforeCompile(sh, {} as THREE.WebGLRenderer)
  return sh
}

/** Every facet of the bowl's lathe: which of the profile's segments it lies on, points across it, and its outward facing. */
function facets(g: THREE.BufferGeometry) {
  const p = g.attributes.position
  const idx = g.index!
  const rows = 12 // (points in the profile)
  const out: { seg: number; up: number; points: { y: number; r: number }[] }[] = []
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), q = new THREE.Vector3()
  for (let t = 0; t < idx.count; t += 3) {
    const i = idx.getX(t), j = idx.getX(t + 1), k = idx.getX(t + 2)
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, j); c.fromBufferAttribute(p, k)
    n.subVectors(b, a).cross(q.subVectors(c, a))
    if (n.lengthSq() < 1e-12) continue // (where the profile meets the axis)
    n.normalize()
    const seg = Math.min(i % rows, j % rows, k % rows)
    const points: { y: number; r: number }[] = []
    for (const [u, v] of [[1 / 3, 1 / 3], [0.1, 0.1], [0.8, 0.1], [0.1, 0.8], [0.45, 0.45], [0.05, 0.5], [0.5, 0.05]]) {
      q.copy(a).multiplyScalar(1 - u - v).addScaledVector(b, u).addScaledVector(c, v)
      points.push({ y: q.y, r: Math.sqrt(q.x * q.x + q.z * q.z) })
    }
    out.push({ seg, up: n.y, points })
  }
  return out
}

describe('what of a bowl its fire reaches', () => {
  // the profile's segments, by the point each starts at (stage.ts): 0..2 foot, 3 stem, 4..5 collar, 6 cup, 7 lip, 8 crown,
  // 9 inside wall, 10 floor
  const SHADE = [0, 1, 2, 3, 4, 5, 6, 7]
  const LIT = [8, 9, 10]

  it('the inside and the crown take the fire’s light, all over', () => {
    const all = facets(court().bowls.geometry)
    const inside = all.filter((f) => LIT.includes(f.seg))
    expect(inside.length).toBeGreaterThan(20)
    for (const f of inside) {
      expect(f.up).toBeGreaterThan(0.5)
      expect(lit(f.points[0].y, f.points[0].r, f.up)).toBeGreaterThan(0.95)
      for (const p of f.points) expect(lit(p.y, p.r, f.up)).toBeGreaterThan(0.6)
    }
  })

  it('collar, stem, foot and the outside of the bowl keep their shade: not a point of them is lit', () => {
    const all = facets(court().bowls.geometry)
    const shade = all.filter((f) => SHADE.includes(f.seg))
    expect(shade.length).toBeGreaterThan(100)
    for (const f of shade) for (const p of f.points) expect(lit(p.y, p.r, f.up)).toBe(0)
  })

  it('the inside wall’s outline is the lathe’s own', () => {
    for (const [r, y] of BRONZE.inside) expect(insideRadius(y)).toBeCloseTo(r, 6)
    expect(insideRadius(1.37)).toBeGreaterThan(0.35)
    expect(insideRadius(1.37)).toBeLessThan(0.48)
  })

  it('the rolled rim turns from inward over the crown to down the lip; nothing else is on it', () => {
    expect(rimAngle(rimPlace(1.46, 0.48))).toBeCloseTo(BRONZE.roll[0], 6)
    expect(rimAngle(rimPlace(1.46, 0.58))).toBeCloseTo(BRONZE.roll[1], 6)
    expect(rimAngle(rimPlace(BRONZE.rim.lip, 0.565))).toBeCloseTo(BRONZE.roll[2], 6)
    const mid = rimAngle(rimPlace(1.46, 0.53))
    expect(Math.abs(mid - Math.PI / 2)).toBeLessThan(0.25) // the crown's middle faces up
    for (const [y, r] of [[0.6, 0.21], [1.06, 0.28], [1.2, 0.36], [1.3, 0.36], [0.1, 0.5]]) expect(rimPlace(y, r)).toBeNaN()
  })

  it('the glint lies where the rim mirrors its own fire to an eye outside the ring, low and level, and never on the outer lip', () => {
    const F = BRONZE.fire.y
    // in the plane through the bowl's axis and the eye: x outward, y up
    const glint = (y: number, r: number, ex: number, ey: number) => {
      const a = rimAngle(rimPlace(y, r))
      const unit = (x: number, z: number) => { const l = Math.sqrt(x * x + z * z); return [x / l, z / l] }
      const [lx, ly] = unit(-r, F - y)
      const [vx, vy] = unit(ex - r, ey - y)
      return shine(Math.cos(a), Math.sin(a), 0, lx, ly, 0, vx, vy, 0)
    }
    // an eye 4 m out, a little above the rim: the crown holds a bright, narrow line
    for (const [ex, ey] of [[4, 1.75], [2, 2.6], [6, 3]]) {
      let best = 0, wide = 0
      for (let r = 0.48; r <= 0.58; r += 0.001) { const g = glint(1.46, r, ex, ey); best = Math.max(best, g); if (g > 0.5) wide += 0.001 }
      expect(best).toBeGreaterThan(0.6)
      expect(wide).toBeGreaterThan(0.002)
      expect(wide).toBeLessThan(0.03) // (narrow: a centimetre or two of a ten-centimetre rim)
    }
    // and from across the ring, beyond its own fire, the near half of the rim holds no line
    let behind = 0
    for (let r = 0.48; r <= 0.58; r += 0.001) behind = Math.max(behind, glint(1.46, r, -4, 1.75))
    expect(behind).toBeLessThan(0.1)
    for (let y = BRONZE.rim.lip; y < BRONZE.rim.top - 0.015; y += 0.01) expect(glint(y, 0.57, 4, 1.75)).toBe(0)
  })

  it('each bowl’s fire breathes on its own, about its own brightness, and holds still for less motion', () => {
    let lo = Infinity, hi = -Infinity, sum = 0, n = 0
    for (let t = 0; t < 20; t += 0.013) for (let i = 0; i < 12; i++) {
      const v = flicker(t, i, BRONZE.flicker.amount)
      lo = Math.min(lo, v); hi = Math.max(hi, v); sum += v; n++
    }
    expect(lo).toBeGreaterThanOrEqual(1 - BRONZE.flicker.amount - 1e-9)
    expect(hi).toBeLessThanOrEqual(1 + BRONZE.flicker.amount + 1e-9)
    expect(Math.abs(sum / n - 1)).toBeLessThan(0.02)
    const now = Array.from({ length: 12 }, (_, i) => flicker(2.4, i, BRONZE.flicker.amount))
    expect(new Set(now.map((v) => v.toFixed(3))).size).toBe(12)
    for (let i = 0; i < 12; i++) expect(flicker(3.3, i, 0)).toBe(1)
    // (its main wave is the fire sprite's own: Effects.torch, sin(11 t + 2.9 i))
    expect(BRONZE.flicker.waves[0].slice(0, 2)).toEqual([11, 2.9])
    expect(look('low', false)).toEqual({ detail: 0, amount: BRONZE.flicker.amount })
    expect(look('high', true)).toEqual({ detail: 1, amount: 0 })
    expect(look('auto', false).detail).toBe(1)
  })
})

describe('the bowls’ shader', () => {
  it('has the rules’ own numbers, the shared uniforms, and keeps what was there', () => {
    const m = new THREE.MeshStandardMaterial()
    let called = 0
    m.onBeforeCompile = () => { called++ }
    m.customProgramCacheKey = () => 'before'
    expect(addFirelight(m)).toBe(true)
    expect(addFirelight(m)).toBe(false)
    expect(hasFirelight(m)).toBe(true)
    const sh = compile(m)
    expect(called).toBe(1)
    expect(m.customProgramCacheKey()).toBe('before|' + KEY)
    expect(sh.uniforms.uEbdbClock).toBe(FIRELIT.clock)
    expect(sh.uniforms.uEbdbLook).toBe(FIRELIT.look)
    expect(sh.uniforms.uEbdbFire).toBe(FIRELIT.fire)
    expect(sh.vertexShader).toContain('gl_InstanceID')
    expect(sh.vertexShader).toContain(`${BRONZE.fire.y}`)
    expect(sh.fragmentShader).toContain(`smoothstep(${BRONZE.under[0]}, ${BRONZE.under[1]}, ebdbY)`)
    expect(sh.fragmentShader).toContain(`smoothstep(${BRONZE.facing[0]}, ${BRONZE.facing[1]}, ebdbUp)`)
    expect(sh.fragmentShader).toContain(`* ${BRONZE.glint.sharp}.0)`)
    // after three.js's own lights, before the ambient occlusion and the sum: the bronze's own sun and sky are kept, and fog
    // and tone mapping come after
    const f = sh.fragmentShader
    expect(f.indexOf('uEbdbLook.x > 0.001')).toBeGreaterThan(f.indexOf('#include <lights_fragment_end>'))
    expect(f.indexOf('uEbdbLook.x > 0.001')).toBeLessThan(f.indexOf('#include <aomap_fragment>'))
    expect(f.indexOf('#include <fog_fragment>')).toBeGreaterThan(f.indexOf('uEbdbLook.x > 0.001'))
    // nothing new in the scene's light: no light, no pass, no texture
    expect(f).not.toMatch(/sampler2D uEbdb|texture2D\(uEbdb/)
    m.dispose()
  })

  it('every varying it adds is its own (vEbdb), declared once in each stage', () => {
    const m = new THREE.MeshStandardMaterial()
    addFirelight(m)
    const sh = compile(m)
    for (const v of ['vEbdbLocal', 'vEbdbFire', 'vEbdbBase', 'vEbdbAxis', 'vEbdbFlick'])
      for (const text of [sh.vertexShader, sh.fragmentShader]) expect(text.match(new RegExp(`varying \\w+ ${v};`, 'g'))?.length).toBe(1)
    m.dispose()
  })

  it('is left out where the shader has no place for it', () => {
    expect(compose('void main() {}', '#include <lights_fragment_end>')).toBeNull()
    expect(compose('#include <project_vertex>', 'void main() {}')).toBeNull()
    expect(compose('#include <project_vertex>', '#include <aomap_fragment>')?.fragment.indexOf('uEbdbLook.x')).toBeLessThan(
      compose('#include <project_vertex>', '#include <aomap_fragment>')!.fragment.indexOf('#include <aomap_fragment>'))
  })

  it('lives with fire-bowls-aside’s cut: a fragment the cut throws away is gone before any firelight is worked out', () => {
    const m = new THREE.MeshStandardMaterial()
    const key = m.customProgramCacheKey()
    addFirelight(m)
    addCut(m) // (fire-bowls-aside comes after this in folder order)
    const sh = compile(m)
    expect(m.customProgramCacheKey()).toBe(`${key}|${KEY}|fire-bowls-aside`)
    expect(sh.uniforms.uEbfbOn).toBe(ON)
    expect(sh.uniforms.uEbdbLook).toBe(FIRELIT.look)
    const f = sh.fragmentShader
    expect(f.indexOf('discard')).toBeGreaterThan(-1)
    expect(f.indexOf('discard')).toBeLessThan(f.indexOf('uEbdbLook.x > 0.001'))
    // nothing the firelight adds is drawn by itself: it adds to the bronze's own light and to nothing else
    expect(f).not.toMatch(/gl_FragColor\s*=.*ebdb/)
    expect(sh.vertexShader).toContain('vEbfbCut')
    expect(sh.vertexShader).toContain('vEbdbFlick')
    m.dispose()
  })

  it('taken off again, it is as it was; under another feature’s layer it stays in but adds nothing', () => {
    const m = new THREE.MeshStandardMaterial()
    const own = m.onBeforeCompile, ownKey = m.customProgramCacheKey
    addFirelight(m)
    removeFirelight(m)
    expect(m.onBeforeCompile).toBe(own)
    expect(m.customProgramCacheKey).toBe(ownKey)
    expect(hasFirelight(m)).toBe(false)
    const n = new THREE.MeshStandardMaterial()
    addFirelight(n)
    addCut(n)
    removeFirelight(n)
    const sh = compile(n)
    expect(sh.fragmentShader).toContain('discard')
    expect(sh.fragmentShader).not.toContain('uEbdbLook')
    expect(sh.uniforms.uEbdbLook).toBeUndefined()
  })
})

describe('in the duel', () => {
  it('is in place as the duel is set up, before the bowls are first drawn; once only', () => {
    const { root, bowls } = court()
    const v = bowls.material.version
    mount(context(root).ctx)
    expect(bowls.material.customProgramCacheKey()).toContain(KEY)
    expect(bowls.material.version).toBe(v + 1)
    expect(FIRELIT.look.value.x).toBe(1)
  })

  it('in the fight: no shader is built again, no light, mesh or pass is added; the bronze breathes with its fire’s clock', () => {
    const { root, bowls, fx, c } = court()
    const { ctx, state } = context(root)
    const count = () => { let n = 0, lights = 0; root.traverse((o) => { n++; if ((o as THREE.Light).isLight) lights++ }); return { n, lights } }
    const was = count()
    mount(ctx)
    const v = bowls.material.version
    const key = bowls.material.customProgramCacheKey()
    for (let i = 0; i < 600; i++) {
      fx.begin(1 / 60)
      c.show(fx)
      fx.end(1 / 60)
      plugin.update!(ctx, 1 / 60)
      expect(FIRELIT.clock.value).toBe(fx.time.value)
    }
    expect(fx.time.value).toBeGreaterThan(9)
    state.paused = true
    const t = FIRELIT.clock.value
    fx.begin(0)
    plugin.update!(ctx, 1 / 60)
    expect(FIRELIT.clock.value).toBe(t)
    expect(bowls.material.version).toBe(v)
    expect(bowls.material.customProgramCacheKey()).toBe(key)
    expect(count()).toEqual(was)
  })

  it('keeps its own clock where the fires are not there, and stands still while paused', () => {
    const { root } = court()
    root.getObjectByName(FIRES)!.removeFromParent()
    const { ctx, state } = context(root)
    mount(ctx)
    const t = FIRELIT.clock.value
    plugin.update!(ctx, 0.05)
    expect(FIRELIT.clock.value).toBeCloseTo(t + 0.05, 9)
    state.paused = true
    plugin.update!(ctx, 0.05)
    expect(FIRELIT.clock.value).toBeCloseTo(t + 0.05, 9)
  })

  it('leaving the duel turns it off without a rebuild; elsewhere and without bowls nothing happens', () => {
    const { root, bowls } = court()
    const { ctx } = context(root)
    mount(ctx)
    const v = bowls.material.version
    plugin.onModeChange!(ctx, 'menu')
    expect(FIRELIT.look.value.x).toBe(0)
    expect(bowls.material.version).toBe(v)
    expect(hasFirelight(bowls.material)).toBe(false)
    expect(() => mount(context(new THREE.Group()).ctx)).not.toThrow()
    const other = court()
    mount(context(other.root).ctx, 'siege')
    expect(hasFirelight(other.bowls.material)).toBe(false)
  })

  it('auto quality follows the game’s tier, in the fight too, by a uniform only', () => {
    const { root, bowls } = court()
    const { ctx, state } = context(root, { tier: 'low' })
    mount(ctx)
    const v = bowls.material.version
    expect(FIRELIT.look.value.y).toBe(0) // (the setting is 'auto' here: low tier, no glint)
    state.tier = 'high'
    for (let i = 0; i < 150; i++) plugin.update!(ctx, 1 / 60)
    expect(FIRELIT.look.value.y).toBe(1)
    expect(bowls.material.version).toBe(v)
  })

  it('with fire-bowls-aside on top: both in one program, and unmounting leaves the cut as it is', () => {
    const { root, bowls } = court()
    const { ctx } = context(root)
    const off = mount(ctx)
    addCut(bowls.material)
    const key = bowls.material.customProgramCacheKey()
    expect(key).toContain(`|${KEY}|fire-bowls-aside`)
    off()
    expect(FIRELIT.look.value.x).toBe(0)
    expect(bowls.material.customProgramCacheKey()).toBe(key)
    expect(compile(bowls.material).fragmentShader).toContain('discard')
  })

  it('leaves next to nothing behind a tick (Node 22)', () => {
    const { root, c, fx } = court()
    const { ctx } = context(root)
    const run = (n: number) => { for (let i = 0; i < n; i++) { fx.begin(1 / 60); c.show(fx); fx.end(1 / 60); plugin.update!(ctx, 1 / 60) } }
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
    console.log(`firelit bronze: ${without.toFixed(0)} bytes a tick without, ${mine.toFixed(0)} with`)
    expect(mine - without).toBeLessThan(200)
  })
})

describe('the folder', () => {
  it('own words only, nothing on the page, no light of its own, no chance', () => {
    const files = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(`${d}/${f}`).isDirectory() ? files(`${d}/${f}`) : [`${d}/${f}`]))
    for (const f of files(FOLDER)) {
      if (/\.(jpg|png)$/.test(f)) continue
      const text = readFileSync(f, 'utf8')
      expect(`${f} ${BANNED.exec(`${f}\n${text}`)?.[0] ?? ''}`).toBe(`${f} `)
      expect(text).not.toMatch(STRICT_WORDS)
      if (f.includes('/lab/')) continue
      expect(text).not.toMatch(/createElement\(|new THREE\.\w*Light\(|Math\.random|game\/game\.ts|Math\.hypot|[\w)\]] *\*\* *[\w(]/)
    }
  })
})

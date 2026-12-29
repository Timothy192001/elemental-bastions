// The rings on the ground (src/features/quiet-ground-rings): the fighters' and the healing tents' are found where the game puts
// them, are patched once, compile into one shader each, stay on the ground, and are handed back.
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { TentLooks } from '../src/features/siege-medic-tents/looks.ts'
import { TENT } from '../src/features/siege-medic-tents/rules.ts'
import { createQuietRings, LIES, ringsIn } from '../src/features/quiet-ground-rings/register.ts'
import { HERO_RING } from '../src/features/quiet-ground-rings/signs.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { makeFigure } from '../src/game/samurai.ts'

type Ring = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
const update = TentLooks.prototype.update
let off: (() => void) | undefined
afterEach(() => {
  off?.()
  off = undefined
  expect(TentLooks.prototype.update).toBe(update)
})

function game() {
  const scene = new THREE.Scene()
  const at = { y: 0 }
  const ctx = { scene, phase: 'play', mode: 'siege', player: () => at } as unknown as FeatureContext
  const plugin = createQuietRings(async () => ({ TentLooks }))
  off = plugin.mount!(ctx) as () => void
  return { scene, at, ctx, plugin, step: (dt = 0.3) => plugin.update!(ctx, dt) }
}
function compiled(m: THREE.Material): THREE.WebGLProgramParametersWithUniforms {
  const sh = { ...THREE.ShaderLib.basic, uniforms: {} } as THREE.WebGLProgramParametersWithUniforms
  m.onBeforeCompile(sh, null as never)
  return sh
}
const tents = () => {
  const list = [{ x: -11, z: -122, yaw: 0, side: 'attacker', busy: false }, { x: 11, z: -23.5, yaw: 1, side: 'defender', busy: false }]
  return { open: true, tents: list, patients: { n: 0, x: [], y: [], z: [] } } as unknown as ConstructorParameters<typeof TentLooks>[0]
}

describe('the ring under a fighter', () => {
  it('is found on every figure that has one, and on nobody else', () => {
    const { scene, step } = game()
    const [me, soldier, foe] = [makeFigure('earth', true), makeFigure('earth', false), makeFigure('water', true)]
    scene.add(new THREE.Group(), soldier.root, me.root, foe.root)
    expect(ringsIn(scene, [])).toEqual([me.ring, foe.ring])
    const was = me.ring!.geometry
    step()
    const g = me.ring!.geometry as THREE.BufferGeometry
    expect(g).not.toBe(was)
    expect(foe.ring!.geometry).toBe(g)
    // as large as it was
    g.computeBoundingSphere()
    expect(g.boundingSphere!.radius).toBeCloseTo(HERO_RING.outer, 2)
    expect(HERO_RING.at).toBeGreaterThan(0.74)
    expect(HERO_RING.at).toBeLessThan(0.92)
    // (other features know the player by it)
    expect(me.ring!.name).toBe('ring')
    expect(me.root.children[1]).toBe(me.ring)
    off!()
    off = undefined
    expect(me.ring!.geometry).toBe(was)
  })

  it('is patched once, and a new match gets it too', () => {
    const { scene, step } = game()
    const me = makeFigure('fire', true)
    scene.add(me.root)
    step()
    const m = me.ring!.material as THREE.Material
    const v = m.version
    for (let i = 0; i < 20; i++) step()
    expect(m.version).toBe(v)
    scene.remove(me.root)
    const next = makeFigure('air', true)
    scene.add(next.root)
    step()
    expect((next.ring!.material as THREE.Material).customProgramCacheKey()).toBe(m.customProgramCacheKey())
  })

  it('stays on the ground while the hero is in the air', () => {
    const { scene, at, step } = game()
    const me = makeFigure('air', true)
    scene.add(me.root)
    step()
    expect(me.ring!.position.y).toBeCloseTo(LIES)
    at.y = me.root.position.y = 1.8
    step(0.016)
    scene.updateMatrixWorld(true)
    expect(me.ring!.getWorldPosition(new THREE.Vector3()).y).toBeCloseTo(LIES)
  })
})

describe('the circle of a healing tent', () => {
  it('is patched before its first step, round its own tent, as wide as the tent reaches', async () => {
    game()
    await vi.waitFor(() => expect(TentLooks.prototype.update).not.toBe(update))
    const looks = new TentLooks(tents(), { attacker: 'gale', defender: 'flame' }, () => 0, false)
    looks.update(0.1)
    const rings = looks.group.children.filter((o) => o.name === 'medic-ring') as Ring[]
    expect(rings).toHaveLength(2)
    const [a, b] = rings.map((r) => compiled(r.material).uniforms)
    expect(a.uAt.value.x).toBeCloseTo(-11)
    expect(a.uAt.value.y).toBeCloseTo(-122)
    expect(b.uAt.value.y).toBeCloseTo(-23.5)
    expect(a.uReach.value).toBeCloseTo(TENT.radius, 2)
    expect(rings[0].material.customProgramCacheKey()).toBe(rings[1].material.customProgramCacheKey())
    // still the tent's own to brighten
    const o = rings[0].material.opacity
    looks.update(0.1)
    expect(rings[0].material.opacity).toBeGreaterThan(o)
    looks.dispose()
  })
})

describe('both', () => {
  it('keep what is under them: they lighten it, and nothing is painted where there is no mark', async () => {
    const { scene, step } = game()
    const me = makeFigure('earth', true)
    scene.add(me.root)
    step()
    await vi.waitFor(() => expect(TentLooks.prototype.update).not.toBe(update))
    const looks = new TentLooks(tents(), { attacker: 'gale', defender: 'flame' }, () => 0, false)
    looks.update(0.1)
    for (const m of [me.ring!.material as THREE.MeshBasicMaterial, (looks.group.children.find((o) => o.name === 'medic-ring') as Ring).material]) {
      expect([m.blendSrc, m.blendDst]).toEqual([THREE.OneFactor, THREE.SrcAlphaFactor])
      expect(m.fog).toBe(false)
      const sh = compiled(m)
      // (the places the patch goes into are three.js's: with a new version it says so here)
      expect(sh.fragmentShader).not.toContain('#include <opaque_fragment>')
      expect(sh.fragmentShader).toMatch(/gl_FragColor = vec4\(outgoingLight \* .*, 1\.0 \+ /)
      expect(sh.vertexShader).toContain('vSign = position.x')
    }
    looks.dispose()
  })
})

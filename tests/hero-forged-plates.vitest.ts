// Forged armour plates (src/features/hero-forged-plates): the picture they are made from, what the shader does to a
// reflection, that the surface is on the gear before its program is made, that it all goes away again, and what a tick costs.
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { LOOKS, SHINE, SIZE, forgedPicture, shine } from '../src/features/hero-forged-plates/rules.ts'
import plugin, { strength } from '../src/features/hero-forged-plates/register.ts'
import { SLOTS } from '../src/features/astra-sculpted-fighter-gear/rules.ts'
import { Armoury, type Stage } from '../src/features/astra-sculpted-fighter-gear/wear.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { settledBytes } from './settled-bytes.ts'

// The words are put together from pieces so this file never spells them out.
const BANNED = new RegExp(['ava', 'tar'].join('') + '|' + ['be', 'nd'].join(''), 'i')

const picture = forgedPicture()
const at = (x: number, y: number, c: number): number => picture[(((x + SIZE) % SIZE) + ((y + SIZE) % SIZE) * SIZE) * 4 + c]
/** The mean step from one column (or row) to the next. */
const step = (a: number, c: number, down: boolean): number => {
  let sum = 0
  for (let k = 0; k < SIZE; k++) sum += down ? Math.abs(at(k, a, c) - at(k, a + 1, c)) : Math.abs(at(a, k, c) - at(a + 1, k, c))
  return sum / SIZE
}

describe('the picture', () => {
  it('is the same every time', () => {
    expect(Buffer.from(forgedPicture()).equals(Buffer.from(picture))).toBe(true)
  })

  it('wraps round without a seam', () => {
    for (const c of [0, 1, 2]) {
      for (const down of [false, true]) {
        const inside = Array.from({ length: SIZE - 1 }, (_, a) => step(a, c, down))
        expect(step(SIZE - 1, c, down)).toBeLessThanOrEqual(Math.max(...inside) * 1.1)
      }
    }
  })

  it('is level as a whole, has relief, and its tarnish goes from clean to dark', () => {
    for (const c of [0, 1]) {
      let sum = 0
      let rough = 0
      for (let i = c; i < picture.length; i += 4) {
        sum += picture[i] - 128
        rough += Math.abs(picture[i] - 128)
      }
      expect(Math.abs(sum / SIZE / SIZE)).toBeLessThan(1)
      expect(rough / SIZE / SIZE).toBeGreaterThan(6)
    }
    let [least, most] = [255, 0]
    for (let i = 2; i < picture.length; i += 4) {
      least = Math.min(least, picture[i])
      most = Math.max(most, picture[i])
    }
    expect(least).toBeLessThan(60)
    expect(most).toBeGreaterThan(180)
  })
})

describe('the looks', () => {
  it('has one for each surface of the gear, none of them a mirror', () => {
    expect(LOOKS.length).toBe(SLOTS)
    for (const l of LOOKS) {
      expect(l.rough[0]).toBeGreaterThanOrEqual(0.36)
      expect(l.rough[0] + l.rough[1]).toBeLessThanOrEqual(1)
    }
  })

  it('leaves a soft reflection alone and holds a hard one back, without a step between', () => {
    expect(shine(SHINE.from * 0.9)).toBe(SHINE.from * 0.9)
    expect(shine(SHINE.from + 1e-6)).toBeCloseTo(SHINE.from, 5)
    let last = 0
    for (let v = 0.01; v < 60; v *= 1.2) {
      const now = shine(v)
      expect(now).toBeGreaterThanOrEqual(last)
      expect(now).toBeLessThanOrEqual(Math.min(v, SHINE.most) + 1e-12)
      last = now
    }
  })
})

// ---- the plugin ---------------------------------------------------------------------------------------------------

type Shader = Parameters<THREE.Material['onBeforeCompile']>[0]
const shaderOf = (mat: THREE.Material): Shader => {
  const { vertexShader, fragmentShader, uniforms } = THREE.ShaderLib.standard
  const s = { vertexShader, fragmentShader, uniforms: { ...uniforms } } as unknown as Shader
  mat.onBeforeCompile(s, null as never)
  return s
}

/** Puts gear on a body of one bone, as `Armoury` does with a real one, and says what the compiler was given. */
function dress(renderer: boolean): { mesh: THREE.SkinnedMesh; key: string | null } {
  const armoury = new Armoury()
  const scene = new THREE.Scene()
  const root = new THREE.Group()
  const bone = new THREE.Bone()
  const body = new THREE.SkinnedMesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial())
  root.add(bone, body)
  scene.add(root)
  body.bind(new THREE.Skeleton([bone]))
  const lod = { level: 0, parts: () => [] }
  const shape = new THREE.BufferGeometry()
  let key: string | null = null
  const gl = { compileAsync: (o: THREE.SkinnedMesh) => { key = (o.material as THREE.Material).customProgramCacheKey(); return Promise.resolve(o) } }
  const stage = { renderer: renderer ? gl : null, camera: new THREE.PerspectiveCamera(), scene } as unknown as Stage
  ;(armoury as unknown as { wear(...a: unknown[]): void }).wear(lod, root, body, { full: shape, lite: shape, triangles: {}, pieces: [], costs: {} }, '', 'earth', stage)
  return { mesh: root.getObjectByName('sculpted-gear') as THREE.SkinnedMesh, key }
}

const mount = (): (() => void) => plugin.mount!({} as FeatureContext) as () => void
let off: (() => void) | null = null
afterEach(() => { off?.(); off = null })

describe('the plugin', () => {
  it('puts the surface on before the program is made in a match', () => {
    off = mount()
    expect(dress(true).key).toContain('|forged-plates')
  })

  it('puts it on once in the walkable base, which has a renderer of its own', () => {
    off = mount()
    const key = (dress(false).mesh.material as THREE.Material).customProgramCacheKey()
    expect(key.split('|forged-plates').length).toBe(2)
  })

  it('finds every place it goes to in the shader of three.js', () => {
    off = mount()
    const s = shaderOf(dress(false).mesh.material as THREE.Material)
    expect(s.vertexShader).toContain('vForgeAt = position;')
    const [relief, light, held, rest] = ['normal = fgN', '#include <lights_physical_fragment>', 'reflectedLight.directSpecular *= fgK', '#include <aomap_fragment>'].map(x => s.fragmentShader.indexOf(x))
    expect(relief).toBeGreaterThan(0)
    expect(light).toBeGreaterThan(relief)
    expect(held).toBeGreaterThan(light)
    expect(rest).toBeGreaterThan(held)
    expect(s.uniforms.uForge.value).toBe(1)
    expect((s.uniforms.tForge.value as THREE.Texture).image.width).toBe(SIZE)
  })

  it('goes away again, and gear already worn is plain without a new program', () => {
    const own = (Armoury.prototype as unknown as { wear: unknown }).wear
    const undo = mount()
    const { mesh } = dress(false)
    const { version } = mesh.material as THREE.Material
    const s = shaderOf(mesh.material as THREE.Material)
    undo()
    expect((Armoury.prototype as unknown as { wear: unknown }).wear).toBe(own)
    expect(strength.value).toBe(0)
    expect(s.uniforms.uForge.value).toBe(0)
    expect((mesh.material as THREE.Material).version).toBe(version)
    expect((dress(false).mesh.material as THREE.Material).customProgramCacheKey()).not.toContain('forged-plates')
  })

  it('costs nothing in a tick: it has no update, and the gear makes no more garbage than before', async () => {
    off = mount()
    expect(plugin.update).toBeUndefined()
    const armoury = new Armoury()
    const stage: Stage = { renderer: null, camera: null, scene: null }
    const bytes = await settledBytes(n => { for (let i = 0; i < n; i++) armoury.tick(1 / 60, stage) }, 2000, b => b < 200)
    expect(bytes).toBeLessThan(2000)
  })

  it('names nothing with a banned word', () => {
    for (const f of ['register.ts', 'rules.ts', 'surface.ts', 'README.md', 'lab/check.cjs']) {
      expect(readFileSync(`src/features/hero-forged-plates/${f}`, 'utf8')).not.toMatch(BANNED)
    }
  })
})

import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DebrisMesh } from '../src/features/combat-hit-sparks-debris/mesh.ts'
import { DebrisPool } from '../src/features/combat-hit-sparks-debris/pool.ts'
import plugin, { breakUp } from '../src/features/blow-rubble/register.ts'
import { FRAGMENT, VERTEX, changed, die } from '../src/features/blow-rubble/shape.ts'
import type { FeatureContext } from '../src/features/types.ts'

const make = () => {
  const pool = new DebrisPool(32, () => 0, 3)
  return { pool, look: new DebrisMesh(pool, new THREE.Scene()) }
}

describe('blow-rubble', () => {
  it('finds every place it changes in the shader of the pieces, once', () => {
    const { vertexShader, fragmentShader } = make().look.mesh.material
    expect(changed(vertexShader, VERTEX)).toContain('ebBroken(normalize(p), aLook.y)')
    expect(changed(fragmentShader, FRAGMENT)).toContain('ebStone(c, vLook.y)')
  })

  it('changes nothing if the shader is not the one it knows', () => {
    const { mesh } = make().look
    const { geometry } = mesh
    const text = (mesh.material.vertexShader = mesh.material.vertexShader.replace('vec3 p = position;', 'vec3 p = position * 1.0;'))
    expect(breakUp(mesh)).toBe(false)
    expect(mesh.geometry).toBe(geometry)
    expect(mesh.material.vertexShader).toBe(text)
    expect(changed('a a', [['a', 'b']])).toBeNull()
  })

  it('has the die it was in 80 sides, on the same 20 flat faces and wound the same way', () => {
    const old = new THREE.IcosahedronGeometry(1, 0).getAttribute('position')
    const g = die()
    const [one, two] = [g.getAttribute('position'), g.getAttribute('aMate')]
    expect(one.count).toBe(240)
    const at = (i: number) => new THREE.Vector3().fromBufferAttribute(one, i).add(new THREE.Vector3().fromBufferAttribute(two, i)).multiplyScalar(0.5)
    const side = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => b.clone().sub(a).cross(c.clone().sub(a))
    for (let f = 0; f < 20; f++) {
      const [a, b, c] = [0, 1, 2].map((i) => new THREE.Vector3().fromBufferAttribute(old, f * 3 + i))
      const whole = side(a, b, c)
      const sum = new THREE.Vector3()
      for (let t = 0; t < 4; t++) sum.add(side(at(f * 12 + t * 3), at(f * 12 + t * 3 + 1), at(f * 12 + t * 3 + 2)))
      expect(sum.distanceTo(whole)).toBeLessThan(1e-5)
      for (let i = 0; i < 12; i++) expect(Math.abs(at(f * 12 + i).sub(a).dot(whole))).toBeLessThan(1e-5)
    }
  })

  describe('mounted', () => {
    const { draw } = DebrisMesh.prototype
    let away: void | (() => void)
    beforeEach(() => { away = plugin.mount?.({} as FeatureContext) })
    afterEach(() => { if (away) away() })

    it('breaks each lot of pieces up once, before anything flies, and moves them as before', () => {
      const { pool, look } = make()
      const old = look.mesh.geometry
      const tint = old.getAttribute('aTint')
      look.draw()
      const { geometry, material } = look.mesh
      expect(geometry).not.toBe(old)
      expect(geometry.getAttribute('aTint')).toBe(tint)
      expect(look.mesh.count).toBe(0)
      const { version } = material
      pool.burst('stone', 0, 1.2, 0, 1, 0, 1)
      for (let i = 0; i < 20; i++) {
        pool.update(1 / 60)
        look.draw()
      }
      expect(look.mesh.geometry).toBe(geometry)
      expect(material.version).toBe(version)
      expect(look.mesh.count).toBe(pool.live)

      if (away) away()
      const plain = make()
      plain.pool.burst('stone', 0, 1.2, 0, 1, 0, 1)
      for (let i = 0; i < 20; i++) plain.pool.update(1 / 60)
      plain.look.draw()
      expect(plain.look.mesh.instanceMatrix.array).toEqual(look.mesh.instanceMatrix.array)
    })

    it('leaves nothing behind', () => {
      expect(DebrisMesh.prototype.draw).not.toBe(draw)
      if (away) away()
      expect(DebrisMesh.prototype.draw).toBe(draw)
      const { look } = make()
      const old = look.mesh.geometry
      look.draw()
      expect(look.mesh.geometry).toBe(old)
    })
  })
})

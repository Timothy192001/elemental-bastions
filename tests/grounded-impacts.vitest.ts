// Impacts that break the ground, without a picture: they take the place of ref-vibrant-arena-atmosphere's, find everything they read
// there, follow the light, and give all of it back.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import * as THREE from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { BANNED } from '../docs/elemental-bases/ip-audit/safe.mjs'
import plugin, { breakGround, settle } from '../src/features/grounded-impacts/register.ts'
import { BROKEN, GROUND, glowShare } from '../src/features/grounded-impacts/rules.ts'
import { PIECE_FRAGMENT, PIECE_VERTEX, RING_FRAGMENT, RING_VERTEX } from '../src/features/grounded-impacts/shaders.ts'
import { ImpactField, type Floor } from '../src/features/ref-vibrant-arena-atmosphere/impacts.ts'
import { DRESS, IMPACT, ORDER } from '../src/features/ref-vibrant-arena-atmosphere/rules.ts'

const FOLDER = 'src/features/grounded-impacts'
const FLAT: Floor = { heightAt: () => 0, clearAt: () => Infinity }
const parts = (f: ImpactField) => [f.ring, f.debris].map((m) => ({ v: m.material.vertexShader, f: m.material.fragmentShader, u: m.material.uniforms, a: { ...m.geometry.attributes } }))
/** 0 = grey, 1 = one pure colour */
const gaudy = (c: readonly number[]): number => (Math.max(...c) - Math.min(...c)) / Math.max(...c)

let off: (() => void) | null = null
afterEach(() => {
  off?.()
  off = null
})

describe('the plugin', () => {
  it('says who it is, and does nothing in a frame', () => {
    expect(plugin.id).toBe('grounded-impacts')
    expect(plugin.label).toBeTruthy()
    expect(plugin.update).toBeUndefined()
  })

  it('uses only its own words, and adds nothing to the page and no light', () => {
    const files = readdirSync(FOLDER, { recursive: true, encoding: 'utf8' }).filter((f) => statSync(`${FOLDER}/${f}`).isFile() && !f.endsWith('.jpg'))
    expect(files.length).toBeGreaterThan(4)
    for (const f of files) {
      const text = readFileSync(`${FOLDER}/${f}`, 'utf8')
      expect(`${f} ${BANNED.exec(`${f}\n${text}`)?.[0] ?? ''}`).toBe(`${f} `)
      if (f.startsWith('lab')) continue
      expect(text).not.toMatch(/createElement|new THREE\.\w*Light\(|Math\.random/)
    }
  })
})

describe('the light', () => {
  it('burns in full at noon, less at dusk, and is never lost', () => {
    expect(glowShare(GROUND.noon * 2)).toBe(1)
    expect(glowShare(0)).toBe(GROUND.least)
    let last = 0
    for (let w = 0; w < 2; w += 0.05) {
      expect(glowShare(w)).toBeGreaterThanOrEqual(last)
      last = glowShare(w)
    }
    expect(glowShare(GROUND.noon * 0.3)).toBeLessThan(0.6)
  })

  it('keeps each faction\'s own colour, less gaudy than the disc was, over dust and soil that are nearly grey', () => {
    for (const f of ORDER) {
      const { light, dust, soil } = BROKEN[f]
      expect(light.indexOf(Math.max(...light))).toBe(DRESS[f].rim.indexOf(Math.max(...DRESS[f].rim)))
      expect(gaudy(light)).toBeLessThanOrEqual(gaudy(DRESS[f].rim))
      expect(gaudy(dust)).toBeLessThan(0.45)
      // (never brighter than the ground's own light allows)
      expect(Math.max(...dust, ...soil)).toBeLessThan(0.85)
      expect(Math.max(...soil)).toBeLessThan(Math.max(...dust))
    }
  })
})

describe('a field of impacts', () => {
  it('has every attribute and uniform the shaders read', () => {
    const f = new ImpactField(new THREE.Group())
    breakGround(f)
    for (const [mesh, texts] of [[f.ring, [RING_VERTEX, RING_FRAGMENT]], [f.debris, [PIECE_VERTEX, PIECE_FRAGMENT]]] as const) {
      const text = texts.join('\n')
      for (const [, name] of text.matchAll(/attribute \w+ (\w+);/g)) expect(mesh.geometry.attributes[name], name).toBeTruthy()
      let n = 0
      for (const [, names] of text.matchAll(/uniform \w+ ([\w, ]+);/g)) for (const name of names.split(', ')) { n++; expect(mesh.material.uniforms[name]?.value, name).not.toBeUndefined() }
      expect(n).toBeGreaterThan(4)
      // as many corners for each: a missing one is a hole
      expect(mesh.geometry.attributes.position.count % 3 === 0 || !!mesh.geometry.index).toBe(true)
    }
    expect(f.debris.geometry.attributes.normal.count).toBe(f.debris.geometry.attributes.position.count)
    f.dispose()
  })

  it('lies in the very light its pieces lie in, whatever that becomes', () => {
    const scene = new THREE.Scene()
    const sun = new THREE.DirectionalLight(0xffffff, 0.7)
    scene.add(sun, new THREE.HemisphereLight(0xffffff, 0x888888, 0.4))
    const f = new ImpactField(scene)
    off = settle()
    f.begin('medium')
    f.add('stone', 0, 0, 1.6, FLAT, 1, false)
    const { uniforms } = f.ring.material
    expect(uniforms.uSunLight).toBe(f.debris.material.uniforms.uSunLight)
    expect(uniforms.uSunLight.value.x).toBeCloseTo(0.7, 5)
    sun.intensity = 0.2
    f.step(1 / 60)
    expect(uniforms.uSunLight.value.x).toBeCloseTo(0.2, 5)
    f.dispose()
  })

  it('is dressed as a fight begins, before its first picture, once', () => {
    const f = new ImpactField(new THREE.Group())
    const was = parts(f)
    off = settle()
    expect(parts(f)).toEqual(was)
    f.begin('high')
    expect(f.ring.material.fragmentShader).toBe(RING_FRAGMENT)
    expect(f.debris.material.fragmentShader).toBe(PIECE_FRAGMENT)
    expect(f.ring.visible).toBe(true) // (its programs are made now)
    const { version } = f.ring.material
    f.begin('low')
    expect(f.ring.material.version).toBe(version) // a rematch makes no shader anew
    // the pool, its places and its times are as they were
    for (let i = 0; i < 40; i++) f.add(ORDER[i % 4], i * 9, 0, 1.6, FLAT, 1, false)
    expect(f.live).toBe(IMPACT.slots)
    for (let t = 0; t < IMPACT.ring + 0.1; t += 1 / 60) f.step(1 / 60)
    expect(f.ring.visible || f.debris.visible).toBe(false)
    f.dispose()
  })

  it('is given back whole, and a raid\'s is let go with its raid', () => {
    const { begin, dispose } = ImpactField.prototype
    const f = new ImpactField(new THREE.Group())
    const raid = new ImpactField(new THREE.Group())
    const [was, theirs] = [parts(f), parts(raid)]
    const undo = settle()
    f.begin('high')
    raid.begin('high')
    raid.dispose()
    const gone = parts(raid)
    undo()
    expect(ImpactField.prototype.begin).toBe(begin)
    expect(ImpactField.prototype.dispose).toBe(dispose)
    const now = parts(f)
    for (const i of [0, 1]) {
      expect(now[i].f).toBe(was[i].f)
      expect(now[i].v).toBe(was[i].v)
      expect(now[i].u).toBe(was[i].u)
      expect(now[i].a.position).toBe(was[i].a.position)
      expect(now[i].a.normal).toBe(was[i].a.normal)
    }
    expect(gone[0].f).not.toBe(theirs[0].f)
    expect(parts(raid)[0].f).toBe(gone[0].f)
    f.dispose()
  })
})

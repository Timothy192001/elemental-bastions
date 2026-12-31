// Rime on a frozen siege wall (src/features/siege-wall-frost): the breach looks' shader still has the lines it takes the place
// of, the gate's copy gets the same frost, everything but the frost is theirs, and a frame of it costs no memory.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { BreachVisuals } from '../src/bases/siege/breach-visuals/index.ts'
import type { BreachPart } from '../src/bases/siege/breach-visuals/look.ts'
import { GateMarks, breachesOf } from '../src/features/siege-gate-marks/marks.ts'
import { FROM, FROST, KEY, TO, WallLight, frostOver, withFrost } from '../src/features/siege-wall-frost/frost.ts'
import plugin, { SKIN } from '../src/features/siege-wall-frost/register.ts'

const part = (id: string, kind: 'wall' | 'gate', minX: number, maxX: number): BreachPart => ({ id, kind, box: { minX, maxX, minZ: -43, maxZ: -40 }, outX: 0, outZ: -1, maxHp: 100, hp: 100, state: 'intact' })
const PARTS = [part('gate', 'gate', -5, 5), part('front-left-1', 'wall', 5, 15.7)]
const skinOf = (b: BreachVisuals) => b.group.children.find((o) => o.name === SKIN) as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
const begun = (): BreachVisuals => {
  const b = new BreachVisuals(new THREE.Scene())
  b.begin(PARTS)
  return b
}

let theirs = ''
let off: void | (() => void)
beforeEach(() => {
  vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation(() => new THREE.Texture())
  theirs = skinOf(begun()).material.fragmentShader
  off = plugin.mount!({} as never)
})
afterEach(() => {
  off?.()
  vi.restoreAllMocks()
})

describe('the frost on a wall', () => {
  it('takes the place of theirs before the first picture, and of nothing else', () => {
    const { material } = skinOf(begun())
    expect(material.customProgramCacheKey()).toBe(KEY)
    const now = material.fragmentShader
    // the cracks, the soot and the flames before it, and the fading with distance after it, word for word
    const main = theirs.indexOf('void main()')
    expect(now).toContain(theirs.slice(main, theirs.indexOf(FROM)))
    expect(now.endsWith(theirs.slice(theirs.indexOf(TO)))).toBe(true)
    expect(now.startsWith(theirs.slice(0, main))).toBe(true)
    expect(theirs).toContain('glint')
    expect(now).not.toContain('glint')
    let open = 0
    for (const c of now) open += c === '{' ? 1 : c === '}' ? -1 : 0
    expect(open).toBe(0)
  })

  it('is asked for only what the shader has', () => {
    const { material } = skinOf(begun())
    for (const [, names] of material.fragmentShader.matchAll(/uniform \w+ ([^;]+);/g))
      for (const name of names.split(',')) expect(material.uniforms, name).toHaveProperty(name.trim())
  })

  it('is made once, however often a siege begins', () => {
    const b = begun()
    const { material } = skinOf(b)
    const once = material.fragmentShader
    const version = material.version
    b.begin(PARTS)
    expect(material.fragmentShader).toBe(once)
    expect(material.version).toBe(version)
  })

  it('is on the gate as well', () => {
    const b = begun()
    const marks = new GateMarks(breachesOf(b), new THREE.Mesh())
    const gate = marks.mesh.material as THREE.ShaderMaterial
    expect(gate.fragmentShader).toContain('wfFeather')
    expect(gate.uniforms.uFrostSun).toBe(skinOf(b).material.uniforms.uFrostSun)
  })

  it('leaves a changed shader alone, and later sieges once it has gone', () => {
    expect(() => withFrost('void main() { }')).toThrow()
    off?.()
    off = undefined
    expect(skinOf(begun()).material.fragmentShader).toBe(theirs)
  })

  it('hides less than all of the stone', () => {
    expect(FROST.hides).toBeLessThan(0.9)
    expect(FROST.white * FROST.sun).toBeLessThan(0.7)
  })
})

describe('its light', () => {
  const scene = new THREE.Scene()
  const sun = new THREE.DirectionalLight(0xff8040, 3)
  const sky = new THREE.HemisphereLight(0x8090ff, 0x402010, 1.5)
  scene.add(new THREE.Group().add(sky), sun)

  it('is the scene\'s own, and goes with it', () => {
    const light = new WallLight()
    light.read(scene)
    expect(light.uniforms.uFrostSun.value.r).toBeCloseTo((sun.color.r * 3) / Math.PI, 5)
    expect(light.uniforms.uFrostSky.value.b).toBeCloseTo((sky.color.b * 1.5) / Math.PI, 5)
    expect(light.uniforms.uFrostGround.value.r).toBeCloseTo((sky.groundColor.r * 1.5) / Math.PI, 5)
    sun.intensity = 0
    light.read(scene)
    expect(light.uniforms.uFrostSun.value.r).toBe(0)
    sun.intensity = 3
  })

  it('is read as the skin is drawn', () => {
    const skin = skinOf(begun())
    skin.onBeforeRender(null as never, scene, null as never, null as never, null as never, null as never)
    expect(skin.material.uniforms.uFrostSun.value.r).toBeGreaterThan(0.5)
    frostOver(skin) // (nothing: it has it)
    expect(skin.material.uniforms.uFrostSun.value.r).toBeGreaterThan(0.5)
  })

  it('costs no memory a frame', () => {
    const light = new WallLight()
    const run = (n: number): void => { for (let i = 0; i < n; i++) light.read(scene) }
    run(20000)
    let least = Infinity
    for (let k = 0; k < 5; k++) {
      const was = process.memoryUsage().heapUsed
      run(20000)
      least = Math.min(least, Math.abs(process.memoryUsage().heapUsed - was) / 20000)
    }
    expect(least).toBeLessThan(16)
  })
})

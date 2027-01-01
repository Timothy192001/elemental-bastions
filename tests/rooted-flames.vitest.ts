// Fire that stands on the ground (src/features/rooted-flames): a flame's height is reckoned from where its card really hangs, the
// lines fit the game's own shader, others who patch the same shader are not in the way, and all is given back.
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { Plumes } from '../src/game/plume-visuals.ts'
import { setPlumes } from '../src/game/plumes.ts'
import type { FeatureContext } from '../src/features/types.ts'
import plugin from '../src/features/rooted-flames/register.ts'
import { LINES, plant } from '../src/features/rooted-flames/shading.ts'

const cards = () => new Plumes(new THREE.Scene())
const matOf = (p: Plumes) => (p as unknown as { pool: { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> } }).pool.mesh.material
const texts = (m: THREE.ShaderMaterial) => [m.vertexShader, m.fragmentShader]
const mount = () => plugin.mount!({} as FeatureContext) as () => void
/** From where on its length a flame's card is laid out, and from where its height is reckoned. */
const held = (vertex: string): string[] => [...vertex.matchAll(/ax \* \(along - (\(kind < 0\.5 \? ([\d.]+) : 0\.5\)|0\.5)\) \* l/g)].map((x) => String(+(x[2] ?? 0.5)))

afterEach(() => {
  setPlumes(null)
  vi.restoreAllMocks()
})

describe('rooted flames', () => {
  it('reckons the height of a flame from where its card is held', () => {
    const m = matOf(cards())
    expect(held(m.vertexShader)).toEqual(['0.3', '0.5']) // (the fault: when this fails the game has put it right itself)
    plant(m)
    expect(held(m.vertexShader)).toEqual(['0.3', '0.3'])
  })

  it('changes three lines, keeps the name others know the cards by, and gives every letter back', () => {
    const m = matOf(cards())
    const was = texts(m)
    const back = plant(m)!
    expect(texts(m)).not.toEqual(was)
    for (const l of LINES) expect(m[l.in].split(l.now)).toHaveLength(2)
    expect(m.customProgramCacheKey()).toBe('eb-plume')
    back()
    expect(texts(m)).toEqual(was)
  })

  it('leaves a shader alone that it does not know, and one it has done already', () => {
    const m = matOf(cards())
    plant(m)
    const was = texts(m)
    expect(plant(m)).toBeNull()
    expect(texts(m)).toEqual(was)
    const other = new THREE.ShaderMaterial()
    expect(plant(other)).toBeNull()
  })

  it('takes out only its own lines when somebody has wrapped the shader since', () => {
    const m = matOf(cards())
    const plain = m.fragmentShader
    const back = plant(m)!
    m.fragmentShader = `// theirs\n${m.fragmentShader}`
    back()
    expect(m.fragmentShader).toBe(`// theirs\n${plain}`)
  })

  it('meets the field as it is mounted and the raid as it is made, and lets go of both', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { setTier } = Plumes.prototype
    const field = cards()
    const plain = texts(matOf(field))
    const off = mount()
    const raid = cards()
    raid.setTier('medium')
    raid.setTier('low')
    for (const p of [field, raid]) expect(held(matOf(p).vertexShader)).toEqual(['0.3', '0.3'])
    off()
    for (const p of [field, raid]) expect(texts(matOf(p))).toEqual(plain)
    expect(Plumes.prototype.setTier).toBe(setTier)
    expect(warn).not.toHaveBeenCalled()
  })

  it('says so when the fire has become another', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const field = cards()
    matOf(field).vertexShader = 'void main() {}'
    const off = mount()
    expect(warn).toHaveBeenCalledOnce()
    expect(matOf(field).vertexShader).toBe('void main() {}')
    off()
  })
})

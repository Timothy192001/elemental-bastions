import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { bodyAt } from '../src/features/true-decoys/decoy.ts'
import plugin from '../src/features/true-decoys/register.ts'
import { DECOY, KINDS, misfit, shades, share } from '../src/features/true-decoys/rules.ts'
import { makeSkin } from '../src/features/true-decoys/skin.ts'
import type { FeatureContext } from '../src/features/types.ts'
import type { ElementId } from '../src/game/elements.ts'
import { EVADE, SHED } from '../src/game/evade.ts'
import { EvadeVisuals } from '../src/game/evade-visuals.ts'

const ELEMENTS: ElementId[] = ['earth', 'fire', 'water', 'air']

/** A fighter of three pieces on two bones, at (x, z). */
function fighter(scene: THREE.Scene, x: number, z: number, yaw = 0) {
  const root = new THREE.Group()
  root.position.set(x, 0, z)
  root.rotation.y = yaw
  const hips = new THREE.Bone()
  const head = new THREE.Bone()
  hips.position.y = 1
  head.position.y = 0.6
  hips.add(head)
  root.add(hips)
  root.updateMatrixWorld(true)
  const skeleton = new THREE.Skeleton([hips, head])
  const parts = ['Skin', 'Coat', 'Boots'].map(name => {
    const m = new THREE.SkinnedMesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial())
    m.name = name
    m.bind(skeleton, new THREE.Matrix4())
    root.add(m)
    return m
  })
  scene.add(root)
  scene.updateMatrixWorld(true)
  return { root, hips, head, skeleton, parts }
}

describe('whose body it is', () => {
  it('prefers the nearer, and at arm\'s length the one who faces that way', () => {
    expect(misfit(0.1, 0, 0)).toBeLessThan(misfit(0.4, 0, 0))
    expect(misfit(0.6, 0, 0)).toBeLessThan(misfit(0.4, 0, Math.PI))
    expect(misfit(DECOY.near + 0.01, 0, 0)).toBe(Infinity)
  })

  it('takes every piece on that body\'s bones and nothing of anybody else', () => {
    const scene = new THREE.Scene()
    const a = fighter(scene, 0, 0)
    const b = fighter(scene, 0, 1.2, Math.PI)
    expect(bodyAt(scene, 0, 0.1, 0)).toEqual(a.parts)
    expect(bodyAt(scene, 0, 1.1, Math.PI)).toEqual(b.parts)
    expect(bodyAt(scene, 9, 9, 0)).toEqual([])
  })

  it('leaves out what is hidden, and shells of light round a body', () => {
    const scene = new THREE.Scene()
    const a = fighter(scene, 0, 0)
    a.parts[1].visible = false
    ;(a.parts[2].material as THREE.Material).blending = THREE.AdditiveBlending
    expect(bodyAt(scene, 0, 0, 0)).toEqual([a.parts[0]])
    a.root.visible = false
    expect(bodyAt(scene, 0, 0, 0)).toEqual([])
  })
})

describe('its time', () => {
  it('runs from 0 to 1 and stays there', () => {
    expect([-1, 0, 0.5, 1, 3].map(t => share(t, 1))).toEqual([0, 0, 0.5, 1, 1])
    expect(share(0, 0)).toBe(1)
  })

  it('only a body that is still whole and solid throws a shadow', () => {
    expect(KINDS.filter(k => shades(k, 0))).toEqual(['earth', 'fire'])
    expect(KINDS.filter(k => shades(k, 0.5))).toEqual([])
  })
})

describe('the shader', () => {
  it('finds every place of three.js\'s it is put into, and is one program for all five', () => {
    const { vertexShader, fragmentShader } = THREE.ShaderLib.standard
    const keys = new Set<string>()
    KINDS.forEach((kind, i) => {
      const { mat } = makeSkin(kind, 0xffffff)
      const shader = { vertexShader, fragmentShader, uniforms: {} as Record<string, { value: unknown }> }
      mat.onBeforeCompile(shader as never, null as never)
      expect(shader.uniforms.uKind.value).toBe(i)
      expect(shader.vertexShader).toContain('transformed = uFoot + mid')
      for (const line of ['tdGlow = 0.0', 'vec3 bump', 'float rim']) expect(shader.fragmentShader).toContain(line)
      keys.add([mat.customProgramCacheKey(), mat.transparent, mat.side, mat.blending, mat.flatShading].join())
      // (else three.js draws it twice, asking for its shader anew each time; and the shadow would need one of its own)
      expect(mat.forceSinglePass).toBe(true)
      expect(mat.shadowSide).toBe(THREE.BackSide)
    })
    expect(keys.size).toBe(1)
  })
})

describe('in the game', () => {
  const { husk, afterImage, update, clear } = EvadeVisuals.prototype
  let scene: THREE.Scene
  let game: EvadeVisuals
  let off: () => void
  const decoy = (kind: string) => scene.getObjectByName(`true-decoy-${kind}`)!
  const worn = (kind: string) => decoy(kind).children.filter(o => o.visible) as THREE.SkinnedMesh[]
  const plain = () => {
    const out: THREE.Object3D[] = []
    scene.traverseVisible(o => { if ((o as THREE.Mesh).geometry instanceof THREE.CapsuleGeometry) out.push(o) })
    return out
  }

  beforeEach(() => {
    scene = new THREE.Scene()
    game = new EvadeVisuals(scene)
    off = plugin.mount!({ scene } as unknown as FeatureContext) as () => void
  })
  afterEach(() => off())

  it.each(ELEMENTS)('%s: they leave their own body, not a capsule, for as long as before', el => {
    const f = fighter(scene, 2, 3)
    game.husk(2, 0, 3, 0, el)
    expect(plain()).toEqual([])
    expect(decoy(el).visible).toBe(true)
    expect(worn(el).map(m => m.geometry)).toEqual(f.parts.map(m => m.geometry))
    expect(game.info().husks).toEqual([el])
    game.update(SHED.husk * 0.9)
    expect(decoy(el).visible).toBe(true)
    game.update(SHED.husk * 0.2)
    expect(decoy(el).visible).toBe(false)
    expect(game.info().husks).toEqual([])
    // nothing of the fighter is held on to
    for (const m of decoy(el).children as THREE.SkinnedMesh[]) expect(f.parts.map(p => p.geometry)).not.toContain(m.geometry)
  })

  it('stays in the pose and the place they were in, whatever they do next', () => {
    const f = fighter(scene, 2, 3)
    f.head.rotation.x = 0.7
    scene.updateMatrixWorld(true)
    const was = f.head.matrixWorld.clone().multiply(f.skeleton.boneInverses[1]).toArray()
    game.husk(2, 0, 3, 0, 'earth')
    f.head.rotation.x = -1
    f.root.position.x = 8
    scene.updateMatrixWorld(true)
    const { skeleton } = worn('earth')[0]
    skeleton.update()
    Array.from(skeleton.boneMatrices.slice(16, 32)).forEach((v, i) => expect(v).toBeCloseTo(was[i], 5))
    // (the meshes stand at the origin: the bones alone say where the body is)
    expect(worn('earth')[0].matrixWorld.equals(new THREE.Matrix4())).toBe(true)
  })

  it('a perfect dodge leaves one in the element\'s colour, beside a husk', () => {
    fighter(scene, 0, 0)
    game.husk(0, 0, 0, 0, 'water')
    game.afterImage(0, 0, 0, 0, 'fire')
    expect(decoy('ghost').visible && decoy('water').visible).toBe(true)
    expect(plain()).toEqual([])
    game.update(EVADE.ghostTime + 0.01)
    expect(decoy('ghost').visible).toBe(false)
    expect(decoy('water').visible).toBe(true)
    game.clear()
    expect(decoy('water').visible).toBe(false)
  })

  it('leaves nothing where nobody is drawn, and no capsule either', () => {
    game.husk(0, 0, 0, 0, 'air')
    expect(decoy('air').visible).toBe(false)
    expect(plain()).toEqual([])
    expect(() => game.update(0.1)).not.toThrow()
  })

  it('throws a shadow only while it is whole', () => {
    fighter(scene, 0, 0)
    game.husk(0, 0, 0, 0, 'earth')
    expect(worn('earth').every(m => m.castShadow)).toBe(true)
    game.update(0.5)
    expect(worn('earth').some(m => m.castShadow)).toBe(false)
  })

  it('gives everything back', () => {
    fighter(scene, 0, 0)
    game.husk(0, 0, 0, 0, 'earth')
    off()
    expect(EvadeVisuals.prototype).toMatchObject({ husk, afterImage, update, clear })
    expect(decoy('earth')).toBeUndefined()
    expect(plain().length).toBeGreaterThan(0)
  })
})

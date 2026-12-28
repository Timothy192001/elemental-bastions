// Clean soldier surfaces (src/features/soldier-surface-repair): the rule on made shapes, then on the real fighters' own
// levels and on the crowd's soldiers as `crowd.ts` cuts them, and the plugin's hooks on and off again.
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { afterEach, describe, expect, it } from 'vitest'
import plugin from '../src/features/soldier-surface-repair/register.ts'
import { rewind } from '../src/features/soldier-surface-repair/winding.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { ARMY } from '../src/game/army.ts'
import { CaptainLod, levelBody, lodsReady } from '../src/game/captain.ts'
import { simplifyTo } from '../src/game/lod.ts'

type Geo = THREE.BufferGeometry
const list = (g: Geo): number[] => Array.from(g.index!.array)
/** How many triangles lie the wrong way round; the shape is left alone. */
const wrong = (g: Geo): number => rewind(list(g), g.attributes.position, g.attributes.normal)
/** Each triangle's corners, whatever their order. */
const corners = (index: number[]): string[] => {
  const out: string[] = []
  for (let i = 0; i < index.length; i += 3) out.push([index[i], index[i + 1], index[i + 2]].sort((a, b) => a - b).join())
  return out
}

let off: (() => void) | undefined
function mount(): THREE.Group {
  const scene = new THREE.Scene()
  const crowd = new THREE.Group()
  crowd.name = 'crowd'
  scene.add(crowd)
  off = plugin.mount!({ scene } as unknown as FeatureContext) as () => void
  return crowd
}
afterEach(() => {
  off?.()
  off = undefined
})

/** One of the exported fighters with its levels made, as the game does it, without the pictures. */
async function body(name: string): Promise<THREE.Group> {
  const loader = new GLTFLoader().register((parser) => {
    parser.json.materials = parser.json.materials.map((m: { name: string }) => ({ name: m.name }))
    return { name: 'no-pictures' }
  })
  const { scene } = await loader.parseAsync(Uint8Array.from(readFileSync(`public/models/forge/fighters/${name}.glb`)).buffer, '')
  levelBody(scene)
  await lodsReady(scene)
  return scene
}
interface Shown { meshes: { mesh: THREE.SkinnedMesh; geos: (Geo | null)[] }[] }
/** The lighter shapes of a fighter: those that are not simply the exported one again. */
const lighter = (lod: CaptainLod): Geo[] =>
  (lod as unknown as Shown).meshes.flatMap(({ geos }) => geos.slice(1).filter((g): g is Geo => !!g && g !== geos[0]))

describe('the rule', () => {
  it('turns over only what faces away from its corners, and only once', () => {
    const g = new THREE.SphereGeometry(1, 12, 8)
    const index = list(g)
    const { position, normal } = g.attributes
    expect(rewind(index, position, normal)).toBe(0)
    const good = [...index]
    for (const t of [3, 40, 90]) [index[t * 3 + 1], index[t * 3 + 2]] = [index[t * 3 + 2], index[t * 3 + 1]]
    expect(rewind(index, position, normal)).toBe(3)
    expect(index).toEqual(good)
    expect(rewind(index, position, normal)).toBe(0)
  })

  it('leaves a lining alone, and what has no right side', () => {
    const lining = new THREE.SphereGeometry(1, 12, 8)
    // inside out, corners and all: the inner side of a coat
    for (let i = 0; i < lining.attributes.normal.array.length; i++) lining.attributes.normal.array[i] *= -1
    const index = list(lining)
    for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]]
    expect(rewind(index, lining.attributes.position, lining.attributes.normal)).toBe(0)
    const flat = new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 2, 0, 0]), 3)
    const up = new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), 3)
    expect(rewind([0, 1, 2], flat, up)).toBe(0)
  })
})

describe('the real fighters', () => {
  it.each(['fire', 'water', 'earth', 'air', 'stone_samurai'])('%s: every lighter level is put right, the exported shape is not touched', async (name) => {
    const plain = new CaptainLod(await body(name))
    const before = lighter(plain)
    const share = before.reduce((n, g) => n + wrong(g), 0) / before.reduce((n, g) => n + g.index!.count / 3, 0)
    // the fault this feature is for (if this fails, `lod.ts` has been put right and the feature can go)
    expect(share).toBeGreaterThan(0.02)

    mount()
    const root = await body(name)
    const whole: [Geo, number[]][] = []
    root.traverse((o) => {
      if (o instanceof THREE.SkinnedMesh) whole.push([o.geometry, list(o.geometry)])
    })
    const after = lighter(new CaptainLod(root))
    expect(after.length).toBe(before.length)
    after.forEach((g, i) => {
      expect(wrong(g)).toBe(0)
      // the same triangles
      expect(corners(list(g))).toEqual(corners(list(before[i])))
    })
    for (const [g, index] of whole) expect(list(g)).toEqual(index)
    // the next of his kind shares the shapes: nothing is turned back
    expect(lighter(new CaptainLod(root)).every((g) => wrong(g) === 0)).toBe(true)
  }, 60_000)
})

describe('the crowd', () => {
  /** A robe as `crowd.ts` cuts it (texture squares and cube size are its own). */
  async function robe(): Promise<THREE.InstancedMesh> {
    const root = await body('earth')
    const { mesh } = (new CaptainLod(root) as unknown as Shown).meshes.find((m) => (m.mesh.material as THREE.Material).name === 'coat')!
    const g = mesh.geometry
    const flat = (name: string, size: number): Float32Array => {
      const a = g.getAttribute(name)
      return Float32Array.from({ length: a.count * size }, (_, i) => a.getComponent(Math.floor(i / size), i % size))
    }
    const { index } = simplifyTo({ positions: flat('position', 3), index: g.index!.array, normals: flat('normal', 3), uvs: flat('uv', 2), uvGrid: 3 }, 830, ARMY.crowdCell)
    const cut = new THREE.BufferGeometry()
    cut.setAttribute('position', new THREE.BufferAttribute(flat('position', 3), 3))
    cut.setAttribute('normal', new THREE.BufferAttribute(flat('normal', 3), 3))
    cut.setAttribute('aVid', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count), 1))
    cut.setIndex(new THREE.BufferAttribute(index, 1))
    return new THREE.InstancedMesh(cut, new THREE.MeshStandardMaterial(), 1)
  }

  it('is put right as each part joins, and sent to the card again', async () => {
    const crowd = mount()
    const part = await robe()
    const triangles = part.geometry.index!.count / 3
    expect(wrong(part.geometry) / triangles).toBeGreaterThan(0.1)
    const sent = part.geometry.index!.version
    crowd.add(part)
    expect(wrong(part.geometry)).toBe(0)
    expect(part.geometry.index!.count / 3).toBe(triangles)
    expect(part.geometry.index!.version).toBe(sent + 1)
  }, 60_000)

  it('puts right who was there before, and leaves weapons and hats alone', () => {
    const made = (vid: boolean): THREE.InstancedMesh => {
      const g = new THREE.SphereGeometry(1, 12, 8)
      const index = list(g)
      ;[index[31], index[32]] = [index[32], index[31]]
      g.setIndex(index)
      if (vid) g.setAttribute('aVid', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count), 1))
      return new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial(), 1)
    }
    const scene = new THREE.Scene()
    const crowd = new THREE.Group()
    crowd.name = 'crowd'
    const [body, hat] = [made(true), made(false)]
    crowd.add(body, hat)
    scene.add(crowd)
    off = plugin.mount!({ scene } as unknown as FeatureContext) as () => void
    expect([wrong(body.geometry), wrong(hat.geometry)]).toEqual([0, 1])
  })
})

it('takes its hooks away again, and does nothing in a frame', () => {
  const lod = CaptainLod.prototype as unknown as { makeCrowd: unknown }
  const own = lod.makeCrowd
  expect(typeof own).toBe('function')
  const crowd = mount()
  expect(lod.makeCrowd).not.toBe(own)
  off!()
  off = undefined
  expect(lod.makeCrowd).toBe(own)
  const g = new THREE.BufferGeometry()
  g.setAttribute('aVid', new THREE.BufferAttribute(new Float32Array(3), 1))
  crowd.add(new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial(), 1))
  expect(plugin.update).toBeUndefined()
})

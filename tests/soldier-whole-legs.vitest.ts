// Whole legs for soldiers further off (src/features/soldier-whole-legs): the rule on made shapes, then on the real fighters
// as `crowd.ts` bakes them into soldiers, seen from six sides, standing and running, and the plugin's hook on and off again.
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { afterEach, describe, expect, it } from 'vitest'
import { KNEE, wholeLegs } from '../src/features/soldier-whole-legs/legs.ts'
import plugin from '../src/features/soldier-whole-legs/register.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { setCaptainMaker, type Captain } from '../src/game/captain.ts'
import { Crowd } from '../src/game/crowd.ts'
import type { ElementId } from '../src/game/elements.ts'

let off: (() => void) | undefined
const mount = (scene: THREE.Scene): void => {
  off = plugin.mount!({ scene } as unknown as FeatureContext) as () => void
}
afterEach(() => {
  off?.()
  off = undefined
  setCaptainMaker(null)
})

describe('the rule', () => {
  it('takes the near shape below the knee and the far one above, whole triangles only', () => {
    const y = [0, 0.1, 0.2, 0.3, 0.6, 1, 1.4]
    const near = [0, 1, 2, 1, 2, 3, 4, 5, 6]
    const far = [0, 1, 3, 3, 5, 6]
    expect([...wholeLegs(near, far, (i) => y[i])]).toEqual([3, 5, 6, 0, 1, 2, 1, 2, 3])
    // nobody has legs up there
    expect([...wholeLegs(near, far, (i) => y[i] + 5)]).toEqual(far)
  })
})

// ---- the real soldiers ----
const file = (path: string) => {
  const loader = new GLTFLoader().register((parser) => {
    parser.json.materials = parser.json.materials?.map((m: { name: string }) => ({ name: m.name }))
    return { name: 'no-pictures' }
  })
  return loader.parseAsync(Uint8Array.from(readFileSync(path)).buffer, '')
}

type Part = THREE.InstancedMesh<THREE.BufferGeometry, THREE.Material>
const parts = (scene: THREE.Scene, level: 'near' | 'far'): Part[] =>
  scene.children.find((o) => o.name === 'crowd')!.children.filter((o): o is Part => o.name.includes(`-${level}-`))
const triangles = (of: Part[]): number => of.reduce((n, m) => n + m.geometry.index!.count / 3, 0)

async function bake(id: ElementId, scene: THREE.Scene): Promise<void> {
  const [{ scene: root }, { animations: clips }] = await Promise.all([file(`public/models/forge/fighters/${id}.glb`), file('public/models/rigged/captain_anims.glb')])
  const made = { root, clips, animator: { mixer: new THREE.AnimationMixer(root) } } as unknown as Captain
  setCaptainMaker({ make: async () => made, preload: async () => true })
  const crowd = new Crowd(scene)
  mount(scene)
  expect(await crowd.prepare(id)).toBe(true)
}

/** Which square centimetres of the lowest 1 m a soldier covers from one side, at a baked picture of the clips. */
const W = 240
const H = 100
function shadow(of: Part[], picture: number, turn: number): Uint8Array {
  const seen = new Uint8Array(W * H)
  const [c, s] = [Math.cos(turn) * 100, Math.sin(turn) * 100]
  for (const { geometry, material } of of) {
    const { uVatPos, uVatRows } = material.userData.vat
    const { data, width } = uVatPos.value.image
    const at = (i: number): [number, number] => {
      const o = (picture * uVatRows.value * width + geometry.attributes.aVid.getX(i)) * 4
      const [x, y, z] = [0, 1, 2].map((k) => THREE.DataUtils.fromHalfFloat(data[o + k]))
      return [x * c + z * s + W / 2, y * 100]
    }
    const ix = geometry.index!.array
    for (let i = 0; i < ix.length; i += 3) {
      const [[ax, ay], [bx, by], [cx, cy]] = [at(ix[i]), at(ix[i + 1]), at(ix[i + 2])]
      const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
      if (!area) continue
      for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy))); y <= Math.min(H - 1, Math.max(ay, by, cy)); y++) {
        for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx))); x <= Math.min(W - 1, Math.max(ax, bx, cx)); x++) {
          const u = ((bx - x) * (cy - y) - (by - y) * (cx - x)) / area
          const v = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) / area
          if (u >= 0 && v >= 0 && u + v <= 1) seen[y * W + x] = 1
        }
      }
    }
  }
  return seen
}
/** How much of the near soldier's shins (20 to 40 cm up; the robe's swinging hem is none) the far one lacks. */
function gone(near: Part[], far: Part[], picture: number): number {
  const legs = near.filter((m) => m.material.name !== 'coat')
  let all = 0
  let lost = 0
  for (let k = 0; k < 6; k++) {
    const a = shadow(legs, picture, (k * Math.PI) / 6)
    const b = shadow(far, picture, (k * Math.PI) / 6)
    for (let i = 20 * W; i < KNEE * 100 * W; i++) {
      all += a[i]
      if (a[i] && !b[i]) lost++
    }
  }
  return lost / all
}

describe('the real soldiers', () => {
  // (what each lacked before, at the least. The game joins parts of one material before the cut, and there Flame and Gale lose more)
  it.each([['fire', 0.2], ['air', 0.04], ['water', 0.1], ['earth', 0.05]] as const)('%s: the far one stands and runs on whole shins', async (id, lacked) => {
    const scene = new THREE.Scene()
    // before our hook: the far lists as `crowd.ts` cuts them
    const cut = new Map<string, THREE.BufferAttribute>()
    const { add } = THREE.Object3D.prototype
    THREE.Object3D.prototype.add = function (this: THREE.Object3D, ...o: THREE.Object3D[]) {
      for (const m of o) if (/^crowd-.*-far-/.test(m.name)) cut.set(m.uuid, (m as Part).geometry.index!)
      return add.apply(this, o)
    }
    try {
      await bake(id, scene)
    } finally {
      THREE.Object3D.prototype.add = add
    }
    const near = parts(scene, 'near')
    const far = parts(scene, 'far')
    const now = [0, 40].map((picture) => gone(near, far, picture))
    const lists = far.map((m) => m.geometry.index!)
    const after = triangles(far)
    far.forEach((m) => m.geometry.setIndex(cut.get(m.uuid)!))
    const before = triangles(far)
    const was = [0, 40].map((picture) => gone(near, far, picture))
    for (const share of now) expect(share).toBeLessThan(0.03)
    // the fault this feature is for (if this fails, `lod.ts` has been put right and the feature can go)
    for (const share of was) expect(share).toBeGreaterThanOrEqual(lacked)
    // still a light shape, and the robe is as it was
    expect(after - before).toBeLessThan(200)
    expect(after).toBeLessThan(triangles(near) * 0.65)
    far.forEach((m, i) => {
      if (m.material.name === 'coat') expect(lists[i]).toBe(cut.get(m.uuid))
    })
  }, 90_000)
})

it('leaves near shapes, weapons and hats alone, puts right who was there before, and lets go', () => {
  const vat = { uVatPos: { value: { image: { width: 4, data: Uint16Array.from([0, 0.1, 0.2, 1].flatMap((y) => [0, y, 0, 1].map((v) => THREE.DataUtils.toHalfFloat(v)))) } } } }
  const aVid = (): THREE.BufferAttribute => new THREE.BufferAttribute(new Float32Array([0, 1, 2, 3]), 1)
  const made = (index: number[], corners?: THREE.BufferAttribute, name = 'leather'): THREE.InstancedMesh => {
    const g = new THREE.BufferGeometry()
    if (corners) g.setAttribute('aVid', corners)
    g.setIndex(index)
    const material = new THREE.MeshStandardMaterial({ name })
    material.userData.vat = vat
    return new THREE.InstancedMesh(g, material, 1)
  }
  const list = (m: THREE.InstancedMesh): number[] => [...m.geometry.index!.array]
  const [boot, robe, late] = [aVid(), aVid(), aVid()]
  const crowd = new THREE.Group()
  crowd.name = 'crowd'
  const near = made([0, 1, 2, 1, 2, 3], boot)
  const far = made([1, 2, 3], boot)
  const hem = made([1, 2, 3], robe, 'coat')
  const hat = made([1, 2, 3])
  crowd.add(near, far, made([0, 1, 2, 1, 2, 3], robe, 'coat'), hem, hat)
  const scene = new THREE.Scene().add(crowd) as THREE.Scene
  mount(scene)
  expect(list(near)).toEqual([0, 1, 2, 1, 2, 3])
  expect(list(far)).toEqual([1, 2, 3, 0, 1, 2])
  expect([list(hem), list(hat)]).toEqual([[1, 2, 3], [1, 2, 3]])
  off!()
  off = undefined
  const after = made([1, 2, 3], late)
  crowd.add(made([0, 1, 2, 1, 2, 3], late), after)
  expect(list(after)).toEqual([1, 2, 3])
  expect(plugin.update).toBeUndefined()
})

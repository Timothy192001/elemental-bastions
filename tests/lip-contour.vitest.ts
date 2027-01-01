import { readFileSync } from 'node:fs'
import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Group, MeshPhysicalMaterial, SkinnedMesh } from 'three'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { sculptHero } from '../src/game/hero-face.ts'
import { reader, splitGlb } from '../src/game/motion-glb.ts'
import { Jaw } from '../src/features/astra-dynamic-facial-expressions/jaw.ts'
import plugin from '../src/features/lip-contour/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const original = Jaw.fit
let off: () => void
beforeEach(() => { off = plugin.mount!({} as FeatureContext) as () => void })
afterEach(() => {
  off()
  expect(Jaw.fit).toBe(original)
})

function head(name: string) {
  const bytes = readFileSync('public/models/forge/fighters/' + name + '.glb')
  const { json, bin } = splitGlb(Uint8Array.from(bytes).buffer)
  const data = reader(json, bin), root = new Group()
  root.name = name
  for (const node of json.nodes!) {
    if (node.name !== 'Skin' && node.name !== 'Eyes') continue
    const part = json.meshes![node.mesh!].primitives[0], geo = new BufferGeometry()
    for (const [key, attr] of Object.entries({ POSITION: 'position', NORMAL: 'normal', COLOR_0: 'color', TEXCOORD_0: 'uv' })) {
      const id = part.attributes[key]
      if (id === undefined) continue
      const a = data(id)
      geo.setAttribute(attr, new BufferAttribute(a, a.length / json.accessors![id].count))
    }
    geo.setIndex(Array.from(data(part.indices!)))
    const mesh = new SkinnedMesh(geo, new MeshPhysicalMaterial())
    mesh.name = node.name
    root.add(mesh)
  }
  sculptHero(root)
  return root
}

// Opposed points on the visible rims of each shipped head, just outside the fold.
it.each([
  ['air', 2761, 307],
  ['earth', 269, 286],
  ['fire', 2782, 276],
  ['stone', 2789, 313],
  ['water', 2740, 237],
] as const)('separates the two rims on %s without moving the resting face', (name, upper, lower) => {
  const root = head(name)
  const skin = root.getObjectByName('Skin') as SkinnedMesh
  const p = skin.geometry.attributes.position as BufferAttribute
  const colour = skin.geometry.attributes.color as BufferAttribute
  const rest = p.array.slice(), shade = colour.array.slice()
  const jaw = Jaw.fit(root)!
  const gap = () => (p.getY(upper) - p.getY(lower)) * 1000
  const closed = gap()
  jaw.apply({ open: 1, cheek: 0 })
  expect(p.array.every((v, i) => v === rest[i])).toBe(true)
  p.setUsage(DynamicDrawUsage)
  colour.setUsage(DynamicDrawUsage)
  for (const open of [0, 0.25, 0.7, 1, 0.25, 0]) {
    jaw.apply({ open, cheek: 0 })
    expect(gap() - closed).toBeGreaterThanOrEqual(8 * open)
    expect(gap() - closed).toBeLessThanOrEqual(13 * open)
    expect(p.getY(upper)).toBeGreaterThanOrEqual(rest[upper * 3 + 1])
    jaw.restore()
  }
  expect(p.array.every((v, i) => v === rest[i])).toBe(true)
  expect(colour.array.every((v, i) => v === shade[i])).toBe(true)
})

it('keeps the back of the fold together where the phone mesh bridges the centre', () => {
  const root = head('air')
  const skin = root.getObjectByName('Skin') as SkinnedMesh
  const p = skin.geometry.attributes.position as BufferAttribute
  const jaw = Jaw.fit(root)!
  p.setUsage(DynamicDrawUsage)
  jaw.apply({ open: 1, cheek: 1 })
  // The simplified face shares this edge between two long triangles.
  expect(Math.abs(p.getY(320) - p.getY(338))).toBeLessThan(0.0002)
  expect(p.getY(320)).toBeLessThan(p.getY(2761))
  expect(p.getY(338)).toBeGreaterThan(p.getY(307))
})

it('leaves an unrecognised rig alone', () => {
  expect(Jaw.fit(new Group())).toBeUndefined()
})

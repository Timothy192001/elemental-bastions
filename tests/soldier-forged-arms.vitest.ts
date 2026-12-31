// The looks of what a siege's soldiers carry (src/features/soldier-forged-arms): light shapes that fit where the old ones were
// held, everything told what it is made of, put on once and given back, and a shader that finds its places in three.js's.
import * as THREE from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { Stage3 } from '../src/bases/integration/stage3/index.ts'
import { Arms, HOW } from '../src/features/siege-soldier-arms/arms.ts'
import { shapeOf } from '../src/features/siege-soldier-arms/shapes.ts'
import { Equipment } from '../src/features/astra-siege-grand-army-tactics/equipment.ts'
import { THINGS } from '../src/features/siege-soldier-arms/rules.ts'
import plugin, { reforge, single } from '../src/features/soldier-forged-arms/register.ts'
import { STUFF, dress, maul, shield, wide } from '../src/features/soldier-forged-arms/shapes.ts'
import { surface, weave } from '../src/features/soldier-forged-arms/surface.ts'

const box = (g: THREE.BufferGeometry): THREE.Box3 => {
  g.computeBoundingBox()
  return g.boundingBox!
}
const kinds = (g: THREE.BufferGeometry): Set<number> => new Set(g.getAttribute('aStuff').array)
const lightest = (g: THREE.BufferGeometry, only: number): number => {
  const c = g.getAttribute('color')
  const s = g.getAttribute('aStuff')
  let most = 0
  for (let i = 0; i < c.count; i++) if (s.getX(i) === only) most = Math.max(most, c.getX(i))
  return most
}

describe('the shapes', () => {
  it('stay under 200 triangles, whole, and as long as what they take the place of', () => {
    for (const [now, was] of [[maul(), shapeOf('maul')], [shield(), shapeOf('shield')]]) {
      expect(now.getAttribute('position').count / 3).toBeLessThan(200)
      for (const n of ['position', 'normal', 'color']) expect([...now.getAttribute(n).array].every(Number.isFinite), n).toBe(true)
      const a = box(now)
      const b = box(was)
      expect(Math.abs(a.min.y - b.min.y)).toBeLessThan(0.03)
      expect(Math.abs(a.max.y - b.max.y)).toBeLessThan(0.08)
      expect(a.max.x - a.min.x).toBeLessThan(b.max.x - b.min.x + 0.03)
      expect(a.max.z - a.min.z).toBeLessThan(b.max.z - b.min.z + 0.03)
    }
  })
  it('draw the shield in to a point, without a step', () => {
    let was = wide(0)
    for (let v = 0; v <= 1; v += 0.01) {
      expect(Math.abs(wide(v) - was)).toBeLessThan(0.05)
      was = wide(v)
    }
    expect(wide(1)).toBeLessThan(0.2)
  })
  it('know what each thing is made of, and have no near-white metal', () => {
    expect(kinds(maul())).toEqual(new Set([STUFF.wood, STUFF.hide, STUFF.cloth, STUFF.log, STUFF.metal]))
    expect(kinds(shield())).toEqual(new Set([STUFF.paint, STUFF.wood, STUFF.metal]))
    expect(kinds(dress(shapeOf('sword')))).toEqual(new Set([STUFF.hide, STUFF.metal]))
    expect(kinds(dress(shapeOf('spear')))).toEqual(new Set([STUFF.hide, STUFF.metal, STUFF.wood, STUFF.cloth]))
    expect(kinds(dress(shapeOf('bow')))).toContain(STUFF.plain)
    for (const g of [maul(), shield(), dress(shapeOf('sword')), dress(shapeOf('spear'))]) expect(lightest(g, STUFF.metal)).toBeLessThan(0.32)
  })
  it('leave the older shape as it was', () => {
    const g = shapeOf('sword')
    const had = [...g.getAttribute('color').array]
    dress(g)
    expect([...g.getAttribute('color').array]).toEqual(had)
    expect(g.getAttribute('aStuff')).toBeUndefined()
  })
})

describe('the surface', () => {
  it('finds its places in the shader of three.js', () => {
    const s = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader }
    weave(s)
    expect(s.vertexShader).toContain('vArmStuff = aStuff;')
    expect(s.vertexShader).not.toContain('#include <color_vertex>')
    for (const t of ['float armMetal', 'roughnessFactor = armRough;', 'metalnessFactor = armMetal;']) expect(s.fragmentShader).toContain(t)
    expect(() => weave({ vertexShader: '', fragmentShader: '' })).toThrow()
  })
})

const { init, draw } = Stage3.prototype
const { carry } = Arms.prototype
let undo: (() => void) | void
afterEach(() => {
  undo?.()
  undo = undefined
  Object.assign(Stage3.prototype, { init, draw })
  Arms.prototype.carry = carry
})

describe('in a siege', () => {
  it('goes over the arms once, with one material, and gives them back', () => {
    const arms = new Arms()
    const meshes = arms.group.children as THREE.InstancedMesh[]
    const had = meshes.map((m) => [m.geometry, m.material])
    Stage3.prototype.init = function (this: unknown) { (this as { h: { scene: THREE.Scene } }).h.scene.add(arms.group) } as typeof init
    undo = plugin.mount!(null as never)
    const s = Object.create(Stage3.prototype) as Stage3
    Object.assign(s, { h: { scene: new THREE.Scene() }, followers: [] })
    s.init()
    expect(meshes).toHaveLength(THINGS.length)
    expect(new Set(meshes.map((m) => m.material)).size).toBe(1)
    expect((meshes[0].material as THREE.Material).name).toBe('soldier-forged-arms')
    for (const m of meshes) for (const n of ['aDye', 'aStuff', 'color']) expect(m.geometry.getAttribute(n), `${m.name} ${n}`).toBeDefined()
    // the next siege finds them done
    const now = meshes.map((m) => m.geometry)
    s.init()
    expect(meshes.map((m) => m.geometry)).toEqual(now)
    expect(meshes.every((m, i) => m.geometry === now[i])).toBe(true)
    undo!()
    undo = undefined
    meshes.forEach((m, i) => {
      expect(m.geometry).toBe(had[i][0])
      expect(m.material).toBe(had[i][1])
    })
    arms.dispose()
  })
  it('does nothing where no soldier carries anything', () => {
    const m = surface()
    expect(() => reforge(new THREE.Scene(), m, [])).not.toThrow()
    m.dispose()
  })
  it('leaves out the second set of the big army, and only where the first is in their hands', () => {
    const scene = new THREE.Scene()
    expect(single(scene)).toBe(false)
    const extra = new THREE.Group()
    extra.name = 'Grand army'
    for (const n of ['Shields', 'Pikes', 'Siege hammers', 'Longbows', 'Volley']) extra.add(Object.assign(new THREE.Mesh(), { name: n }))
    scene.add(extra)
    const seen = (): string[] => extra.children.filter((m) => m.visible).map((m) => m.name)
    Stage3.prototype.init = () => {}
    Stage3.prototype.draw = () => {}
    undo = plugin.mount!(null as never)
    const s = Object.create(Stage3.prototype) as Stage3
    Object.assign(s, { h: { scene }, followers: [{ brace: 0, figures: [{ key: 7 }] }] })
    s.init()
    s.draw(0, null as never, true, () => {})
    expect(seen()).toHaveLength(5)
    const arms = new Arms()
    scene.add(arms.group)
    s.init()
    s.draw(0, null as never, true, () => {})
    expect(seen()).toEqual(['Volley'])
  })
  it('knows the names the big army gives its things', () => {
    const army = { match: { ground: { field: { bounds: { minZ: 0 } } }, o: { attacker: 'tide' } }, size: 96, figures: [] }
    const gear = new Equipment(army as never, () => 0)
    expect(gear.group.name).toBe('Grand army')
    const scene = new THREE.Scene().add(gear.group)
    expect(single(scene as THREE.Scene)).toBe(true)
    expect(gear.meshes.filter((m) => m.visible).map((m) => m.name)).toEqual(['Volley'])
    gear.dispose()
  })
  it('has the shields and spears of a shield wall ready, nobody else\'s', () => {
    const struck: Record<number, number> = {}
    Stage3.prototype.init = () => {}
    Arms.prototype.carry = function (this: Arms, _b, _band, _at, key) { struck[key] = this.how[HOW.struck] }
    undo = plugin.mount!(null as never)
    const s = Object.create(Stage3.prototype) as Stage3
    const wall = { brace: 0, figures: [{ key: 7 }, { key: 8 }] }
    Object.assign(s, { h: { scene: new THREE.Scene() }, followers: [{ figures: [] }, wall] })
    s.init()
    const arms = new Arms()
    const all = (): void => {
      for (const [key, role] of [[7, 'shieldbearer'], [8, 'ranged'], [9, 'shieldbearer']] as const) {
        arms.how[HOW.struck] = 9
        arms.carry(null as never, null as never, 0, key, role, [])
      }
    }
    all()
    expect(struck).toEqual({ 7: 9, 8: 9, 9: 9 })
    wall.brace = 1
    all()
    expect(struck).toEqual({ 7: 0, 8: 9, 9: 9 })
    arms.dispose()
  })
})

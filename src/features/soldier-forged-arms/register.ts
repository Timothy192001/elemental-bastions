// Forged arms: in a base siege the breachers' mauls are iron-bound oak instead of white cubes, the shields painted planks in an
// iron rim instead of plain blue plastic, all that the soldiers carry has grain and wear, and nobody carries it twice. Looks
// only. README.md.
import type { BufferGeometry, InstancedMesh, Material, Object3D } from 'three'
import { Stage3 } from '../../bases/integration/stage3/index.ts'
import { Arms, HOW } from '../siege-soldier-arms/arms.ts'
import type { FeaturePlugin } from '../types.ts'
import { dress, maul, shield } from './shapes.ts'
import { surface } from './surface.ts'

/** What is read of a siege (private there; the test says so if it changes). */
interface Host { h: { scene: Object3D }; followers: readonly object[] }
interface Worn { mesh: InstancedMesh; geometry: BufferGeometry; material: Material | Material[] }
/** The big army of an attack (`astra-siege-grand-army-tactics`), whose ranks brace behind their shields. */
interface Wall { brace: number; figures: readonly { key: number }[] }

/** What `siege-soldier-arms` hands out, and what the big army adds: a second one of each, on nobody's arm. */
const HELD = 'siege-soldier-arms'
const EXTRA = 'Grand army'
const TWICE: ReadonlySet<string> = new Set(['Shields', 'Pikes', 'Siege hammers', 'Longbows'])

/** Gives the things in the soldiers' hands their new looks; what they had is kept in `worn`. */
export function reforge(scene: Object3D, material: Material, worn: Worn[]): void {
  const group = scene.getObjectByName(HELD)
  if (!group) return
  for (const o of group.children) {
    const mesh = o as InstancedMesh
    if (!mesh.isInstancedMesh || mesh.material === material || !mesh.geometry.getAttribute('aDye')) continue
    worn.push({ mesh, geometry: mesh.geometry, material: mesh.material })
    mesh.geometry = mesh.name === 'siege-mauls' ? maul() : mesh.name === 'siege-shields' ? shield() : dress(mesh.geometry)
    mesh.material = material
  }
}

/** Leaves out the big army's second set (its arrows fly on). True once it was there; it comes a moment after the siege. */
export function single(scene: Object3D): boolean {
  const all = scene.children
  for (let i = all.length - 1; i >= 0; i--) {
    if (all[i].name !== EXTRA) continue
    for (const m of all[i].children) if (TWICE.has(m.name)) m.visible = false
    return true
  }
  return false
}

export function forge(): () => void {
  const siege = Stage3.prototype
  const material = surface()
  const worn: Worn[] = []
  /** of the siege that is on: are there things in the soldiers' hands, is the second set gone, and who braces */
  let held = false
  let done = true
  let wall: Wall | null = null
  const ranks = new Set<number>()

  const { init, draw } = siege
  const { carry } = Arms.prototype
  const start: typeof init = (siege.init = function (this: Stage3) {
    init.call(this)
    const host = this as unknown as Host
    // (the first time only, behind the loading screen: the arms are kept for the next siege)
    reforge(host.h.scene, material, worn)
    held = !!host.h.scene.getObjectByName(HELD)
    done = !held
    wall = (host.followers.find((f) => typeof (f as Partial<Wall>).brace === 'number') as Wall | undefined) ?? null
    ranks.clear()
    if (wall) for (const f of wall.figures) ranks.add(f.key)
  })
  const show: typeof draw = (siege.draw = function (this: Stage3, dt, camera, playing, shadow) {
    if (!done && wall) done = single((this as unknown as Host).h.scene)
    draw.call(this, dt, camera, playing, shadow)
  })
  // a shield wall holds its shields before it and its spears level, as in a fight
  const take: typeof carry = (Arms.prototype.carry = function (this: Arms, b, band, at, key, role, dye) {
    if (wall && wall.brace > 0.5 && (role === 'shieldbearer' || role === 'vanguard') && ranks.has(key)) this.how[HOW.struck] = 0
    carry.call(this, b, band, at, key, role, dye)
  })
  return () => {
    if (siege.init === start) siege.init = init
    if (siege.draw === show) siege.draw = draw
    if (Arms.prototype.carry === take) Arms.prototype.carry = carry
    for (const { mesh, geometry, material: had } of worn) {
      mesh.geometry.dispose()
      mesh.geometry = geometry
      mesh.material = had
    }
    material.dispose()
  }
}

const plugin: FeaturePlugin = {
  id: 'soldier-forged-arms',
  label: 'Forged soldier arms',
  mount: forge,
}

export default plugin

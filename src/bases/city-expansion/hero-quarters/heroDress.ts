// Putting what the wardrobe says on the hero who walks about the city: the robe's dyes, the armour and arm guards, and the
// weapon on the back. The hero is hero/'s own BaseHero; nothing is modelled again and no body is made.
import * as THREE from 'three'
import { armsOf, designKey, plainDesign } from '../../../game/character-design.ts'
import { wearGear } from '../../../game/gear.ts'
import { dyeBody } from '../../../shop/looks.ts'
import type { ShopState } from '../../../shop/economy.ts'
import { toElement, type FactionId } from '../../core/index.ts'
import { leaveOff, type BaseHero } from '../../hero/index.ts'
import { heroLook } from '../../progression/cosmetics/index.ts'
import { placed } from './pieces.ts'
import { weaponsOf, type HeroWear } from './rules.ts'
import { weaponShape } from './worked.ts'

export type ShopWorn = Pick<ShopState, 'worn'>
export const NOTHING_FROM_THE_SHOP: ShopWorn = { worn: { earth: {}, water: {}, fire: {}, air: {} } }

/** The bone the weapon rides on. */
const BACK = 'spine_03'

export class HeroDresser {
  private readonly hero: BaseHero
  private readonly faction: FactionId
  private readonly metal: THREE.Material
  private weapon: THREE.Mesh | null = null
  private carried = ''
  /** The wearer's back in the bind pose: how far behind the middle the cloth reaches. */
  private readonly back: { bone: THREE.Bone; inverse: THREE.Matrix4; z: number } | null

  /** `metal`: the quarters' material for worked pieces. */
  constructor(hero: BaseHero, faction: FactionId, metal: THREE.Material) {
    this.hero = hero
    this.faction = faction
    this.metal = metal
    this.back = findBack(hero)
  }

  dress(wear: HeroWear, shop: ShopWorn = NOTHING_FROM_THE_SHOP): void {
    const cap = this.hero.captain
    const el = toElement(this.faction)
    // Flame's starter robe leaves its plated shoulder off; armour brings the whole suit.
    const plain = wear.design.outfit === 'robes' && armsOf(wear.design) === 'own' && !wear.design.extras.length
    wearGear(cap, plain ? plainDesign() : wear.design, el)
    const off = this.hero.look.outfit.leaveOff
    if (plain && off.length) cap.lod.through(leaveOff(off))
    dyeBody(cap, heroLook(wear.cosmetics, this.faction, shop).dyes)
    this.arm(wear)
  }

  private arm(wear: HeroWear): void {
    const w = wear.weapon
    const deep = wear.design.extras.includes('cloak') ? 0.09 : wear.design.outfit === 'robes' ? 0.035 : 0.075
    const key = w ? `${w.id} ${w.finish} ${deep}` : ''
    if (key === this.carried) return
    this.carried = key
    this.drop()
    const order = w ? weaponsOf(this.faction).findIndex((o) => o.id === w.id) : -1
    if (!w || !this.back || order < 0) return
    const mesh = new THREE.Mesh(weaponShape(this.faction, order as 0 | 1, w.finish), this.metal)
    mesh.name = 'quarters-carried'
    mesh.castShadow = mesh.receiveShadow = true
    // across the back, its head over the right shoulder
    const at = placed(0.02, 1.24, this.back.z - deep, 0, Math.PI, this.faction === 'tide' && order === 0 ? 0.35 : 0.62)
    mesh.applyMatrix4(at.premultiply(this.back.inverse))
    this.back.bone.add(mesh)
    this.weapon = mesh
  }

  private drop(): void {
    this.weapon?.removeFromParent()
    this.weapon?.geometry.dispose()
    this.weapon = null
  }

  info(): { design: string; carried: string } {
    const g = this.hero.captain.root.userData.gear as { info: { key: string } } | undefined
    return { design: g?.info.key ?? designKey(plainDesign()), carried: this.carried }
  }

  /** Takes the weapon back; the clothes stay as they are (the hero is somebody else's). */
  dispose(): void {
    this.drop()
    this.carried = ''
  }
}

function findBack(hero: BaseHero): HeroDresser['back'] {
  const parts = hero.captain.lod.parts()
  const mesh = parts.map((p) => p.mesh).find((m) => m.skeleton.bones.some((b) => b.name === BACK))
  if (!mesh) return null
  const i = mesh.skeleton.bones.findIndex((b) => b.name === BACK)
  const v = new THREE.Vector3()
  const deep: number[] = []
  for (const { mesh: m, geo } of parts) {
    const pos = geo.getAttribute('position')
    for (let k = 0; k < pos.count; k++) {
      v.fromBufferAttribute(pos, k).applyMatrix4(m.bindMatrix)
      if (v.y > 1.12 && v.y < 1.36 && Math.abs(v.x) < 0.13) deep.push(v.z)
    }
  }
  if (!deep.length) return null
  // (not the very last thread: a hood's tip may hang there)
  deep.sort((a, b) => a - b)
  return { bone: mesh.skeleton.bones[i], inverse: mesh.skeleton.boneInverses[i].clone(), z: deep[Math.floor(deep.length * 0.01)] }
}

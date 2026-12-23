// character-forge's gauntlets and accessories (`models/forge/gear/<fighter>_gear.glb`): one file a fighter, every item
// in it once for each outfit, on the fighter's own skeleton. gear.ts puts them on; where there is no such file, or it did
// not come, gear.ts builds the piece itself. Loaded only once somebody has picked an item (motion-loader.ts `forgeGear`).

import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { CharacterDesign, OutfitTier } from './character-design.ts'

/** 'bare': nothing on the arms. The fighters have no skin under their bracers, so it is the forearm of the cloth wraps, as
 *  the end of a plain sleeve. */
export type GearItem = 'bare' | 'forged' | 'kote' | 'wraps' | 'menpo' | 'headband' | 'pauldrons' | 'cape'

export const GEAR_ITEMS: readonly Exclude<GearItem, 'bare'>[] = ['forged', 'kote', 'wraps', 'menpo', 'headband', 'pauldrons', 'cape']

/** What each of the designer's choices is called in the files. The war sash is not among them: that one is built. */
const ARMS: Partial<Record<CharacterDesign['gauntlets'], GearItem>> = { none: 'bare', bracers: 'forged', kote: 'kote', wraps: 'wraps' }
const EXTRAS: Partial<Record<CharacterDesign['extras'][number], GearItem>> = { mask: 'menpo', headband: 'headband', pauldrons: 'pauldrons', cloak: 'cape' }
/** the parts of an outfit that make room for an item (the manifest's `gear.items.*.hides`) */
const FOREARM = /^(Bracers|Plates|HandWraps|Wraps)/
const HIDES: Partial<Record<GearItem, RegExp>> = { bare: FOREARM, forged: FOREARM, kote: FOREARM, wraps: FOREARM, pauldrons: /^ShoulderGuard/ }

/** The items of a design that come from a gear file (what goes with the outfit is part of the outfit). */
export function itemsOf(d: CharacterDesign): GearItem[] {
  return [ARMS[d.gauntlets], ...d.extras.map((x) => EXTRAS[x])].filter((x): x is GearItem => !!x)
}

/** What is left of a design for gear.ts to build. */
export function withoutItems(d: CharacterDesign): CharacterDesign {
  return { outfit: d.outfit, gauntlets: ARMS[d.gauntlets] ? 'own' : d.gauntlets, extras: d.extras.filter((x) => !EXTRAS[x]) }
}

export const makesRoom = (part: string, items: readonly GearItem[]): boolean => items.some((i) => HIDES[i]?.test(part))

/** Which item, for which outfit, a mesh of the file is: its own notes, or its name ("Samurai_Kote_Plates"). */
export function pieceOf(name: string, notes: Record<string, unknown> = {}): { item: GearItem; outfit: OutfitTier } | null {
  const [a, b] = name.toLowerCase().split('_')
  const outfit = String(notes.outfit ?? a).toLowerCase()
  const item = String(notes.item ?? b).toLowerCase()
  if (!/^(forged|kote|wraps|menpo|headband|pauldrons|cape)$/.test(item) || !/^(robes?|battlegear|samurai)$/.test(outfit)) return null
  return { item: item as GearItem, outfit: outfit.startsWith('robe') ? 'robes' : (outfit as OutfitTier) }
}

interface Piece {
  item: GearItem
  outfit: OutfitTier
  /** it goes over the hand */
  hand: boolean
  geo: THREE.BufferGeometry
  mat: THREE.MeshStandardMaterial
}
export interface GearKit {
  pieces: Piece[]
  /** the skeleton it was made on: names, and where each bone was bound */
  bones: string[]
  inverses: THREE.Matrix4[]
}

/** The items of an opened gear file; null when there are none in it. */
export function readKit(scene: THREE.Object3D): GearKit | null {
  const pieces: Piece[] = []
  let skeleton: THREE.Skeleton | null = null
  scene.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (!m.isSkinnedMesh || Array.isArray(m.material)) return
    const is = pieceOf(m.name, m.userData)
    if (!is) return
    skeleton ??= m.skeleton
    pieces.push({ ...is, hand: /handwraps/i.test(m.name), geo: m.geometry, mat: m.material as THREE.MeshStandardMaterial })
  })
  const s = skeleton as THREE.Skeleton | null
  return s && pieces.length ? { pieces, bones: s.bones.map((b) => b.name), inverses: s.boneInverses } : null
}

/** For each bone of the kit its number on this body, or null when it was not made for this body. */
function fit(kit: GearKit, body: THREE.Skeleton): Uint16Array | null {
  const out = new Uint16Array(kit.bones.length)
  for (let i = 0; i < kit.bones.length; i++) {
    const at = body.bones.findIndex((b) => b.name === kit.bones[i])
    if (at < 0 || kit.inverses[i].elements.some((x, k) => Math.abs(x - body.boneInverses[at].elements[k]) > 2e-3)) return null
    out[i] = at
  }
  return out
}

/** One mesh to wear: `bare`, it is the end of a plain sleeve and takes the sleeve's colour. */
export interface KitPart {
  mat: THREE.MeshStandardMaterial
  bare: boolean
  geo: THREE.BufferGeometry
}

/** These items for this outfit, on this body's bones, one mesh a material. `hands`: the body's hands are cut away under
 *  wraps of its own. Null when the kit does not fit the body. */
export function kitParts(kit: GearKit, items: readonly GearItem[], outfit: OutfitTier, body: THREE.Skeleton, hands: boolean): KitPart[] | null {
  const to = fit(kit, body)
  if (!to || items.some((i) => !kit.pieces.some((p) => p.item === (i === 'bare' ? 'wraps' : i) && p.outfit === outfit))) return null
  const bare = items.includes('bare')
  const by = new Map<THREE.MeshStandardMaterial | 'bare', { mat: THREE.MeshStandardMaterial; list: THREE.BufferGeometry[] }>()
  for (const p of kit.pieces) {
    const sleeve = bare && p.item === 'wraps' && (hands || !p.hand)
    if (p.outfit !== outfit || (!items.includes(p.item) && !sleeve)) continue
    const g = new THREE.BufferGeometry()
    for (const [name, a] of Object.entries(p.geo.attributes)) g.setAttribute(name, a)
    g.setIndex(p.geo.index)
    const from = p.geo.getAttribute('skinIndex')
    const idx = new Uint16Array(from.count * 4)
    for (let i = 0; i < from.count; i++) for (let k = 0; k < 4; k++) idx[i * 4 + k] = to[from.getComponent(i, k)]
    g.setAttribute('skinIndex', new THREE.BufferAttribute(idx, 4))
    const key = sleeve ? 'bare' : p.mat
    const had = by.get(key)
    if (had) had.list.push(g)
    else by.set(key, { mat: p.mat, list: [g] })
  }
  const out: KitPart[] = []
  for (const [key, { mat, list }] of by) {
    const geo = mergeGeometries(list)
    if (!geo) return null
    out.push({ mat, bare: key === 'bare', geo })
  }
  return out
}

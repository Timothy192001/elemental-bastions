import type { MeshStandardMaterial } from 'three'
import type { FactionId } from '../../bases/core/types.ts'

// Linear light. Keep a pale core in the edge so it reads against the team's own dye.
export const accents = {
  tide: [0.22, 0.72, 1],
  stone: [1, 0.65, 0.29],
  flame: [1, 0.32, 0.11],
  gale: [0.46, 1, 0.77],
} as const satisfies Record<FactionId, readonly [number, number, number]>

// Scalar factors for plain materials. A packed map already carries the variation
// across a face or a strap, so leave its authored multiplier alone.
export const finishes = {
  skin: [0.58, 0],
  cloth: [0.87, 0],
  leather: [0.53, 0],
  armour: [0.39, 0.56],
  trim: [0.37, 0.79],
  hair: [0.51, 0],
  eyes: [0.16, 0],
} as const

export function finishOf(name: string): keyof typeof finishes | undefined {
  if (/(^|_)eyes?$/.test(name)) return 'eyes'
  if (/hair|beard/.test(name)) return 'hair'
  if (/skin/.test(name)) return 'skin'
  if (/^(trim|metal|gold|buckle)|gear_metal|_gold$/.test(name)) return 'trim'
  if (/leather/.test(name)) return 'leather'
  if (/^(guard|armour|gear_plate)/.test(name)) return 'armour'
  if (/cloth|fabric|^(coat|under|wrap|hood|robe|tunic)/.test(name)) return 'cloth'
}

export function finishFighter(mat: MeshStandardMaterial) {
  const kind = mat.userData.heroEyes ? 'eyes' : finishOf(mat.name)
  if (kind) {
    const [roughness, metalness] = finishes[kind]
    if (!mat.roughnessMap) mat.roughness = roughness
    if (!mat.metalnessMap) mat.metalness = metalness
  }
  return kind
}

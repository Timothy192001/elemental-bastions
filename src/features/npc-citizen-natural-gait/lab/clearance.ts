// How deep a citizen's arms go into their own body and clothes, measured on the real mesh (pure): the skin is turned by the
// bones as the graphics card does it, and every point of forearm and hand is held against what is worn round the trunk,
// the hips and the legs at that height and in that direction. For the test and for tuning; the game does not load it.
import { buildCitizen } from '../../../bases/city-details/living-citizens/body.ts'
import { CITIZEN_THEMES, SLOT } from '../../../bases/city-details/living-citizens/look.ts'
import { BONE, BONES, type RigSolver } from '../../../bases/city-details/living-citizens/rig.ts'
import type { CitizenRole } from '../../../bases/city-details/living-citizens/types.ts'

const ROWS = 60
const COLS = 28
const HIGH = 1.8
const TAU = Math.PI * 2

export interface Clearance {
  /** metres the left and right arm are inside the body and its clothes at worst */
  readonly deep: [number, number]
  /** and how far they come out through the cloak behind */
  readonly poke: [number, number]
}

/** `shown`: which dye slots are worn. */
export function clearanceOf(role: CitizenRole, shown: readonly boolean[]): (rig: RigSolver) => Clearance {
  const g = buildCitizen(role, CITIZEN_THEMES.stone, true)
  const [pos, bone, part] = ['position', 'aBone', 'aPart'].map((n) => g.getAttribute(n).array)
  const [handL, handR, foreL, foreR] = [BONE.handL, BONE.handR, BONE.foreL, BONE.foreR]
  const cloth = new Set([BONE.pelvis, BONE.spine, BONE.chest, BONE.skirtF, BONE.skirtB, BONE.skirtL, BONE.skirtR, BONE.thighL, BONE.thighR])
  const cloak = new Set([BONE.cloakUp, BONE.cloakLow])
  const arms: number[] = []
  const worn: number[] = []
  const back: number[] = []
  for (let i = 0; i < bone.length / 3; i++) {
    const slot = part[i * 2]
    if (!shown[slot] || slot === SLOT.basket) continue
    const b = bone[i * 3 + 2] > 0.5 ? bone[i * 3 + 1] : bone[i * 3]
    // (from below the elbow: at the shoulder an arm belongs in its sleeve)
    if (((b === handL || b === handR) || ((b === foreL || b === foreR) && pos[i * 3 + 1] < 1.1))) arms.push(i)
    else if (cloak.has(b)) back.push(i)
    else if (cloth.has(b) && pos[i * 3 + 1] < 1.3) worn.push(i)
  }
  const m = new Float32Array(BONES.length * 12)
  const wall = new Float32Array(ROWS * COLS)
  const hang = new Float32Array(ROWS * COLS)
  const at: [number, number, number] = [0, 0, 0]
  const turn = (i: number): void => {
    const [a, b, k] = [bone[i * 3] * 12, bone[i * 3 + 1] * 12, bone[i * 3 + 2]]
    const [x, y, z] = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]
    for (let r = 0; r < 3; r++) {
      const row = (o: number): number => m[o + r * 4] * x + m[o + r * 4 + 1] * y + m[o + r * 4 + 2] * z + m[o + r * 4 + 3]
      at[r] = row(a) * (1 - k) + row(b) * k
    }
  }
  // (the hips' middle is where directions are taken from)
  const cell = (): number => {
    const r = Math.max(0, Math.min(ROWS - 1, Math.floor((at[1] / HIGH) * ROWS)))
    return r * COLS + (Math.floor(((Math.atan2(at[0], at[2]) + TAU) / TAU) * COLS) % COLS)
  }
  return (rig) => {
    rig.write(m, 0)
    wall.fill(0)
    hang.fill(0)
    for (const i of worn) {
      turn(i)
      const c = cell()
      wall[c] = Math.max(wall[c], Math.hypot(at[0], at[2]))
    }
    for (const i of back) {
      turn(i)
      const c = cell()
      hang[c] = Math.max(hang[c], Math.hypot(at[0], at[2]))
    }
    const out: Clearance = { deep: [0, 0], poke: [0, 0] }
    for (const i of arms) {
      const side = bone[i * 3] === handR || bone[i * 3] === foreR || bone[i * 3 + 1] === foreR ? 1 : 0
      turn(i)
      const c = cell()
      const r = Math.hypot(at[0], at[2])
      if (wall[c]) out.deep[side] = Math.max(out.deep[side], wall[c] - r)
      // only what is behind: at the sides the cloak ends in an open edge, in front there is none
      if (hang[c] && at[2] < -0.05) out.poke[side] = Math.max(out.poke[side], r - hang[c])
    }
    return out
  }
}

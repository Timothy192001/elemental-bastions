// Where the hero's lips and eyes are, on the head bone itself. The fighters have four or five sets of proportions, so the
// mouth is measured once on the drawn head (the way hero-facial-expressions/face-shape.ts finds it: the sharpest valley
// of the face's midline between the nose and the chin), then carried in the head bone's own frame. A frame after that
// costs three points through one matrix, and nothing is allocated.
import * as THREE from 'three'
import { canonBone } from '../../game/motion-rig.ts'

/** Measured in the mesh's own space (m, +Y up, +Z ahead, the midline at x = 0), as face-shape.ts has it. */
export const FACE = {
  /** a vertex this near the midline is on it */
  midline: 0.0035,
  /** where the lips can meet, below the line of the eyes, and how far ahead of the head's middle the face is at least */
  mouth: [0.056, 0.088] as const,
  front: 0.05,
  /** the lips meet in a valley at least this deep (m) between the lips above and below it, each this tall */
  valley: 0.002,
  lip: 0.006,
  /** where the breath leaves: just off the lips, so its first wisp is not cut by the face */
  off: 0.006,
} as const

/** For a body whose face cannot be measured: the lips and eyes from the head bone, in the figure's own directions (m). */
export const FALLBACK = { lipsUp: 0.035, lipsAhead: 0.115, eyesUp: 0.105, eyesAhead: 0.085 } as const

/** What is known of one hero's face. `lips`, `ahead`, `eyes`: three points in the head bone's frame (x, y, z each). */
export interface MouthMarks {
  readonly head: THREE.Object3D
  readonly local: Float32Array
  /** true when it was measured on the face, false when the fallback was used */
  readonly measured: boolean
}

interface PartTags {
  names: readonly string[]
  of: ArrayLike<number>
}

/** Vertices of a body in its mesh's own space, and which part each is of (body-parts.ts `geometry.userData.parts`). */
export interface LipSource {
  position: ArrayLike<number>
  part(i: number): string
}

/** The lips and the eyes of a face in its meshes' own space, or null if there is no face. The eyes are a mesh of their own
 *  (a material of their own), so the line of the eyes is read from every source and the midline from the skin. Pure. */
export function measureLips(sources: readonly LipSource[]): { lips: [number, number, number]; eyes: [number, number, number] } | null {
  let low = Infinity
  let high = -Infinity
  let eyeZ = -Infinity
  for (const { position, part } of sources) {
    const count = position.length / 3
    for (let i = 0; i < count; i++) {
      if (part(i) !== 'Eyes') continue
      const y = position[i * 3 + 1]
      if (y < low) low = y
      if (y > high) high = y
      if (position[i * 3 + 2] > eyeZ) eyeZ = position[i * 3 + 2]
    }
  }
  if (!(high > low)) return null
  const eye = (low + high) / 2
  const ys: number[] = []
  const zs: number[] = []
  for (const { position, part } of sources) {
    const count = position.length / 3
    for (let i = 0; i < count; i++) {
      const x = position[i * 3]
      const y = eye - position[i * 3 + 1]
      const z = position[i * 3 + 2]
      if (Math.abs(x) < FACE.midline && y > FACE.mouth[0] - FACE.lip && y < FACE.mouth[1] + FACE.lip && z > FACE.front && part(i) === 'Skin') {
        ys.push(y)
        zs.push(z)
      }
    }
  }
  let mouth = 0
  let deepest: number = FACE.valley
  let lipZ = -Infinity
  for (let a = 0; a < ys.length; a++) {
    const y = ys[a]
    if (y < FACE.mouth[0] || y > FACE.mouth[1]) continue
    let over = -Infinity
    let under = -Infinity
    for (let b = 0; b < ys.length; b++) {
      const d = ys[b] - y
      if (d < 0 && d > -FACE.lip) over = Math.max(over, zs[b])
      if (d > 0 && d < FACE.lip) under = Math.max(under, zs[b])
    }
    const deep = Math.min(over, under) - zs[a]
    if (deep <= deepest) continue
    deepest = deep
    mouth = y
    // (ahead of the seam: where the two lips stand out)
    lipZ = Math.min(over, under)
  }
  if (!mouth) return null
  return { lips: [0, eye - mouth, lipZ + FACE.off], eyes: [0, eye, eyeZ] }
}

const M = new THREE.Matrix4()
const P = new THREE.Vector3()

/** Why the face of the last body met could not be measured, for checks ('' when it was). */
export let unmeasured = ''

/** The head bone of a body, with the lips and the eyes on it. Null when the body has no head bone. Not for a frame's work:
 *  it reads the face's vertices once. */
export function findMouth(root: THREE.Object3D): MouthMarks | null {
  let head: THREE.Object3D | null = null
  // the meshes that say which part each vertex is of; the skin's with the most vertices is the face at full detail
  const sources: LipSource[] = []
  let skin: THREE.SkinnedMesh | null = null
  let most = 0
  root.traverse((o) => {
    if (!head && canonBone(o.name) === 'Head') head = o
    const mesh = o as THREE.SkinnedMesh
    if (!mesh.isSkinnedMesh || !mesh.skeleton) return
    const tags = mesh.geometry.userData.parts as PartTags | undefined
    const at = mesh.geometry.getAttribute('position')
    if (!tags?.names || !at || tags.of.length !== at.count) return
    // (every mesh of a body carries the whole list of names: which of them its vertices are of is counted)
    const eyes = tags.names.indexOf('Eyes')
    const face = tags.names.indexOf('Skin')
    let ours = 0
    let seen = false
    for (let i = 0; i < at.count; i++) {
      const k = tags.of[i]
      if (k === face) ours++
      else if (k === eyes) seen = true
    }
    if (!ours && !seen) return
    sources.push({ position: at.array, part: (i) => tags.names[tags.of[i]] })
    if (ours > most && mesh.skeleton.bones.some((b) => canonBone(b.name) === 'Head')) {
      skin = mesh
      most = ours
    }
  })
  const face = skin as THREE.SkinnedMesh | null
  if (face) {
    const marks = measureLips(sources)
    if (marks) {
      unmeasured = ''
      const bone = face.skeleton.bones.findIndex((b) => canonBone(b.name) === 'Head')
      // a vertex that goes with the head bone alone: the bone's world matrix, its inverse at bind, the mesh's bind matrix
      M.copy(face.skeleton.boneInverses[bone]).multiply(face.bindMatrix)
      const local = new Float32Array(9)
      const { lips, eyes } = marks
      P.set(lips[0], lips[1], lips[2]).applyMatrix4(M).toArray(local, 0)
      P.set(lips[0], lips[1], lips[2] + 0.1).applyMatrix4(M).toArray(local, 3)
      P.set(eyes[0], eyes[1], eyes[2]).applyMatrix4(M).toArray(local, 6)
      return { head: face.skeleton.bones[bone], local, measured: true }
    }
    unmeasured = `no lips found (${sources.length} sources)`
  } else unmeasured = 'no skin with part tags'
  const bone = head as THREE.Object3D | null
  return bone ? fallbackMouth(root, bone) : null
}

/** The lips and eyes set from the head bone as the figure stands now (it is upright when it is first seen). */
export function fallbackMouth(root: THREE.Object3D, head: THREE.Object3D): MouthMarks {
  root.updateWorldMatrix(true, true)
  const local = new Float32Array(9)
  const r = root.matrixWorld.elements
  // the figure's up and ahead, in the world
  const ux = r[4], uy = r[5], uz = r[6]
  const ax = r[8], ay = r[9], az = r[10]
  const un = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1
  const an = Math.sqrt(ax * ax + ay * ay + az * az) || 1
  const h = head.matrixWorld.elements
  M.copy(head.matrixWorld).invert()
  const put = (up: number, ahead: number, at: number): void => {
    P.set(h[12] + (ux / un) * up + (ax / an) * ahead, h[13] + (uy / un) * up + (ay / an) * ahead, h[14] + (uz / un) * up + (az / an) * ahead)
    P.applyMatrix4(M).toArray(local, at)
  }
  put(FALLBACK.lipsUp, FALLBACK.lipsAhead, 0)
  put(FALLBACK.lipsUp, FALLBACK.lipsAhead + 0.1, 3)
  put(FALLBACK.eyesUp, FALLBACK.eyesAhead, 6)
  return { head, local, measured: false }
}

/**
 * The lips, the way ahead of them (a unit vector) and the eyes, in the world, now: `out` gets nine numbers. The head bone's
 * world matrix is read as it is: `BaseHero.update` brings the hero's matrices up to date at the start of each of its steps,
 * and every picture does, so it is at most one frame old (16 ms of a body at rest). Working the bone chain out again here
 * would cost more than all of the rest of a frame of this feature.
 */
export function readMouth(m: MouthMarks, out: Float32Array): void {
  const e = m.head.matrixWorld.elements
  const l = m.local
  for (let k = 0; k < 9; k += 3) {
    const x = l[k], y = l[k + 1], z = l[k + 2]
    out[k] = e[0] * x + e[4] * y + e[8] * z + e[12]
    out[k + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]
    out[k + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]
  }
  let dx = out[3] - out[0]
  let dy = out[4] - out[1]
  let dz = out[5] - out[2]
  const n = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1
  dx /= n
  dy /= n
  dz /= n
  out[3] = dx
  out[4] = dy
  out[5] = dz
}

// How a hero holds themselves right now, measured on the drawn body (for checks: tools/shots/city-posture.cjs). Nothing
// here changes the body.
import * as THREE from 'three'

export interface Posture {
  /** the trunk from hips to neck: degrees forward of upright (- = back), and to the body's left */
  lean: number
  side: number
  /** left, right: how far each elbow is bent; the upper arm ahead of straight down (- = behind) and out from the side (degrees) */
  elbow: [number, number]
  swing: [number, number]
  out: [number, number]
  /** left, right: the thigh ahead of straight down (degrees); the lowest point of each boot's sole over the floor under it (m) */
  thigh: [number, number]
  sole: [number, number]
  /** left, right: the hand across the chest, + = to its own side (m) */
  hand: [number, number]
}

const DEG = 180 / Math.PI

/** `figure`: the figure's node (its feet at the origin, facing +Z); `ground`: the floor's height, in the world. */
export function gaugePosture(figure: THREE.Object3D, ground: (x: number, z: number) => number = () => figure.position.y): Posture {
  figure.updateMatrixWorld(true)
  const back = figure.matrixWorld.clone().invert()
  const bones = new Map<string, THREE.Object3D>()
  const skins: THREE.SkinnedMesh[] = []
  figure.traverse((o) => {
    if ((o as THREE.Bone).isBone && !bones.has(o.name)) bones.set(o.name, o)
    if ((o as THREE.SkinnedMesh).isSkinnedMesh && o.visible) skins.push(o as THREE.SkinnedMesh)
  })
  const at = (name: string): THREE.Vector3 => new THREE.Vector3().setFromMatrixPosition((bones.get(name) ?? figure).matrixWorld).applyMatrix4(back)
  const trunk = at('neck_01').sub(at('pelvis'))
  const pair = (f: (s: 'l' | 'r', k: number) => number): [number, number] => [f('l', 1), f('r', -1)]
  const chest = at('spine_03')
  const low = { l: Infinity, r: Infinity }
  const v = new THREE.Vector3()
  for (const m of skins) {
    const { skinIndex, skinWeight, position } = m.geometry.attributes
    // (a boot: every vertex its foot or toe has the most of)
    const foot = m.skeleton.bones.map((b) => /^(foot|ball)_([lr])$/.exec(b.name)?.[2] as 'l' | 'r' | undefined)
    if (!foot.some(Boolean)) continue
    const idx = m.geometry.index
    const seen = new Set<number>()
    for (let n = 0; n < (idx?.count ?? position.count); n++) seen.add(idx ? idx.getX(n) : n)
    for (const i of seen) {
      let most = 0
      for (let k = 1; k < 4; k++) if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, most)) most = k
      const s = foot[skinIndex.getComponent(i, most)]
      if (!s) continue
      m.getVertexPosition(i, v)
      v.applyMatrix4(m.matrixWorld)
      low[s] = Math.min(low[s], v.y - ground(v.x, v.z))
    }
  }
  return {
    lean: Math.atan2(trunk.z, trunk.y) * DEG,
    side: Math.atan2(trunk.x, trunk.y) * DEG,
    elbow: pair((s) => at(`lowerarm_${s}`).sub(at(`upperarm_${s}`)).angleTo(at(`hand_${s}`).sub(at(`lowerarm_${s}`))) * DEG),
    swing: pair((s) => { const d = at(`lowerarm_${s}`).sub(at(`upperarm_${s}`)); return Math.atan2(d.z, -d.y) * DEG }),
    out: pair((s, k) => { const d = at(`lowerarm_${s}`).sub(at(`upperarm_${s}`)); return Math.atan2(d.x * k, Math.hypot(d.y, d.z)) * DEG }),
    thigh: pair((s) => { const d = at(`calf_${s}`).sub(at(`thigh_${s}`)); return Math.atan2(d.z, -d.y) * DEG }),
    sole: [low.l, low.r],
    hand: pair((s, k) => (at(`hand_${s}`).x - chest.x) * k),
  }
}

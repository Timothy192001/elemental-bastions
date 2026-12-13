// Look plan Step 51: see the player through what stands between them and the camera. Instead of pulling the
// camera in, walls, roofs, trees and rocks get a dithered hole round the line from the camera to the player's
// chest. One shader layer, added to the world's materials when a map is built (`addSeeThrough`), driven by shared
// uniforms the game sets every frame (`SEE`), so nothing compiles mid-match. Shadows are untouched.
import * as THREE from 'three'

export const SEE_THROUGH = {
  /** hole radius (m) round the sight line, and the soft edge as a share of it */
  radius: 1.25,
  edge: 0.4,
  /** the hole stops short of the player (share of the line), so a wall they lean on is not cut */
  stop: 0.86,
  stopEdge: 0.08,
  /** and grows in from the camera end over this share (no cut right at the lens) */
  start: 0.04,
  /** at most this much is cut away: a ghost of the wall stays */
  most: 0.8,
  /** only meshes at least this tall (m) are see-through (walls, trees, roofs; not grass or pebbles) */
  minHeight: 1.2,
  /** how fast the hole opens and closes (per second) */
  ease: 6,
}

/** How much of a point is cut away (0..1), as the shader works it out: a at the camera, b at the player. */
export function seeCut(ax: number, ay: number, az: number, bx: number, by: number, bz: number, px: number, py: number, pz: number): number {
  const abx = bx - ax
  const aby = by - ay
  const abz = bz - az
  const ll = abx * abx + aby * aby + abz * abz || 1
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / ll))
  const d = Math.hypot(px - (ax + abx * t), py - (ay + aby * t), pz - (az + abz * t))
  const S = SEE_THROUGH
  const r = S.radius
  const side = 1 - smooth(r * (1 - S.edge), r, d)
  const along = smooth(0, S.start, t) * (1 - smooth(S.stop - S.stopEdge, S.stop, t))
  return side * along * S.most
}

function smooth(e0: number, e1: number, x: number): number {
  const u = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)))
  return u * u * (3 - 2 * u)
}

/** Shared uniforms: the sight line's ends and how open the hole is (0 = off). */
export const SEE = {
  a: { value: new THREE.Vector3() },
  b: { value: new THREE.Vector3() },
  on: { value: 0 },
}

const S = SEE_THROUGH
const VERT_HEAD = 'varying vec3 vEbSeeW;\n'
const VERT = `
{
  vec4 ebSeeP = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    ebSeeP = instanceMatrix * ebSeeP;
  #endif
  vEbSeeW = (modelMatrix * ebSeeP).xyz;
}`
const FRAG_HEAD = 'varying vec3 vEbSeeW;\nuniform vec3 uSeeA;\nuniform vec3 uSeeB;\nuniform float uSeeOn;\n'
const FRAG = `
if (uSeeOn > 0.001) {
  vec3 ebAb = uSeeB - uSeeA;
  float ebT = clamp(dot(vEbSeeW - uSeeA, ebAb) / max(dot(ebAb, ebAb), 1e-4), 0.0, 1.0);
  float ebD = length(vEbSeeW - (uSeeA + ebAb * ebT));
  float ebSide = 1.0 - smoothstep(${(S.radius * (1 - S.edge)).toFixed(3)}, ${S.radius.toFixed(3)}, ebD);
  float ebAlong = smoothstep(0.0, ${S.start.toFixed(3)}, ebT) * (1.0 - smoothstep(${(S.stop - S.stopEdge).toFixed(3)}, ${S.stop.toFixed(3)}, ebT));
  float ebCut = ebSide * ebAlong * ${S.most.toFixed(3)} * uSeeOn;
  float ebN = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (ebCut > 0.0 && ebN < ebCut) discard;
}`

/** Add the see-through layer to a lit material (chained after its own patch, own program key). */
export function addSeeThrough(mat: THREE.Material): boolean {
  const m = mat as THREE.MeshStandardMaterial
  if (m.userData.see || (m as unknown as THREE.ShaderMaterial).isShaderMaterial) return false
  if (!(m.isMeshStandardMaterial || (m as unknown as THREE.MeshLambertMaterial).isMeshLambertMaterial || (m as unknown as THREE.MeshPhongMaterial).isMeshPhongMaterial)) return false
  m.userData.see = true
  const prev = m.onBeforeCompile
  const prevKey = m.customProgramCacheKey()
  m.onBeforeCompile = (sh, r) => {
    prev.call(m, sh, r)
    sh.uniforms.uSeeA = SEE.a
    sh.uniforms.uSeeB = SEE.b
    sh.uniforms.uSeeOn = SEE.on
    sh.vertexShader = VERT_HEAD + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + VERT)
    sh.fragmentShader = FRAG_HEAD + sh.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + FRAG)
  }
  m.customProgramCacheKey = () => prevKey + '|eb-see'
  m.needsUpdate = true
  return true
}

const _box = new THREE.Box3()

/** Make the tall parts under `root` see-through (walls, roofs, trees, big rocks); skips anything tagged
 *  `userData.solid` (the ground, water) and skinned meshes (fighters). Returns how many materials it patched. */
export function seeThroughWorld(root: THREE.Object3D): number {
  let n = 0
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh || (mesh as THREE.SkinnedMesh).isSkinnedMesh || o.userData.solid || o.userData.noSee) return
    const geo = mesh.geometry
    if (!geo) return
    if (!geo.boundingBox) geo.computeBoundingBox()
    _box.copy(geo.boundingBox as THREE.Box3)
    const h = (_box.max.y - _box.min.y) * Math.abs(o.scale.y || 1)
    if (h < S.minHeight) return
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    for (const m of mats) if (m && !m.userData.solid && !m.transparent && addSeeThrough(m)) n++
  })
  return n
}

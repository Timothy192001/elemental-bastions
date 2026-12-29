// The boulders as they are drawn: instanced, one material and one program for all of them, made with the siege's world
// behind the loading screen. Nothing runs in a frame.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { rockMaterial } from '../../game/earth-visuals.ts'
import { rockDetail } from '../../game/nature.ts'
import { addSeeThrough } from '../../game/see-through.ts'
import { PLACE, WEATHER, type Stone } from './rules.ts'
import { BOULDER, boulder } from './shapes.ts'

const VERT_HEAD = /* glsl */ `
attribute float aHollow;
varying vec3 vSfbP; varying vec3 vSfbN; varying vec2 vSfbK;`
const VERT = /* glsl */ `
{
  vec4 sfbP = vec4(transformed, 1.0);
  vec3 sfbN = objectNormal;
  float sfbFoot = 0.0;
  #ifdef USE_INSTANCING
    sfbP = instanceMatrix * sfbP;
    // (stretched one way more than the other: the facing goes by the inverse)
    vec3 sfbS = vec3(dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz), dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz), dot(instanceMatrix[2].xyz, instanceMatrix[2].xyz));
    sfbN = mat3(instanceMatrix) * (sfbN / sfbS);
    sfbFoot = instanceMatrix[3].y;
  #endif
  vSfbP = (modelMatrix * sfbP).xyz;
  vSfbN = mat3(modelMatrix) * sfbN;
  vSfbK = vec2(aHollow, sfbP.y - sfbFoot);
}`
const FRAG_HEAD = /* glsl */ `
varying vec3 vSfbP; varying vec3 vSfbN; varying vec2 vSfbK;
uniform vec3 uSfbCover; uniform vec3 uSfbSoil; uniform vec3 uSfbLie; uniform sampler2D tSfbFace; uniform sampler2D nSfbFace;
vec3 sfbW; float sfbGrain; float sfbOver; float sfbDirt;
// one picture laid on from three sides
vec3 sfbTri(sampler2D t, vec3 p, vec3 w) {
  return texture2D(t, p.zy).rgb * w.x + texture2D(t, p.xz + 0.37).rgb * w.y + texture2D(t, p.xy + 0.71).rgb * w.z;
}
// how the picture's relief tilts a facing: every tilt is read from a mipmapped picture, never from what the next pixel
// over holds, so nothing stitches or crawls from afar
vec3 sfbTilt(sampler2D t, vec3 p, vec3 n, vec3 w, float k) {
  vec2 x = (texture2D(t, p.zy).xy * 2.0 - 1.0) * k;
  vec2 y = (texture2D(t, p.xz + 0.37).xy * 2.0 - 1.0) * k;
  vec2 z = (texture2D(t, p.xy + 0.71).xy * 2.0 - 1.0) * k;
  return vec3(0.0, x.y, x.x) * w.x + vec3(y.x, 0.0, y.y) * w.y + vec3(z.x, z.y, 0.0) * w.z;
}`
/** A half over how light the cliff's picture is on the whole (0..1, linear). */
const CLIFF = 0.5 / 0.076
const COLOR = /* glsl */ `
{
  vec3 n = normalize(vSfbN);
  sfbW = pow(abs(n) + 1e-3, vec3(4.0));
  sfbW /= sfbW.x + sfbW.y + sfbW.z;
  vec3 near = sfbTri(map, vSfbP * 0.62, sfbW);
  vec3 far = sfbTri(tSfbFace, vSfbP * 0.21 + 0.23, sfbW);
  // two scans over each other: the ledges and cracks of a cliff, and the grain of a boulder one sees up close
  sfbGrain = dot(near, vec3(0.3, 0.59, 0.11));
  // (0.5: as light as the cliff is on the whole)
  float broad = clamp(dot(far, vec3(0.3, 0.59, 0.11)) * ${CLIFF.toFixed(2)}, 0.0, 1.2);
  vec3 c = mix(vec3(sfbGrain), near, 0.55) * (0.4 + 0.84 * broad);
  // iron has run down some faces, others are cold
  c *= mix(vec3(0.92, 0.97, 1.03), vec3(1.14, 1.0, 0.82), smoothstep(0.35, 0.8, broad));
  // rims are knocked pale, joints hold the dark
  c *= mix(1.24, 1.0, smoothstep(0.1, 0.5, vSfbK.x)) * mix(1.0, 0.5, smoothstep(0.5, 0.95, vSfbK.x));
  diffuseColor.rgb *= c;
  // what lies on it: thick on level faces, thin where the grain stands out, with a ragged edge
  sfbOver = smoothstep(uSfbLie.x, uSfbLie.y, n.y + (broad - 0.5) * 0.5 + (vSfbK.x - 0.5) * 0.3) * uSfbLie.z * smoothstep(0.75, 0.35, sfbGrain);
  diffuseColor.rgb = mix(diffuseColor.rgb, uSfbCover * (0.55 + 1.1 * sfbGrain), sfbOver);
  // soil thrown up its foot by rain, highest in the hollows; and the dark where it goes into the ground
  float up = vSfbK.y;
  sfbDirt = smoothstep(0.62, 0.02, up - (broad - 0.5) * 0.7 - (vSfbK.x - 0.5) * 0.35) * 0.82;
  diffuseColor.rgb = mix(diffuseColor.rgb, uSfbSoil * (0.6 + sfbGrain), sfbDirt);
  diffuseColor.rgb *= mix(0.45, 1.0, smoothstep(-0.05, 0.3, up));
}`

/** The cliff's relief, fetched once and kept (the game has the same picture for its ground, but keeps it to itself). */
let relief: Promise<THREE.Texture | null> | null = null
const cliffRelief = (): Promise<THREE.Texture | null> => (relief ??= new THREE.TextureLoader().loadAsync('./textures/rock_face_nor.jpg').then((t) => {
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 4
  return t
}).catch(() => {
  relief = null // (asked for again at the next siege)
  return null
}))

function material(faction: FactionId): THREE.MeshStandardMaterial {
  // (the scanned boulder's pictures are the game's: already in memory, and never let go of here)
  const own = rockMaterial()
  const w = WEATHER[faction]
  const mat = new THREE.MeshStandardMaterial({ name: 'siege-boulder', map: own.map, color: w.stone, roughness: 0.94, metalness: 0 })
  const uniforms = {
    uSfbCover: { value: new THREE.Color(w.cover) },
    uSfbSoil: { value: new THREE.Color(w.soil) },
    tSfbFace: rockDetail().tRock,
    nSfbFace: { value: own.normalMap },
    uSfbLie: { value: new THREE.Vector3(w.level[0], w.level[1], w.much) },
  }
  // (until it is there, the boulder's own softer relief: a picture is changed, never the program)
  void cliffRelief().then((t) => {
    if (t) uniforms.nSfbFace.value = t
  })
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms)
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>' + VERT_HEAD)
      .replace('#include <project_vertex>', '#include <project_vertex>' + VERT)
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>' + FRAG_HEAD)
      .replace('#include <map_fragment>', COLOR)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + 0.1 - sfbGrain * 0.35 * (1.0 - max(sfbOver, sfbDirt)), 0.6, 1.0);')
      .replace('#include <normal_fragment_maps>', /* glsl */ `
      {
        vec3 n = normalize(vSfbN);
        vec3 t = sfbTilt(nSfbFace, vSfbP * 0.55, n, sfbW, 1.35 * (1.0 - 0.6 * max(sfbOver, sfbDirt)));
        t += sfbTilt(nSfbFace, vSfbP * 0.16 + 0.23, n, sfbW, 1.1);
        t -= n * dot(t, n);
        normal = normalize((viewMatrix * vec4(normalize(n + t), 0.0)).xyz);
      }`)
  }
  // the side the sun is on casts the shadow: cast by the far side, which stands right beside it, the ground at a rock's foot
  // stayed lit in a thin bright line
  mat.shadowSide = THREE.FrontSide
  mat.customProgramCacheKey = () => 'siege-boulder'
  // the sight of the hero past a rock, as past every other wall and rock of the game
  addSeeThrough(mat)
  return mat
}

export class BoulderLooks {
  readonly group = new THREE.Group()
  readonly stones: number
  private readonly own: { dispose(): void }[] = []

  constructor(stones: readonly Stone[], faction: FactionId, tier: keyof typeof BOULDER.detail) {
    this.group.name = 'siege-field-boulders'
    this.stones = stones.length
    const mat = material(faction)
    this.own.push(mat)
    const shapes = new Map<string, THREE.BufferGeometry>()
    const lots = new Map<string, Stone[]>()
    for (const s of stones) {
      const key = `${s.small ? 'loose' : 'rock'} ${s.shape} ${Math.floor(s.z / PLACE.strip)}`
      const lot = lots.get(key)
      if (lot) lot.push(s)
      else lots.set(key, [s])
    }
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const up = new THREE.Vector3(0, 1, 0)
    const p = new THREE.Vector3()
    const k = new THREE.Vector3()
    const tone = new THREE.Color()
    for (const [key, lot] of lots) {
      const { small, shape } = lot[0]
      const name = `${small} ${shape}`
      let geo = shapes.get(name)
      if (!geo) {
        shapes.set(name, (geo = small ? boulder(40 + shape, BOULDER.small) : boulder(1 + shape, BOULDER.detail[tier])))
        this.own.push(geo)
      }
      const mesh = new THREE.InstancedMesh(geo, mat, lot.length)
      mesh.name = `siege-boulders ${key}`
      lot.forEach((s, i) => {
        mesh.setMatrixAt(i, m.compose(p.set(s.x, s.y, s.z), q.setFromAxisAngle(up, s.yaw), k.set(s.r, s.h, s.r)))
        mesh.setColorAt(i, tone.setScalar(s.tone))
      })
      mesh.castShadow = !small
      mesh.receiveShadow = true
      mesh.matrixAutoUpdate = false
      mesh.computeBoundingSphere()
      this.own.push(mesh)
      this.group.add(mesh)
    }
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const o of this.own) o.dispose()
    this.own.length = 0
  }
}

// Water effects in the world (MASTER_PLAN 6.2): the ribbon of water that follows the blade, the low
// wave of the combo finisher and the tidal wave bend (curling sheets of water that roll over the
// ground with foam at the crest), wet ground that fades over 10 s, ice shards that tumble and glint,
// and the shapes of the water shots (blast sphere, jet, ice spear). The numbers are in water-fx.ts;
// game.ts says when.
//
// Particles go to two FxBus pools: `fx` (additive: spray, drops, glints) and `mist` (normal blend).
import { powerCount } from './move-power.ts'
import { lingerK, remainsLife, tall } from './construct-look.ts'
import { REMAINS, lifeSpread, remainsCap, standTime, within } from './remains.ts'
import { RemainsPool } from './remains-pool.ts'
import * as THREE from 'three'
import type { FxBus } from './fx.ts'
import { GroundDecals } from './ground-decals.ts'
import {
  WATER, arcTaper, gatherStart, ribbonAlpha, ribbonCurl, ribbonWidth, shardScale, share, tidalHeight, waveCurl, waveHeight,
  waveRadius, wetAlpha, type WaterTier,
} from './water-fx.ts'
import { inMoat, HAZARDS, surfaceAt } from './terrain.ts'

type WaterLook = 'water' | 'jet' | 'ice'

// Clear water: blue-green body, a bright edge where the surface turns away from you (fresnel), a sun
// glint, and (FOAM_V) white foam along the top of a wave. ICE: pale, see-through, white frost edges.
// The surface normal comes from screen derivatives, so flat facets (ice) read as cut faces.
/** Look plan Step 59: water and ice effects in the scene's light. One set of uniforms shared by every
 *  `waterMaterial` (set once a frame by `syncWaterLight`): the sun's direction and colour, the sky and ground
 *  light for the reflection (water mirrors the sky at a glancing angle), and the rim light. */
export const WATER_LIGHT = {
  uSunW: { value: new THREE.Vector3(0.45, 0.8, 0.35).normalize() },
  uSunCol: { value: new THREE.Color(1, 0.95, 0.85) },
  uSkyCol: { value: new THREE.Color(0.75, 0.84, 0.92) },
  uGndCol: { value: new THREE.Color(0.45, 0.4, 0.33) },
}

/** Tuning for Step 59 (in the shader as constants: changing them needs no new program at run time). */
export const WATER_LOOK = {
  /** how much of the body colour the sky and sun light (the rest stays its own) */
  lit: 0.55,
  /** foam never goes darker than this share of white in shade */
  foamFloor: 0.85,
  /** fresnel share mirrored from the sky */
  mirror: 0.7,
  /** sun glint: sharpness and strength for water, ice */
  glint: [60, 1.3],
  iceGlint: [220, 2.6],
  /** ice rim light toward the sky's colour */
  iceRim: 0.55,
  /** finer details (Tim, 13 Dec): how far a moving ripple tilts round water's normal */
  ripple: 0.14,
  /** round water: a clear middle (alpha share of uBody) and a mirror rim */
  clearMiddle: 0.62,
  /** sun light carried through water and ice toward you when you look toward the sun */
  through: 0.42,
  /** the water orb's surface wobble (share of its radius) */
  wobble: 0.07,
  /** ice: share of the sky mirrored at the edges, thin crack planes inside, frost toward the edges */
  iceMirror: 0.55,
  iceCracks: 0.55,
  iceFrost: 0.35,
}

const f3 = (n: number): string => n.toFixed(3)

/** Point the shared water light at this frame's sun and sky (`game.ts`, once a frame). */
export function syncWaterLight(sunDir: THREE.Vector3, sun: THREE.Color, sky: THREE.Color, ground: THREE.Color): void {
  WATER_LIGHT.uSunW.value.copy(sunDir).normalize()
  WATER_LIGHT.uSunCol.value.copy(sun)
  WATER_LIGHT.uSkyCol.value.copy(sky)
  WATER_LIGHT.uGndCol.value.copy(ground)
}

export function waterMaterial(look: WaterLook | 'orb', foamV: boolean, vertAlpha: boolean, body: number): THREE.ShaderMaterial {
  const defines: Record<string, string> = {}
  if (look === 'ice') defines.ICE = ''
  if (foamV) defines.FOAM_V = ''
  if (vertAlpha) defines.VERT_ALPHA = ''
  // Round water (the blast orb, the whip, the storm's orbs) uses its mesh's smooth normals: the screen-derivative
  // normal is flat per triangle, so the sun glint lit single faces as pale squares on the orb.
  if (look === 'water' && !vertAlpha) defines.SMOOTH_N = ''
  if (look === 'orb') { defines.SMOOTH_N = ''; defines.WOBBLE = '' }
  return new THREE.ShaderMaterial({
    defines,
    uniforms: {
      uTime: { value: 0 },
      uLevel: { value: 1 },
      uFoam: { value: look === 'jet' ? 0.45 : 0 },
      // how solid the water body is where you look straight through it
      uBody: { value: body },
      ...WATER_LIGHT,
    },
    vertexShader: /* glsl */ `
      #ifdef VERT_ALPHA
      attribute float aAlpha;
      #endif
      varying vec3 vWorld;
      varying vec2 vUv;
      varying float vA;
      #ifdef SMOOTH_N
      varying vec3 vNrm;
      #endif
      #ifdef WOBBLE
      uniform float uTime;
      #endif
      void main() {
        vUv = uv;
        vec4 p = vec4(position, 1.0);
        #ifdef WOBBLE
        // a held ball of water is never still: slow travelling lobes over its surface
        vec3 q = normalize(position);
        float wob = sin(q.x * 3.1 + uTime * 5.3) * sin(q.y * 2.7 - uTime * 4.1) + 0.6 * sin(q.z * 4.3 + q.x * 1.7 + uTime * 6.7);
        p.xyz += normal * length(position) * ${f3(WATER_LOOK.wobble)} * wob;
        #endif
        #ifdef SMOOTH_N
        vec3 nn = normal;
        #ifdef USE_INSTANCING
        nn = mat3(instanceMatrix) * nn;
        #endif
        vNrm = mat3(modelMatrix) * nn;
        #endif
        #ifdef USE_INSTANCING
        p = instanceMatrix * p;
        #endif
        vec4 w = modelMatrix * p;
        vWorld = w.xyz;
        #ifdef VERT_ALPHA
        vA = aAlpha;
        #else
        vA = 1.0;
        #endif
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uLevel;
      uniform float uFoam;
      uniform float uBody;
      uniform vec3 uSunW;
      uniform vec3 uSunCol;
      uniform vec3 uSkyCol;
      uniform vec3 uGndCol;
      varying vec3 vWorld;
      varying vec2 vUv;
      varying float vA;
      #ifdef SMOOTH_N
      varying vec3 vNrm;
      #endif
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      void main() {
        vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
        #ifdef SMOOTH_N
        if (dot(vNrm, vNrm) > 1e-6) n = normalize(vNrm);
        #endif
        vec3 v = normalize(cameraPosition - vWorld);
        if (dot(n, v) < 0.0) n = -n;
        #ifndef ICE
        // finer details: small moving ripples tilt the surface, so the sky and sun break up across it like
        // liquid instead of sliding over a glass ball
        vec3 wq = vWorld * 4.2;
        n = normalize(n + ${f3(WATER_LOOK.ripple)} * vec3(
          sin(wq.y * 1.3 + wq.z * 0.7 + uTime * 7.0) + 0.5 * sin(wq.z * 2.9 - uTime * 9.0),
          sin(wq.x * 1.1 - wq.z * 1.4 + uTime * 6.0),
          sin(wq.x * 0.9 + wq.y * 1.7 - uTime * 8.0) + 0.5 * sin(wq.x * 3.1 + uTime * 5.0)));
        #endif
        float fres = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 3.0);
        vec3 r = reflect(-v, n);
        // Step 59: the sky (or the ground, looking down) mirrored at a glancing angle; the body lit by sun and sky
        vec3 sky = mix(uGndCol, uSkyCol, smoothstep(-0.25, 0.45, r.y));
        float diffuse = max(dot(n, uSunW), 0.0) * 0.6 + 0.4;
        vec3 light = mix(vec3(1.0), uSkyCol * 0.7 + uSunCol * diffuse * 0.45, ${f3(WATER_LOOK.lit)});
        float shade = clamp(dot(light, vec3(0.333)), 0.0, 1.5);
        vec3 col;
        float a;
        float spec;
        // sun light coming through the body toward you (looking toward the sun)
        float thru = pow(max(dot(-v, uSunW), 0.0), 4.0) * (1.0 - fres);
        #ifdef ICE
          // finer details: clear blue ice, deeper where you look through more of it, with thin white
          // crack planes inside and frosted edges, instead of a flat pale shape
          float face = clamp(dot(n, v), 0.0, 1.0);
          col = mix(vec3(0.66, 0.86, 0.95), vec3(0.3, 0.6, 0.78), face) * light;
          vec3 ip = vWorld * 2.3;
          float crk = abs(noise(ip.xy + ip.z * 0.61) - 0.5) + abs(noise(ip.zy * 1.37 - ip.x * 0.43) - 0.5) * 0.7;
          float cracks = (1.0 - smoothstep(0.015, 0.06, crk)) * ${f3(WATER_LOOK.iceCracks)};
          col = mix(col, vec3(0.93, 0.97, 1.0) * max(0.8, min(1.0, shade)), cracks);
          col = mix(col, sky * 0.95, fres * ${f3(WATER_LOOK.iceMirror)});
          // frost: matte white grain toward the edges
          float frost = fres * (0.55 + 0.45 * noise(vWorld.xz * 14.0 + vWorld.y * 9.0)) * ${f3(WATER_LOOK.iceFrost)};
          col = mix(col, vec3(0.9, 0.94, 0.97) * max(0.75, min(1.0, shade)), frost);
          // a cold rim toward the sky's colour, and a sharp, small highlight off the facets
          col += uSkyCol * fres * ${f3(WATER_LOOK.iceRim * 0.5)};
          col += uSunCol * vec3(0.7, 0.92, 1.0) * thru * ${f3(WATER_LOOK.through)};
          a = uBody * (0.8 + 0.2 * face) + fres * 0.45 + cracks * 0.3 + frost * 0.4;
          spec = pow(max(dot(r, uSunW), 0.0), ${f3(WATER_LOOK.iceGlint[0])}) * ${f3(WATER_LOOK.iceGlint[1])};
        #else
          float rip = noise(vWorld.xz * 2.6 + vec2(uTime * 1.7, -uTime * 1.3)) * 0.6 + noise(vWorld.xy * 5.0 - uTime * 2.2) * 0.4;
          col = mix(vec3(0.24, 0.66, 0.72), vec3(0.06, 0.34, 0.44), 0.3 + 0.5 * rip) * light;
          col = mix(col, sky, fres * ${f3(WATER_LOOK.mirror)});
          col += uSunCol * vec3(0.6, 1.0, 0.92) * thru * ${f3(WATER_LOOK.through)};
          #ifdef SMOOTH_N
          // round water: clear through the middle, a bright mirror at the rim
          a = uBody * ${f3(WATER_LOOK.clearMiddle)} + fres * 0.65;
          #else
          a = uBody + fres * 0.4;
          #endif
          float foam = uFoam * (0.6 + 0.4 * rip);
          #ifdef FOAM_V
            foam = max(foam, smoothstep(0.62, 0.92, vUv.y) * (0.55 + 0.45 * noise(vec2(vUv.x * 70.0 - uTime * 2.0, vUv.y * 9.0 + uTime * 3.0))));
          #endif
          // foam stays white in shade: lit, but never below the floor
          col = mix(col, vec3(0.97, 1.0, 1.0) * max(${f3(WATER_LOOK.foamFloor)}, min(1.0, shade)), foam);
          a = max(a, foam * 0.92);
          spec = pow(max(dot(r, uSunW), 0.0), ${f3(WATER_LOOK.glint[0])}) * ${f3(WATER_LOOK.glint[1])};
        #endif
        col += uSunCol * spec;
        a = clamp((a + spec * 0.5) * vA * uLevel, 0.0, 1.0);
        if (a < 0.01) discard;
        gl_FragColor = vec4(col, a);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
}

// Wet atlas: cell 0 a splash-shaped wet patch, cell 1 a streak (the jet's line, drawn along v), cell 2 frost
// (a one-on-one: pale rime where ice lands).
function wetAtlas(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 384
  c.height = 128
  const g = c.getContext('2d') as CanvasRenderingContext2D
  let seed = 11
  const rnd = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  const blot = (x: number, y: number, r: number, a: number) => {
    const grd = g.createRadialGradient(x, y, 0, x, y, r)
    grd.addColorStop(0, `rgba(255,255,255,${a})`)
    grd.addColorStop(0.6, `rgba(255,255,255,${a * 0.85})`)
    grd.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grd
    g.beginPath()
    g.arc(x, y, r, 0, Math.PI * 2)
    g.fill()
  }
  // patch: a soft middle with splashes thrown round it
  blot(64, 64, 40, 0.8)
  for (let i = 0; i < 30; i++) {
    const a = rnd() * Math.PI * 2
    const d = 18 + rnd() * 38
    blot(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 3 + rnd() * 10, 0.45 + rnd() * 0.4)
  }
  // streak: a line down the middle of the cell, ragged at the sides
  for (let i = 0; i < 40; i++) {
    const y = 6 + (i / 39) * 116
    blot(192 + (rnd() - 0.5) * 10, y, 9 + rnd() * 8, 0.55 + rnd() * 0.3)
  }
  // frost: a feathery pale patch, thick in the middle, fern-like scratches out to its edge
  blot(320, 64, 30, 0.55)
  for (let i = 0; i < 46; i++) {
    const a = rnd() * Math.PI * 2
    const d = 8 + rnd() * 44
    blot(320 + Math.cos(a) * d, 64 + Math.sin(a) * d, 2 + rnd() * 7, 0.35 + rnd() * 0.4)
  }
  g.strokeStyle = 'rgba(255,255,255,0.7)'
  g.lineWidth = 1.5
  for (let i = 0; i < 18; i++) {
    const a = rnd() * Math.PI * 2
    g.beginPath()
    g.moveTo(320 + Math.cos(a) * 10, 64 + Math.sin(a) * 10)
    g.lineTo(320 + Math.cos(a + (rnd() - 0.5) * 0.4) * (40 + rnd() * 18), 64 + Math.sin(a + (rnd() - 0.5) * 0.4) * (40 + rnd() * 18))
    g.stroke()
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** What each wet cell lays on the ground (linear colour, strength share): wet ground and streaks darken; frost is
 *  pale blue-white rime. */
const WET_TINTS = [
  [0, 0, 0, 1],
  [0, 0, 0, 1],
  [0.72, 0.82, 0.9, 1.5],
] as const

interface Sample {
  bx: number
  by: number
  bz: number
  tx: number
  ty: number
  tz: number
  t: number
  curl: boolean
}

interface Wave {
  x: number
  z: number
  facing: number
  arc: number
  r0: number
  r1: number
  time: number
  height: number
  tidal: boolean
  t: number
  acc: number
  wetNext: number
  wetStep: number
  mesh: THREE.Mesh
}

interface Shard {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  ax: number
  ay: number
  az: number
  spin: number
  angle: number
  size: number
  floor: number
  t: number
}

const WAVE_COLS = 48
// the wave's cross-section, back foot to curling lip: [out (m per width), up (share of height)];
// the last two points lean forward as the crest curls (see waveRow)
const PROFILE: [number, number][] = [
  [-1, 0],
  [-0.55, 0.45],
  [-0.15, 0.85],
  [0.1, 1],
  [0.3, 0.9],
  [0.38, 0.62],
]

export class WaterVisuals {
  private tier: WaterTier = 'medium'
  private time = 0
  private readonly wetMarks: GroundDecals
  private readonly mats: Record<'water' | 'jet' | 'ice' | 'ribbon' | 'wave', THREE.ShaderMaterial>
  // blade ribbon
  private readonly ribbon: THREE.Mesh
  private readonly samples: Sample[] = []
  private readonly rPos: THREE.BufferAttribute
  private readonly rAlpha: THREE.BufferAttribute
  // waves
  private readonly waves: Wave[] = []
  private readonly wavePool: THREE.Mesh[] = []
  // ice shards
  private readonly shardMesh: THREE.InstancedMesh
  private readonly shards: Shard[] = []
  private readonly m4 = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly ax = new THREE.Vector3()
  private readonly p = new THREE.Vector3()
  private readonly s = new THREE.Vector3()
  /** Counts for the test hook. */
  readonly made = { ribbons: 0, waves: 0, wet: 0, splashes: 0, shards: 0, gathers: 0, crystals: 0 }
  /** Ice that stays on the field in a one-on-one (remains.ts): crystals that stand a few seconds, then shatter
   *  down to low stubs. One static instanced mesh with the ice shader the daggers, shards and Ice Prison use. */
  readonly ice: RemainsPool
  private readonly iq = new THREE.Quaternion()
  private readonly iq2 = new THREE.Quaternion()
  private readonly iax = new THREE.Vector3()

  constructor(
    scene: THREE.Scene,
    private readonly fx: FxBus,
    private readonly mist: FxBus,
    // open lagoon water (no wet marks there)
    private readonly wet: (x: number, z: number) => boolean,
  ) {
    this.wetMarks = new GroundDecals(scene, WATER.wet.max, wetAtlas(), {
      strength: 0.42,
      key: 'eb-wet',
      cells: 3,
      tints: WET_TINTS,
      shine: { sun: WATER_LIGHT.uSunW, sunCol: WATER_LIGHT.uSunCol, sky: WATER_LIGHT.uSkyCol, glint: 0.55, sheen: 0.22 },
    })
    this.mats = {
      water: waterMaterial('orb', false, false, 0.7),
      jet: waterMaterial('jet', false, false, 0.55),
      ice: waterMaterial('ice', false, false, 0.4),
      ribbon: waterMaterial('water', true, true, 0.45),
      wave: waterMaterial('water', true, true, 0.4),
    }
    // the ribbon: a strip of `samples` pairs of points (inner edge, outer edge), rebuilt each frame
    const n = WATER.ribbon.samples
    const geo = new THREE.BufferGeometry()
    this.rPos = new THREE.BufferAttribute(new Float32Array(n * 2 * 3), 3)
    this.rAlpha = new THREE.BufferAttribute(new Float32Array(n * 2), 1)
    this.rPos.setUsage(THREE.DynamicDrawUsage)
    this.rAlpha.setUsage(THREE.DynamicDrawUsage)
    const uv = new Float32Array(n * 2 * 2)
    for (let i = 0; i < n; i++) {
      uv[i * 4] = i / (n - 1)
      uv[i * 4 + 1] = 0.2
      uv[i * 4 + 2] = i / (n - 1)
      uv[i * 4 + 3] = 1
    }
    const idx: number[] = []
    for (let i = 0; i < n - 1; i++) {
      const a = i * 2
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
    geo.setAttribute('position', this.rPos)
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    geo.setAttribute('aAlpha', this.rAlpha)
    geo.setIndex(idx)
    this.ribbon = new THREE.Mesh(geo, this.mats.ribbon)
    this.ribbon.frustumCulled = false
    this.ribbon.visible = false
    this.ribbon.renderOrder = 5
    scene.add(this.ribbon)
    // waves: a grid of WAVE_COLS + 1 columns round the arc by PROFILE rows, placed on the CPU each frame
    for (let k = 0; k < 3; k++) {
      const rows = PROFILE.length
      const g = new THREE.BufferGeometry()
      const pos = new THREE.BufferAttribute(new Float32Array((WAVE_COLS + 1) * rows * 3), 3)
      const al = new THREE.BufferAttribute(new Float32Array((WAVE_COLS + 1) * rows), 1)
      pos.setUsage(THREE.DynamicDrawUsage)
      al.setUsage(THREE.DynamicDrawUsage)
      const wuv = new Float32Array((WAVE_COLS + 1) * rows * 2)
      const wid: number[] = []
      for (let c = 0; c <= WAVE_COLS; c++) {
        for (let r = 0; r < rows; r++) {
          const i = c * rows + r
          wuv[i * 2] = c / WAVE_COLS
          wuv[i * 2 + 1] = r / (rows - 1)
          if (c < WAVE_COLS && r < rows - 1) wid.push(i, i + 1, i + rows, i + 1, i + rows + 1, i + rows)
        }
      }
      g.setAttribute('position', pos)
      g.setAttribute('uv', new THREE.BufferAttribute(wuv, 2))
      g.setAttribute('aAlpha', al)
      g.setIndex(wid)
      const mesh = new THREE.Mesh(g, this.mats.wave)
      mesh.frustumCulled = false
      mesh.visible = false
      mesh.renderOrder = 5
      mesh.userData.construct = 'wave'
      scene.add(mesh)
      this.wavePool.push(mesh)
    }
    // ice shards: small four-sided crystals
    const most = Math.max(WATER.shards.low, WATER.shards.medium, WATER.shards.high)
    this.shardMesh = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(1, 0), this.mats.ice, most)
    this.m4.makeScale(0, 0, 0)
    for (let i = 0; i < most; i++) this.shardMesh.setMatrixAt(i, this.m4)
    this.shardMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.shardMesh.frustumCulled = false
    this.shardMesh.renderOrder = 5
    scene.add(this.shardMesh)
    // the ice that stays: cut crystals (the Ice Prison's octahedron), a little more solid than the shards
    this.ice = new RemainsPool(scene, new THREE.OctahedronGeometry(1, 0), waterMaterial('ice', false, false, 0.75), REMAINS.crystal.cap.high, REMAINS.crystal.sink, false)
    this.ice.mesh.renderOrder = 5
    this.ice.mesh.userData.construct = 'ice-remains'
    // a tall crystal's stand is over: it shatters down to its stub
    this.ice.onBreak = (x, y, z, size) => {
      const g = surfaceAt(x, z)
      this.shatter(x, Math.max(g + 0.4, y), z, Math.min(0.6, 0.25 + size * 0.4), g)
    }
  }

  setTier(tier: WaterTier): void {
    this.tier = tier
    this.wetMarks.setTier(tier)
    this.ice.setCap(remainsCap('crystal', tier))
  }

  get quality(): WaterTier {
    return this.tier
  }

  /** How many of a burst to draw on this tier. */
  count(n: number): number {
    // Tim, 13 Dec: every water move draws more (move-power.ts)
    return share(powerCount('water', n), this.tier)
  }

  clear(): void {
    this.samples.length = 0
    this.ribbon.visible = false
    for (const w of this.waves) w.mesh.visible = false
    this.waves.length = 0
    this.shards.length = 0
    this.wetMarks.clear()
    this.ice.clear()
    this.m4.makeScale(0, 0, 0)
    for (let i = 0; i < this.shardMesh.count; i++) this.shardMesh.setMatrixAt(i, this.m4)
    this.shardMesh.instanceMatrix.needsUpdate = true
  }

  private open(x: number, z: number): boolean {
    if (this.wet(x, z) || inMoat(x, z, 3)) return false
    return !HAZARDS.some((h) => Math.hypot(x - h.x, z - h.z) < h.r + 0.3)
  }

  // ---------------- wet ground ----------------

  /** A wet patch `size` m across (not in the lagoon or on lava). */
  wetAt(x: number, z: number, size: number): void {
    if (!this.open(x, z)) return
    this.wetMarks.add(x, z, size, 0, this.time)
    this.made.wet++
  }

  /** Wet / frost marks showing (test hook). */
  wetShowing(): number {
    return this.wetMarks.showing()
  }

  /** Frost `size` m across where ice lands (a one-on-one; it lasts as long as wet ground). */
  frost(x: number, z: number, size: number): void {
    if (!(remainsLife('crystal') > 0) || !this.open(x, z)) return
    this.wetMarks.add(x, z, size, 2, this.time)
    this.made.wet++
  }

  /** A wet streak `len` m long along heading `yaw` (the jet's line). */
  wetLine(x: number, z: number, len: number, yaw: number): void {
    if (!this.open(x, z)) return
    this.wetMarks.add(x, z, 0.75, 1, this.time, len, yaw)
    this.made.wet++
  }

  // ---------------- ice that stays (duel modes, remains.ts) ----------------

  /**
   * A crystal of ice standing out of the ground at (x, z): `high` m tall, `wide` m across, leaning `lean` radians
   * toward heading `toward` (atan2(x, z)). It grows in 0.15 s (`rise`, 0 = there at once); a tall one stands
   * `stand` s (6-10 s by default), then shatters down to a low stub; a low one just stays. Nothing in other modes.
   */
  crystal(x: number, z: number, high: number, wide: number, toward: number, lean: number, rise: number = REMAINS.crystal.rise, stand = -1): void {
    const life = remainsLife('crystal')
    if (!(life > 0) || !this.open(x, z)) return
    const g = surfaceAt(x, z)
    // lean: turn about the level axis at right angles to the heading
    this.iax.set(Math.cos(toward), 0, -Math.sin(toward))
    this.iq.setFromAxisAngle(this.iax, lean)
    this.iq2.setFromAxisAngle(this.iax.set(0, 1, 0), Math.random() * Math.PI)
    this.iq.multiply(this.iq2)
    const st = stand >= 0 ? stand : standTime(high, Math.random())
    const stub = st > 0 ? Math.min(high, within(REMAINS.crystal.stub, Math.random())) : high
    const sy = high / 2
    // the middle: half its length up the leaning axis, its foot a little in the ground
    const up = this.iax.set(0, 1, 0).applyQuaternion(this.iq)
    const mid = sy - Math.min(0.25, high * 0.15)
    this.ice.add({
      x: x + up.x * mid, y: g + up.y * mid, z: z + up.z * mid, q: this.iq, sx: wide / 2, sy, sz: wide / 2, stubSy: stub / 2,
      rise, stand: st, life: Math.max(st + REMAINS.crystal.sink + 1, lifeSpread('crystal', life, Math.random())), half: 1,
    })
    this.made.crystals++
  }

  /** Where the picture is seen from (the camera, set by the game each tick): a ring of ice opens toward it. */
  viewX = 0
  viewZ = 1e6

  /**
   * A ring of `n` tall crystals on a circle of `r` m round (x, z), leaning out, with two gaps: toward heading
   * `gap` (the caster) and toward the camera, so the ring never walls the view off from the fighter inside it.
   * Mist as they burst up.
   */
  iceRing(x: number, z: number, r: number, n: number, gap: number): void {
    if (!(remainsLife('crystal') > 0)) return
    // a new geyser bursts the tall ice still standing from the last one here: rings never pile up into a thicket
    // that hides the fighter inside (a foe throwing Geysers at a player who stands still)
    this.ice.breakNear(x, z, r + 0.5)
    this.frost(x, z, r * 2.6)
    const view = Math.atan2(this.viewX - x, this.viewZ - z)
    const open = 0.65
    const away = (a: number, b: number) => {
      const d = Math.abs(((a - b) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI)
      return d > open
    }
    // spots round the circle clear of both gaps, then n of them spread evenly
    const spots: number[] = []
    for (let i = 0; i < 36; i++) {
      const a = gap + (i / 36) * Math.PI * 2
      if (away(a, gap) && away(a, view)) spots.push(a)
    }
    const k = Math.min(n, spots.length)
    for (let j = 0; j < k; j++) {
      const a = spots[Math.floor(((j + 0.5) / k) * spots.length)] + (Math.random() - 0.5) * 0.15
      const cx = x + Math.sin(a) * r
      const cz = z + Math.cos(a) * r
      this.crystal(cx, cz, 1.5 + Math.random() * 2, 0.45 + Math.random() * 0.3, a, 0.2 + Math.random() * 0.2)
      if (j % 2 === 0) this.mist.mist(cx, surfaceAt(cx, cz) + 0.4, cz, Math.sin(a) * 1.5, 0.6, Math.cos(a) * 1.5, 1.4, 26)
    }
  }

  /** A fighter at (x, z): a tall crystal it runs into shatters down to its stub (no crystal stands inside a body). */
  iceClear(x: number, z: number): void {
    this.ice.breakNear(x, z, REMAINS.crystal.bodyClear)
  }

  /** A cluster of `n` crystals `lo`-`hi` m tall round (x, z) (the ice spear landing; the Ice Prison's stubs). */
  iceCluster(x: number, z: number, n: number, lo: number, hi: number, spread: number): void {
    if (!(remainsLife('crystal') > 0)) return
    this.frost(x, z, 1 + spread * 2.4)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.8
      const d = spread * (0.4 + Math.random() * 0.6)
      this.crystal(x + Math.sin(a) * d, z + Math.cos(a) * d, lo + Math.random() * (hi - lo), 0.28 + Math.random() * 0.25, a, 0.15 + Math.random() * 0.3)
    }
    this.mist.mist(x, surfaceAt(x, z) + 0.4, z, 0, 0.6, 0, 1.4, 28)
  }

  /** An ice dagger stuck in the ground where it came down at (x, z), flying along `yaw`, its tail up. */
  stuckDagger(x: number, z: number, yaw: number): void {
    if (!(remainsLife('crystal') > 0)) return
    // the dagger is 1.9 m long: buried a third, its tail leaning back the way it came at about 60 degrees
    this.crystal(x, z, 1.25, 0.18, yaw + Math.PI, 0.95 + Math.random() * 0.25, 0, 0)
    this.frost(x, z, 0.9)
  }

  /** The water wall freezing as it goes: a line of short crystals along its arc that shatter into low stubs. */
  iceLine(points: readonly { x: number; z: number }[], toward: number): void {
    if (!(remainsLife('crystal') > 0)) return
    for (let i = 1; i < points.length; i += 3) this.frost(points[i].x, points[i].z, 2.2)
    for (const p of points) {
      this.crystal(p.x, p.z, 1.1 + Math.random() * 0.9, 0.35 + Math.random() * 0.2, toward + (Math.random() - 0.5) * 0.6, 0.1 + Math.random() * 0.2, 0.12, 0.5 + Math.random() * 0.3)
    }
  }

  // ---------------- blade ribbon ----------------

  /** Add the blade's position this frame to the ribbon (base and tip in world space). */
  ribbonPoint(base: THREE.Vector3, tip: THREE.Vector3, curl: boolean): void {
    const cover = WATER.ribbon.cover
    const s: Sample = {
      bx: tip.x + (base.x - tip.x) * cover,
      by: tip.y + (base.y - tip.y) * cover,
      bz: tip.z + (base.z - tip.z) * cover,
      tx: tip.x,
      ty: tip.y,
      tz: tip.z,
      t: this.time,
      curl,
    }
    if (this.samples.length === 0) this.made.ribbons++
    this.samples.unshift(s)
    if (this.samples.length > WATER.ribbon.samples) this.samples.length = WATER.ribbon.samples
  }

  // ---------------- waves ----------------

  /** The finisher's low wave (an arc in front) or the tidal wave (all round, tallest in front). */
  wave(x: number, z: number, facing: number, kind: 'sweep' | 'tidal', reach: number): void {
    const mesh = this.wavePool.find((m) => !this.waves.some((w) => w.mesh === m))
    if (!mesh) return
    const sweep = kind === 'sweep'
    const r0 = sweep ? WATER.sweep.r0 : WATER.tidal.r0
    this.waves.push({
      x,
      z,
      facing,
      arc: sweep ? WATER.sweep.arc : Math.PI * 2,
      r0,
      r1: sweep ? WATER.sweep.r1 : reach,
      time: sweep ? WATER.sweep.time : WATER.tidal.time,
      // a one-on-one (construct-look.ts): the crest stands taller, read here where the wave is laid
      height: (sweep ? WATER.sweep.height : WATER.tidal.front) * tall('wave'),
      tidal: !sweep,
      t: 0,
      acc: 0,
      wetNext: r0 + 0.6,
      wetStep: sweep ? WATER.sweep.wetStep : WATER.tidal.wetStep,
      mesh,
    })
    mesh.visible = true
    this.made.waves++
  }

  private layWave(w: Wave): void {
    const rad = waveRadius(w.t, w.r0, w.r1, w.time)
    const lift = waveHeight(w.t, w.time)
    const curl = waveCurl(w.t, w.time)
    const width = 0.35 + 0.3 * w.height
    const geo = w.mesh.geometry
    const pos = geo.getAttribute('position') as THREE.BufferAttribute
    const al = geo.getAttribute('aAlpha') as THREE.BufferAttribute
    const rows = PROFILE.length
    const full = w.arc >= Math.PI * 2 - 1e-3
    for (let c = 0; c <= WAVE_COLS; c++) {
      const off = (c / WAVE_COLS - 0.5) * w.arc
      // heading round the arc (game yaw: 0 faces +z); x = sin, z = cos
      const head = w.facing + off
      const sx = Math.sin(head)
      const sz = Math.cos(head)
      const k = full ? tidalHeight(head, w.facing) : arcTaper(off, w.arc)
      const h = w.height * lift * k
      const cx = w.x + sx * rad
      const cz = w.z + sz * rad
      const g = surfaceAt(cx, cz)
      for (let r = 0; r < rows; r++) {
        const [o, u] = PROFILE[r]
        // the lip leans forward and drops as the crest curls over
        const lean = r >= 4 ? (r - 3) * 0.12 * curl : 0
        const drop = r === 5 ? 0.25 * curl : r === 4 ? 0.08 * curl : 0
        const out = rad + (o + lean) * width
        const i = c * rows + r
        pos.setXYZ(i, w.x + sx * out, g + 0.03 + h * (u - drop), w.z + sz * out)
        al.setX(i, (full ? 1 : Math.min(1, k * 2)) * Math.min(1, lift * 2.5) * (r === 0 ? 0.3 : 1))
      }
    }
    pos.needsUpdate = true
    al.needsUpdate = true
  }

  // ---------------- shots ----------------

  /** The look of a water shot: the blast's sphere, the jet's thin stream, the ice spear. */
  shotLook(dir: 'neutral' | 'forward' | 'back' | 'air', r: number): THREE.Object3D {
    const g = new THREE.Group()
    if (dir === 'forward') {
      // the jet: a thin stream trailing back from a bright head
      const len = 3.4
      const body = new THREE.CylinderGeometry(r * 0.28, r * 0.42, len, 10, 1, true)
      body.rotateX(Math.PI / 2)
      body.translate(0, 0, -len / 2)
      g.add(new THREE.Mesh(body, this.mats.jet))
      g.add(new THREE.Mesh(new THREE.SphereGeometry(r * 0.5, 12, 8), this.mats.jet))
    } else if (dir === 'air') {
      // the ice spear: a long cut crystal, point first
      const spear = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), this.mats.ice)
      spear.scale.set(r * 0.42, r * 0.42, r * 2.8)
      g.add(spear)
      g.rotation.order = 'YXZ'
    } else {
      const ball = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), this.mats.water)
      g.add(ball)
    }
    return g
  }

  /** Water drawn up from the ground and out of the air into the hands at (x, y, z), over `time` s. */
  gather(x: number, y: number, z: number, time: number): void {
    const n = this.count(WATER.blast.gather)
    for (let i = 0; i < n; i++) {
      const s = gatherStart(i, n, WATER.blast.gatherFrom, Math.random())
      const sx = x + s.dx
      const sz = z + s.dz
      const sy = s.up < 0 ? surfaceAt(sx, sz) + 0.1 : y + s.up
      const T = time * (0.75 + Math.random() * 0.25)
      // aim to arrive at the hands after T s, against the drop's gravity (15 m/s²)
      this.fx.droplet(sx, sy, sz, (x - sx) / T, (y - sy) / T + 7.5 * T, (z - sz) / T, -1000, 4 + Math.random() * 3, T)
      if (i % 3 === 0) this.fx.spray(sx, sy, sz, (x - sx) / T * 0.7, (y - sy) / T * 0.7, (z - sz) / T * 0.7, T, 8)
    }
    this.made.gathers++
  }

  /** A hard splash where water lands: a crown of drops, spray, mist and a wet patch. */
  splash(x: number, y: number, z: number, size: number, ground: number, low: boolean): void {
    const b = WATER.blast
    for (let i = 0; i < this.count(b.splashDrops * size); i++) {
      const a = Math.random() * Math.PI * 2
      const sp = 1.5 + Math.random() * 3.5 * size
      this.fx.droplet(x, y, z, Math.cos(a) * sp, 2.5 + Math.random() * 4.5, Math.sin(a) * sp, ground)
    }
    for (let i = 0; i < this.count(b.splashSpray * size); i++) {
      const a = Math.random() * Math.PI * 2
      const sp = 2 + Math.random() * 5 * size
      this.fx.spray(x, y, z, Math.cos(a) * sp, 1 + Math.random() * 4, Math.sin(a) * sp, 0.45 + Math.random() * 0.3, 10 + Math.random() * 10 * size)
    }
    for (let i = 0; i < this.count(b.splashMist * size); i++) {
      const a = Math.random() * Math.PI * 2
      this.mist.mist(x + Math.cos(a) * 0.4, y, z + Math.sin(a) * 0.4, Math.cos(a) * 1.4, 0.4 + Math.random() * 0.5, Math.sin(a) * 1.4, 1.4 + Math.random() * 0.8, 22 + Math.random() * 16 * size)
    }
    if (low) this.wetAt(x, z, 1.6 + size * 1.4)
    this.made.splashes++
  }

  /** The ice spear shattering: shards that tumble and bounce, glints, a puff of frost. */
  shatter(x: number, y: number, z: number, size: number, ground: number): void {
    const n = Math.min(WATER.shards[this.tier], Math.round(WATER.ice.shards * size * WATER.tierShare[this.tier]))
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2
      const sp = 2 + Math.random() * 4
      const sh: Shard = {
        x,
        y: Math.max(y, ground + 0.15),
        z,
        vx: Math.cos(a) * sp,
        vy: 2 + Math.random() * 4,
        vz: Math.sin(a) * sp,
        ax: Math.random() - 0.5,
        ay: Math.random() - 0.5,
        az: Math.random() - 0.5,
        spin: 6 + Math.random() * 10,
        angle: Math.random() * 6,
        size: 0.06 + Math.random() * 0.1,
        floor: ground,
        t: 0,
      }
      if (this.shards.length >= this.shardMesh.count) this.shards.shift()
      this.shards.push(sh)
    }
    for (let i = 0; i < this.count(WATER.ice.glint); i++) {
      const a = Math.random() * Math.PI * 2
      this.fx.glint(x, y + 0.2, z, Math.cos(a) * 2.5, 1 + Math.random() * 2, Math.sin(a) * 2.5, 0.5 + Math.random() * 0.4, 7 + Math.random() * 6)
    }
    for (let i = 0; i < this.count(6); i++) {
      this.mist.mist(x, y, z, (Math.random() - 0.5) * 2, 0.4, (Math.random() - 0.5) * 2, 1.2, 18 + Math.random() * 10)
    }
    this.made.shards += n
  }

  // ---------------- every frame ----------------

  update(dt: number, time: number): void {
    this.time = time
    for (const m of Object.values(this.mats)) m.uniforms.uTime.value = time
    this.updateRibbon()
    this.ice.update(time)
    // a tall crystal the camera comes close to shatters down to its stub (it would fill the screen)
    this.ice.breakNear(this.viewX, this.viewZ, REMAINS.crystal.viewClear)
    // waves: lay the sheet, throw foam off the crest, wet the ground behind
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i]
      w.t += dt
      w.acc += dt
      if (w.t >= w.time) {
        w.mesh.visible = false
        this.waves.splice(i, 1)
        continue
      }
      this.layWave(w)
      const rad = waveRadius(w.t, w.r0, w.r1, w.time)
      const lift = waveHeight(w.t, w.time)
      if (rad >= w.wetNext && w.wetNext <= w.r1) {
        // a row of wet patches across the arc where the wave has passed
        const len = w.arc * rad
        // a one-on-one: the patches stay x4 as long, so half as many, twice the size (the Tide laid 37 a cast,
        // and two casts would push every older patch out of the pool)
        const k = lingerK('wet') > 1 ? 2 : 1
        const step = (w.tidal ? 2.1 : 1.6) * k
        const n = Math.max(1, Math.round(len / step))
        for (let j = 0; j < n; j++) {
          const off = w.arc >= Math.PI * 2 - 1e-3 ? (j / n) * w.arc : ((j + 0.5) / n - 0.5) * w.arc * 0.9
          const head = w.facing + off
          this.wetAt(w.x + Math.sin(head) * (rad - 0.3 * k), w.z + Math.cos(head) * (rad - 0.3 * k), (w.tidal ? 2.5 : 1.9) * k)
        }
        w.wetNext += w.wetStep * k
      }
      if (w.acc >= 1 / 30 && lift > 0.2) {
        w.acc = 0
        const n = this.count(w.arc * rad * 0.5 * lift)
        const speed = (w.r1 - w.r0) / w.time
        for (let j = 0; j < n; j++) {
          const off = (Math.random() - 0.5) * w.arc
          const head = w.facing + off
          const k = w.tidal ? tidalHeight(head, w.facing) : arcTaper(off, w.arc)
          if (k <= 0.05) continue
          const sx = Math.sin(head)
          const sz = Math.cos(head)
          const px = w.x + sx * (rad + 0.1)
          const pz = w.z + sz * (rad + 0.1)
          const g = surfaceAt(px, pz)
          const top = g + w.height * lift * k
          this.fx.spray(px, top, pz, sx * speed * 0.5, 0.8 + Math.random() * 1.5, sz * speed * 0.5, 0.35 + Math.random() * 0.25, 10 + Math.random() * 10)
          if (Math.random() < 0.3) this.fx.droplet(px, top, pz, sx * speed * 0.6 + (Math.random() - 0.5), 1 + Math.random() * 2, sz * speed * 0.6 + (Math.random() - 0.5), g)
          if (Math.random() < 0.12) this.mist.mist(px, g + 0.3, pz, sx, 0.3, sz, 1.2, 20 + Math.random() * 10)
        }
      }
    }
    // shards: tumble, bounce, shrink away; now and then one catches the light
    if (this.shards.length > 0 || this.shardsShown > 0) {
      for (let i = this.shards.length - 1; i >= 0; i--) {
        const s = this.shards[i]
        s.t += dt
        if (s.t >= WATER.ice.shardLife) {
          this.shards.splice(i, 1)
          continue
        }
        s.vy -= 15 * dt
        s.x += s.vx * dt
        s.y += s.vy * dt
        s.z += s.vz * dt
        if (s.y < s.floor + s.size && s.vy < 0) {
          s.y = s.floor + s.size
          s.vy = -s.vy * 0.3
          s.vx *= 0.6
          s.vz *= 0.6
          s.spin *= 0.6
        }
        s.angle += s.spin * dt
        if (Math.random() < 1.2 * dt) this.fx.glint(s.x, s.y + 0.05, s.z, 0, 0.2, 0, 0.25, 6)
      }
      const most = this.shardMesh.count
      for (let i = 0; i < most; i++) {
        const s = this.shards[i]
        if (!s) {
          this.m4.makeScale(0, 0, 0)
        } else {
          this.ax.set(s.ax, s.ay, s.az).normalize()
          this.q.setFromAxisAngle(this.ax, s.angle)
          this.p.set(s.x, s.y, s.z)
          const k = s.size * shardScale(s.t)
          this.s.set(k * 0.7, k * 1.6, k * 0.7)
          this.m4.compose(this.p, this.q, this.s)
        }
        this.shardMesh.setMatrixAt(i, this.m4)
      }
      this.shardMesh.instanceMatrix.needsUpdate = true
      this.shardsShown = this.shards.length
    }
    // a one-on-one: wet ground stays x4 as long (construct-look.ts lingerK; full 24 s, gone at 40 s)
    this.wetK = lingerK('wet')
    this.wetMarks.fade(time, this.wetFade)
  }

  private shardsShown = 0
  private wetK = 1
  private readonly wetFade = (age: number): number => wetAlpha(age / this.wetK)

  private updateRibbon(): void {
    const list = this.samples
    // drop pieces that have faded out
    while (list.length > 0 && ribbonAlpha(this.time - list[list.length - 1].t) <= 0) list.pop()
    if (list.length < 2) {
      this.ribbon.visible = false
      return
    }
    this.ribbon.visible = true
    const n = WATER.ribbon.samples
    for (let i = 0; i < n; i++) {
      const s = list[Math.min(i, list.length - 1)]
      const age = this.time - s.t
      const a = i < list.length ? ribbonAlpha(age) : 0
      const w = ribbonWidth(age)
      const c = ribbonCurl(age, s.curl)
      // the inner edge closes in on the tip as the piece ages (the ribbon thins toward its tail)
      const ix = s.tx + (s.bx - s.tx) * w
      const iy = s.ty + (s.by - s.ty) * w
      const iz = s.tz + (s.bz - s.tz) * w
      // the outer edge folds back toward the inner one as the backhand's ribbon curls over
      const ox = s.tx + (ix - s.tx) * c.fold
      let oy = s.ty + (iy - s.ty) * c.fold
      const oz = s.tz + (iz - s.tz) * c.fold
      // water sags as it falls behind the blade; the curl lifts instead, the outer edge most
      const sag = s.curl ? 0 : 0.6 * age * age
      oy += c.rise * 1.8 - sag
      this.rPos.setXYZ(i * 2, ix, iy + c.rise - sag, iz)
      this.rPos.setXYZ(i * 2 + 1, ox, oy, oz)
      this.rAlpha.setX(i * 2, a * 0.8)
      this.rAlpha.setX(i * 2 + 1, a)
    }
    this.rPos.needsUpdate = true
    this.rAlpha.needsUpdate = true
    this.ribbon.geometry.computeBoundingSphere()
  }

  /** Live counts (test hook). */
  info(): { ribbon: number; waves: number; shards: number } {
    return { ribbon: this.samples.length, waves: this.waves.length, shards: this.shards.length }
  }
}


// Water effects in the world (MASTER_PLAN 6.2): the ribbon of water that follows the blade, the low
// wave of the combo finisher and the tidal wave bend (curling sheets of water that roll over the
// ground with foam at the crest), wet ground that fades over 10 s, ice shards that tumble and glint,
// and the shapes of the water shots (blast sphere, jet, ice spear). The numbers are in water-fx.ts;
// game.ts says when.
//
// Particles go to two FxBus pools: `fx` (additive: spray, drops, glints) and `mist` (normal blend).
import { powerCount } from './move-power.ts'
import { tall } from './construct-look.ts'
import * as THREE from 'three'
import { VfxPool } from './vfx-pool.ts'
import type { FxBus } from './fx.ts'
import { GroundDecals } from './ground-decals.ts'
import {
  WATER, arcTaper, gatherStart, ribbonAlpha, ribbonCurl, ribbonWidth, shardScale, share, tidalHeight, waveCurl, waveHeight,
  waveRadius, wetAlpha, type WaterTier,
} from './water-fx.ts'
import { elementNoise } from './element-noise.ts'
import { GRAB, GRAB_PARS, setGrabTier, useGrab } from './water-grab.ts'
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
  glint: [130, 3.2],
  iceGlint: [260, 4.5],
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
  iceFrost: 0.3,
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
  const m = new THREE.ShaderMaterial({
    defines,
    uniforms: {
      uTime: { value: 0 },
      uLevel: { value: 1 },
      uFoam: { value: look === 'jet' ? 0.45 : 0 },
      // how solid the water body is where you look straight through it
      uBody: { value: body },
      uNoise: { value: elementNoise() },
      ...WATER_LIGHT,
      ...GRAB,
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
      uniform sampler2D uNoise;
      ${GRAB_PARS}
      // rolling noise, a cell of it about 1 across
      float noise(vec2 p) { return texture2D(uNoise, p * 0.125).b; }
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
        // and two layers of fine ones sliding over each other on top of those
        vec3 an = abs(n);
        vec2 rq = an.y > 0.6 ? vWorld.xz : an.x > an.z ? vWorld.zy : vWorld.xy;
        vec4 r1 = texture2D(uNoise, rq * 0.42 + vec2(uTime * 0.13, -uTime * 0.21));
        vec4 r2 = texture2D(uNoise, rq * 1.15 - vec2(uTime * 0.24, uTime * 0.33));
        n = normalize(n + vec3(r1.x - 0.5, r1.y - 0.5, r1.y - r1.x) * 0.55 + vec3(r2.x - 0.5, r2.y - 0.5, r2.x - r2.y) * 0.45);
        if (dot(n, v) < 0.05) n = normalize(n + v * (0.05 - dot(n, v)));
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
          col = mix(vec3(0.4, 0.68, 0.82), vec3(0.06, 0.3, 0.5), face) * light;
          // a cold light held inside it, and every cut face its own shade
          col *= 0.75 + 0.5 * fract(dot(floor(n * 5.0 + 0.5), vec3(0.37, 0.71, 0.53)));
          col += vec3(0.02, 0.13, 0.19) * face * noise(vWorld.xy * 1.7 + vWorld.z);
          vec3 ip = vWorld * 2.3;
          // (a little inside the face, so they slide against its edges as you move)
          ip -= v * 0.22;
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
          // the edge of cut glass: a cold line, faintly coloured
          float edge = pow(1.0 - face, 3.0);
          col += (vec3(0.16, 0.36, 0.46) + 0.09 * sin(vec3(0.0, 2.1, 4.2) + face * 16.0)) * edge * (1.0 - 0.5 * frost) * min(1.0, shade);
          // grains of frost flash one by one as it turns
          vec4 gr = texture2D(uNoise, vWorld.xy * 5.3 + vWorld.z * 3.1);
          spec += smoothstep(0.8, 0.95, gr.a) * pow(max(dot(normalize(n + vec3(gr.x - 0.5, gr.y - 0.5, gr.x - gr.y) * 2.2), normalize(uSunW + v)), 0.0), 60.0) * 1.6;
          vec4 thr = ebSee(vec4(col, min(1.0, a) * (1.0 - 0.4 * uGrabAt.x * (1.0 - frost))), n, 0.35, vec3(0.46, 0.76, 0.96), 0.14);
          col = thr.rgb + vec3(0.19, 0.66, 0.97) * (cracks + edge * (0.54 + gr.g * 0.46));
          a = thr.a;
        #else
          float rip = noise(vWorld.xz * 2.6 + vec2(uTime * 1.7, -uTime * 1.3)) * 0.6 + noise(vWorld.xy * 5.0 - uTime * 2.2) * 0.4;
          col = mix(vec3(0.07, 0.38, 0.4), vec3(0.006, 0.11, 0.16), 0.25 + 0.75 * rip) * light;
          col = mix(col, sky, fres * ${f3(WATER_LOOK.mirror)});
          col += uSunCol * vec3(0.6, 1.0, 0.92) * thru * ${f3(WATER_LOOK.through)};
          #ifdef SMOOTH_N
          // round water: clear through the middle, a bright mirror at the rim
          a = uBody * ${f3(WATER_LOOK.clearMiddle)} + fres * 0.65;
          #else
          a = uBody + fres * 0.4;
          #endif
          // sunlight gathered by the ripples: a moving net of it in the clear water
          col += uSunCol * vec3(0.14, 0.31, 0.34) * ebCaustic(rq * 1.5, uTime * 1.6) * (0.35 + 0.65 * diffuse) * (1.0 - fres);
          float lace = r2.a * 0.55 + r1.a * 0.45;
          float foam = uFoam * (0.08 + 1.5 * smoothstep(0.42, 0.7, lace));
          #ifdef FOAM_V
            foam = max(foam, smoothstep(0.62, 0.92, vUv.y) * (0.45 + 0.75 * smoothstep(0.2, 0.6, lace)));
            // lace torn off the crest slides down the wave's face
            foam = max(foam, smoothstep(0.78 - 0.4 * vUv.y, 0.95 - 0.35 * vUv.y, lace) * 0.85);
          #endif
          // foam stays white in shade: lit, but never below the floor
          col = mix(col, vec3(0.97, 1.0, 1.0) * max(${f3(WATER_LOOK.foamFloor)}, min(1.0, shade)), foam);
          a = max(a, foam * 0.92);
          vec4 thr = ebSee(vec4(col, min(1.0, a) * (1.0 - 0.3 * uGrabAt.x * (1.0 - foam))), n, 0.45, vec3(0.26, 0.58, 0.66), 0.0);
          // Two moving ripple fields intersect in narrow turquoise threads.
          float thread = 1.0 - smoothstep(0.0, 0.09, abs(r1.g + r2.r - 1.0));
          col = thr.rgb + vec3(0.045, 0.42, 0.55) * (thread * (0.24 + fres) + fres * 0.42);
          a = thr.a;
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
  useGrab(m)
  return m
}

// A quick freeze followed by a slow thaw. The shader uses this for the ice edge.
const frostAlpha = (age: number): number => age < 0 ? 0 : Math.max(0, 1 - age / 3.2)

// Wet atlas: left half a splash-shaped wet patch, right half a streak (the jet's line), drawn along v.
function wetAtlas(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 256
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
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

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

/** A splinter of ice about 1 across: a slim crystal, one end long and keen, the other snapped off at a slant. */
function splinter(): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(0.42, 0.5, 0.9, 5, 1).toNonIndexed()
  const p = g.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    if (y > 0) p.setXYZ(i, x * 0.18 + 0.12, 1.25 + x * 0.5, z * 0.18)
    else p.setXYZ(i, x, -0.55 + z * 0.6, z * 0.7)
  }
  g.computeVertexNormals()
  return g
}

export class WaterVisuals {
  private tier: WaterTier = 'medium'
  private time = 0
  private readonly wetMarks: GroundDecals
  private readonly frost: GroundDecals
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
  private readonly shards = new VfxPool<Shard>(WATER.shards.high, () => ({
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, ax: 0, ay: 0, az: 0,
    spin: 0, angle: 0, size: 0, t: 0, floor: 0,
  }))
  private readonly m4 = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly ax = new THREE.Vector3()
  private readonly p = new THREE.Vector3()
  private readonly s = new THREE.Vector3()
  /** Counts for the test hook. */
  readonly made = { ribbons: 0, waves: 0, wet: 0, splashes: 0, shards: 0, gathers: 0 }

  constructor(
    scene: THREE.Scene,
    private readonly fx: FxBus,
    private readonly mist: FxBus,
    // open lagoon water (no wet marks there)
    private readonly wet: (x: number, z: number) => boolean,
  ) {
    const atlas = wetAtlas()
    this.frost = new GroundDecals(scene, 12, atlas, { frost: true, strength: 0.84, key: 'eb-frost' })
    this.wetMarks = new GroundDecals(scene, WATER.wet.max, atlas, {
      strength: 0.42,
      key: 'eb-wet',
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
    // ice shards: long eight-sided splinters, no two of a length (stretched when they are thrown)
    const most = Math.max(WATER.shards.low, WATER.shards.medium, WATER.shards.high)
    this.shardMesh = new THREE.InstancedMesh(splinter(), this.mats.ice, most)
    this.shardMesh.count = 0
    this.shardMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.shardMesh.frustumCulled = false
    this.shardMesh.renderOrder = 5
    scene.add(this.shardMesh)
  }

  setTier(tier: WaterTier): void {
    this.tier = tier
    this.wetMarks.setTier(tier)
    this.frost.setTier(tier)
    setGrabTier(tier)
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
    this.frost.clear()
    this.shardMesh.count = 0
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

  /** A wet streak `len` m long along heading `yaw` (the jet's line). */
  wetLine(x: number, z: number, len: number, yaw: number): void {
    if (!this.open(x, z)) return
    this.wetMarks.add(x, z, 0.75, 1, this.time, len, yaw)
    this.made.wet++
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
    if (y - ground < 2.5 && this.open(x, z)) this.frost.add(x, z, 2.6 * size, 0, this.time)
    const n = Math.min(WATER.shards[this.tier], Math.round(WATER.ice.shards * size * WATER.tierShare[this.tier]))
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2
      const sp = 2 + Math.random() * 4
      const sh = this.shards.acquire(WATER.shards[this.tier])
      sh.x = x
      sh.y = Math.max(y, ground + 0.15)
      sh.z = z
      sh.vx = Math.cos(a) * sp
      sh.vy = 2 + Math.random() * 4
      sh.vz = Math.sin(a) * sp
      sh.ax = Math.random() - 0.5
      sh.ay = Math.random() - 0.5
      sh.az = Math.random() - 0.5
      sh.spin = 6 + Math.random() * 10
      sh.angle = Math.random() * 6
      sh.size = 0.06 + Math.random() * 0.1
      sh.floor = ground
      sh.t = 0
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
        const step = w.tidal ? 2.1 : 1.6
        const n = Math.max(1, Math.round(len / step))
        for (let j = 0; j < n; j++) {
          const off = w.arc >= Math.PI * 2 - 1e-3 ? (j / n) * w.arc : ((j + 0.5) / n - 0.5) * w.arc * 0.9
          const head = w.facing + off
          this.wetAt(w.x + Math.sin(head) * (rad - 0.3), w.z + Math.cos(head) * (rad - 0.3), w.tidal ? 2.5 : 1.9)
        }
        w.wetNext += w.wetStep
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
    if (this.shards.length > 0 || this.shardMesh.count > 0) {
      for (let i = this.shards.length - 1; i >= 0; i--) {
        const s = this.shards.slots[i]
        s.t += dt
        if (s.t >= WATER.ice.shardLife) {
          this.shards.release(i)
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
      for (let i = 0; i < this.shards.length; i++) {
        const s = this.shards.slots[i]
        this.ax.set(s.ax, s.ay, s.az).normalize()
        this.q.setFromAxisAngle(this.ax, s.angle)
        this.p.set(s.x, s.y, s.z)
        const k = s.size * shardScale(s.t)
        this.s.set(k * 0.7, k * 1.6, k * 0.7)
        this.shardMesh.setMatrixAt(i, this.m4.compose(this.p, this.q, this.s))
      }
      this.shardMesh.instanceMatrix.needsUpdate = true
      this.shardMesh.count = this.shards.length
    }
    this.wetMarks.fade(time, wetAlpha)
    this.frost.fade(time, frostAlpha)
  }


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


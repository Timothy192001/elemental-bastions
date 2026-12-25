import { LOAD_SHED, thin } from './frame-budget.ts'
import { POWER } from './move-power.ts'
import * as THREE from 'three'
import { heightAt } from './terrain.ts'
import type { ElementId } from './elements.ts'
import { flameColor } from './fire-fx.ts'
import { plumes } from './plumes.ts'

const DEFAULT_POOL = 640
// a touch screen (a phone or tablet): smaller biggest particles, see syncScale
const COARSE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

/** Look plan Step 57: soft particles. Sprites fade where they meet the ground under them (their own ground height,
 *  every tier; no depth texture needed) and close to the lens. */
export const SOFT = {
  /** fade over this share of a sprite's size above its ground (at least `minFade` m) */
  ground: 0.45,
  minFade: 0.12,
  /** fade out sprites this close to the camera (m) */
  nearFrom: 0.35,
  nearTo: 1.1,
}

/** The ground fade (0..1) for a sprite pixel `above` m over its ground, sprite `diam` m across. */
export function groundFade(above: number, diam: number): number {
  const h = Math.max(SOFT.minFade, diam * SOFT.ground)
  const u = Math.max(0, Math.min(1, above / h))
  return u * u * (3 - 2 * u)
}
const DEFAULT_SIZE = 28

const MODE_OFF = 0
const MODE_EARTH_DUST = 1
const MODE_EARTH_CHIP = 2
const MODE_FIRE_EMBER = 3
const MODE_FIRE_FLASH = 4
const MODE_AIR_STREAK = 5
const MODE_WATER_UP = 6
const MODE_WATER_DOWN = 7
const MODE_HIT_SPARK = 8
const MODE_CRYSTAL_CHIP = 9
// MASTER_PLAN 6.1 (fire): a rising flame that goes white-yellow -> orange -> dark red; a bright spark
// that falls and bounces; an ember that falls with gravity and drifts; grey smoke (on a normal-blend bus).
const MODE_FLAME = 10
const MODE_SPARK = 11
const MODE_EMBER_FALL = 12
const MODE_SMOKE = 13
// Water (MASTER_PLAN 6.2)
/** Dust is the dry fines of the ground, not its grass: half way from `hex` to pale sand. */
const sandy = (hex: number): number => (((hex >> 1) & 0x7f7f7f) + ((0xc2b092 >> 1) & 0x7f7f7f))
/** Flames bigger than this (60 = one metre) are drawn as plume cards (plume-visuals.ts) where there are any. */
const CARD_FLAME = 11
const MODE_DROP = 14
const MODE_SPRAY = 15
const MODE_MIST = 16
const MODE_GLINT = 17
// Earth (MASTER_PLAN 6.3): brown-grey dust that rolls out low, slows and settles (normal-blend bus);
// grit: a small dark chip that falls and bounces (normal-blend bus, so it reads as solid).
const MODE_DUST = 18
const MODE_GRIT = 19
// Air (MASTER_PLAN 6.4): a leaf that flutters down, swaying (normal-blend bus).
const MODE_LEAF = 20
// carried round and round a middle, rising and drifting out: embers over a fire, what a whirlwind picks up
const MODE_SWIRL = 21

const _flame: [number, number, number] = [0, 0, 0]

export interface FxOptions {
  /** Particles in the pool (oldest reused first). */
  size?: number
  /** 'add' glows (fire, sparks, spray); 'normal' covers (smoke, dust that should darken). */
  blend?: 'add' | 'normal'
  /** fade out sprites this close to the camera (m, from .. to), if not `SOFT`'s: big puffs must not fill the lens */
  near?: readonly [number, number]
}

// The particle atlas (element look pass, 11 Dec): 4 x 3 cells of 64 px drawn once at load. Alpha is the
// shape; the colour channels carry detail and shading that the shader multiplies in.
//   0 soft round   1 / 2 billowing puffs (smoke, dust, mist)   3 flame tongue (tip up)
//   4 streak (sparks, wind; turned along the particle's screen motion)   5 rock chip   6 leaf   7 droplet
// and a third row: 8 / 9 flames that fork and tear   10 a curling wisp of smoke   11 an ember, hot in a dull halo
export const TILE = { soft: 0, puffA: 1, puffB: 2, flame: 3, streak: 4, chip: 5, leaf: 6, drop: 7, flameB: 8, flameC: 9, wisp: 10, ember: 11 } as const
const CELL = 64
const COLS = 4
const ROWS = 3

function hash2(x: number, y: number, s: number): number {
  const h = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453
  return h - Math.floor(h)
}
/** Smooth value noise, tileable over `per` cells. */
function vnoise(x: number, y: number, per: number, s: number): number {
  const xi = Math.floor(x), yi = Math.floor(y)
  const xf = x - xi, yf = y - yi
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf)
  const w = (a: number, b: number) => hash2(((a % per) + per) % per, ((b % per) + per) % per, s)
  const a = w(xi, yi), b = w(xi + 1, yi), c = w(xi, yi + 1), d = w(xi + 1, yi + 1)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}
function fbm(x: number, y: number, s: number, oct = 4): number {
  let sum = 0, amp = 0.5, f = 1, norm = 0
  for (let o = 0; o < oct; o++) {
    sum += vnoise(x * f, y * f, 64, s + o * 13) * amp
    norm += amp
    amp *= 0.5
    f *= 2
  }
  return sum / norm
}
const sstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** The value of one atlas cell at u, v in 0..1 (v up): [shade 0..1, alpha 0..1]. */
function atlasCell(tile: number, u: number, v: number, seed: number): [number, number] {
  const dx = u - 0.5, dy = v - 0.5
  const r = Math.sqrt(dx * dx + dy * dy) * 2
  switch (tile) {
    case TILE.soft: {
      const a = r >= 1 ? 0 : Math.pow(1 - r, 1.6)
      return [1, a]
    }
    case TILE.puffA:
    case TILE.puffB: {
      // lumpy billows: a few overlapping blobs plus noise eaten into the edge
      const n = fbm(u * 4, v * 4, seed + tile * 7)
      const lobes = fbm(u * 2.2 + 3, v * 2.2 + 1, seed + tile * 3, 2)
      const edge = 1 - r * (0.9 + (1 - lobes) * 0.55)
      // (the round window keeps the noise from reaching the cell's corners: no square puffs)
      const a = sstep(0.0, 0.45, edge + (n - 0.5) * 0.5) * sstep(1.0, 0.78, r)
      // shade: lit from above, darker in the folds
      const shade = 0.55 + 0.25 * n + 0.2 * sstep(-0.4, 0.5, dy)
      return [Math.min(1, shade), a]
    }
    case TILE.flame: {
      // a tongue: wide and round at the bottom, licking to a wavy tip
      const h = v
      const wob = (fbm(v * 3, u * 0.5, seed + 31, 3) - 0.5) * 0.35 * h
      const x = Math.abs(u - 0.5 - wob)
      const width = 0.4 * Math.pow(Math.max(0, 1 - h), 0.5) * sstep(0.0, 0.3, h + 0.1)
      const n = fbm(u * 5, v * 3 - seed, seed + 17, 3)
      const body = sstep(width + 0.06, width * 0.2, x + (n - 0.5) * 0.14)
      const a = body * sstep(0.02, 0.16, h) * (0.55 + 0.45 * n)
      const core = sstep(width * 0.9, 0, x) * sstep(0.85, 0.15, h)
      return [0.45 + 0.55 * core, a]
    }
    case TILE.streak: {
      // a thin line along +u, brightest at the head (u = 0.85), tapering back to the tail
      const along = u < 0.85 ? sstep(0.06, 0.85, u) : sstep(1, 0.85, u)
      const across = Math.exp(-(dy * dy) / 0.006)
      return [0.6 + 0.4 * along, along * across]
    }
    case TILE.chip: {
      // an angular stone: a random polygon, its top-left faces lit
      const ang = Math.atan2(dy, dx)
      const k = 7
      const sec = ((ang + Math.PI) / (Math.PI * 2)) * k
      const i0 = Math.floor(sec)
      const f = sec - i0
      const rad = (j: number) => 0.62 + 0.36 * hash2(j % k, 3, seed)
      const edge = rad(i0) * (1 - f) + rad(i0 + 1) * f
      const a = sstep(edge + 0.03, edge - 0.04, r)
      const facet = hash2(i0, 9, seed) * 0.3
      const n = fbm(u * 6, v * 6, seed + 5, 3)
      const shade = 0.45 + 0.35 * sstep(-0.5, 0.5, dy - dx * 0.6) + facet * 0.5 + (n - 0.5) * 0.25
      return [Math.min(1, Math.max(0, shade)), a]
    }
    case TILE.leaf: {
      // an almond leaf along the diagonal, a pale midrib
      const c = Math.SQRT1_2
      const lx = (dx + dy) * c, ly = (dy - dx) * c
      const half = 0.17 * Math.max(0, 1 - Math.pow(Math.abs(lx) / 0.42, 2))
      const a = sstep(half + 0.015, half - 0.015, Math.abs(ly)) * sstep(0.46, 0.4, Math.abs(lx))
      const rib = Math.exp(-(ly * ly) / 0.0003)
      const shade = 0.7 + 0.2 * sstep(-0.3, 0.3, ly) + rib * 0.25
      return [Math.min(1, shade), a]
    }
    case TILE.flameB:
    case TILE.flameC: {
      // two or three tongues out of one root, torn through where the air gets in
      const three = tile === TILE.flameC
      let a = 0, core = 0
      for (let i = 0; i < (three ? 3 : 2); i++) {
        const top = three ? [0.72, 0.97, 0.6][i] : [0.97, 0.7][i]
        const lean = three ? [-0.2, 0.05, 0.24][i] : [-0.09, 0.2][i]
        const h = v / top
        if (h >= 1) continue
        const mid = 0.5 + lean * h * h + (fbm(v * 4 + i * 5, 0.3, seed + 3, 3) - 0.5) * 0.3 * h
        const w = 0.2 * Math.pow(1 - h, 0.6) * (0.75 + 0.5 * sstep(0, 0.35, h)) + 0.012
        const d = Math.abs(u - mid) / w
        a = Math.max(a, sstep(1.05, 0.35, d))
        core = Math.max(core, sstep(0.8, 0, d) * sstep(0.95, 0.1, h))
      }
      const tear = sstep(0.3, 0.52, fbm(u * 5, v * 3.4, seed + 41, 4) + (0.42 - v) * 0.5)
      return [0.4 + 0.6 * core, a * tear * sstep(0.0, 0.14, v)]
    }
    case TILE.wisp: {
      // a thread of smoke that curls over on itself: a spiral arm with a frayed tail
      const ang = Math.atan2(dy, dx) / (Math.PI * 2)
      const n = fbm(u * 5, v * 5, seed + 9)
      const turn = r * 1.35 - ang + (n - 0.5) * 0.55
      const arm = Math.abs(turn - Math.round(turn)) * 2
      const a = sstep(0.95, 0.15, arm) * sstep(1, 0.6, r) * (0.35 + 0.65 * n)
      return [0.6 + 0.3 * n + 0.1 * sstep(-0.4, 0.4, dy), Math.min(1, a * 1.15)]
    }
    case TILE.ember: {
      const a = Math.pow(Math.max(0, 1 - r), 3) * 0.55 + sstep(0.34, 0.16, r)
      return [0.55 + 0.45 * sstep(0.4, 0.1, r), Math.min(1, a)]
    }
    default: {
      // droplet: a bead full of the sky upside down: dark over, bright under, and the sun's hard glint high on one side
      const a = sstep(0.8, 0.45, r) * 0.8
      const g = Math.exp(-((dx + 0.12) ** 2 + (dy - 0.14) ** 2) / 0.004)
      return [Math.min(1, 0.38 + 0.4 * sstep(0.15, -0.35, dy) + g), Math.min(1, a + g)]
    }
  }
}

function createAtlasTexture(): THREE.Texture {
  const w = CELL * COLS, h = CELL * ROWS
  const data = new Uint8Array(w * h * 4)
  for (let tile = 0; tile < COLS * ROWS; tile++) {
    const cx = (tile % COLS) * CELL
    // row 0 of the texture data is the bottom (v = 0): tiles 0..3 on the bottom row
    const cy = Math.floor(tile / COLS) * CELL
    for (let y = 0; y < CELL; y++) {
      for (let x = 0; x < CELL; x++) {
        const [shade, a] = atlasCell(tile, (x + 0.5) / CELL, (y + 0.5) / CELL, 1 + tile)
        const i = ((cy + y) * w + cx + x) * 4
        const sv = Math.round(Math.min(1, Math.max(0, shade)) * 255)
        data[i] = sv
        data[i + 1] = sv
        data[i + 2] = sv
        data[i + 3] = Math.round(Math.min(1, Math.max(0, a)) * 255)
      }
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat)
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.generateMipmaps = true
  tex.needsUpdate = true
  return tex
}

// Which atlas cell, and how fast it spins (radians a second), each particle kind takes.
const TILE_OF = new Uint8Array(32)
const SPIN_OF = new Float32Array(32)
{
  const set = (m: number, t: number, spin = 0) => { TILE_OF[m] = t; SPIN_OF[m] = spin }
  set(MODE_EARTH_DUST, TILE.puffA, 0.6)
  set(MODE_DUST, TILE.puffA, 0.5)
  set(MODE_SMOKE, TILE.puffA, 0.7)
  set(MODE_MIST, TILE.puffB, 0.3)
  set(MODE_SPRAY, TILE.puffB, 1.2)
  set(MODE_EARTH_CHIP, TILE.chip, 9)
  set(MODE_GRIT, TILE.chip, 12)
  set(MODE_CRYSTAL_CHIP, TILE.chip, 10)
  set(MODE_FLAME, TILE.flame, 0)
  set(MODE_FIRE_EMBER, TILE.streak)
  set(MODE_EMBER_FALL, TILE.ember)
  set(MODE_SPARK, TILE.streak)
  set(MODE_HIT_SPARK, TILE.streak)
  set(MODE_AIR_STREAK, TILE.streak)
  set(MODE_LEAF, TILE.leaf, 5)
  set(MODE_SWIRL, TILE.ember)
  set(MODE_DROP, TILE.drop)
  set(MODE_WATER_UP, TILE.drop)
  set(MODE_WATER_DOWN, TILE.drop)
}

export class FxBus {
  private readonly points: THREE.Points
  // Terrain height added to particle heights: set by the ground-level effects (cast, core hits),
  // zero for hit(), whose height is already a world height.
  private groundY = 0
  private readonly material: THREE.ShaderMaterial
  private readonly texture: THREE.Texture
  private readonly misc: Float32Array
  private readonly vel: Float32Array
  private readonly miscAttr: THREE.BufferAttribute
  private readonly velAttr: THREE.BufferAttribute
  private readonly rot: Float32Array
  private readonly spin: Float32Array

  private readonly positions: Float32Array
  private readonly colors: Float32Array
  private readonly sizes: Float32Array
  private readonly alphas: Float32Array

  private readonly posAttr: THREE.BufferAttribute
  private readonly colAttr: THREE.BufferAttribute
  private readonly sizeAttr: THREE.BufferAttribute
  private readonly alphaAttr: THREE.BufferAttribute

  private readonly vx: Float32Array
  private readonly vy: Float32Array
  private readonly vz: Float32Array
  private readonly life: Float32Array
  private readonly maxLife: Float32Array
  private readonly baseSize: Float32Array
  private readonly mode: Uint8Array
  private readonly phase: Float32Array
  private readonly dirX: Float32Array
  private readonly dirZ: Float32Array
  // Height each particle lands on (drops, chips): the ground under it when it was made.
  private readonly floor: Float32Array
  private readonly floorAttr: THREE.BufferAttribute
  private nextFloor: number | null = null

  private readonly scratchColor = new THREE.Color()
  private readonly sizeScratch = new THREE.Vector2()
  private cursor = 0
  /** what of a particle the frame budget still owes (frame-budget.ts `thin`) */
  private owed = 0
  private maxPt = 0
  private readonly n: number
  /** Live particles after the last update (budget checks). */
  live = 0

  constructor(scene: THREE.Scene, opts: FxOptions = {}) {
    const POOL_SIZE = opts.size ?? DEFAULT_POOL
    this.n = POOL_SIZE
    this.positions = new Float32Array(POOL_SIZE * 3)
    this.colors = new Float32Array(POOL_SIZE * 3)
    this.sizes = new Float32Array(POOL_SIZE)
    this.alphas = new Float32Array(POOL_SIZE)

    this.vx = new Float32Array(POOL_SIZE)
    this.vy = new Float32Array(POOL_SIZE)
    this.vz = new Float32Array(POOL_SIZE)
    this.life = new Float32Array(POOL_SIZE)
    this.maxLife = new Float32Array(POOL_SIZE).fill(1)
    this.baseSize = new Float32Array(POOL_SIZE).fill(DEFAULT_SIZE)
    this.mode = new Uint8Array(POOL_SIZE)
    this.phase = new Float32Array(POOL_SIZE)
    this.dirX = new Float32Array(POOL_SIZE)
    this.dirZ = new Float32Array(POOL_SIZE)
    this.floor = new Float32Array(POOL_SIZE)
    this.misc = new Float32Array(POOL_SIZE * 2)
    this.vel = new Float32Array(POOL_SIZE * 3)
    this.rot = new Float32Array(POOL_SIZE)
    this.spin = new Float32Array(POOL_SIZE)

    for (let i = 0; i < POOL_SIZE; i++) {
      this.positions[i * 3 + 1] = -9999
      this.colors[i * 3] = 1
      this.colors[i * 3 + 1] = 1
      this.colors[i * 3 + 2] = 1
      this.sizes[i] = 0
      this.alphas[i] = 0
    }

    const geometry = new THREE.BufferGeometry()
    this.posAttr = new THREE.BufferAttribute(this.positions, 3)
    this.posAttr.setUsage(THREE.DynamicDrawUsage)

    this.colAttr = new THREE.BufferAttribute(this.colors, 3)
    this.colAttr.setUsage(THREE.DynamicDrawUsage)

    this.sizeAttr = new THREE.BufferAttribute(this.sizes, 1)
    this.sizeAttr.setUsage(THREE.DynamicDrawUsage)

    this.alphaAttr = new THREE.BufferAttribute(this.alphas, 1)
    this.alphaAttr.setUsage(THREE.DynamicDrawUsage)

    geometry.setAttribute('position', this.posAttr)
    geometry.setAttribute('aColor', this.colAttr)
    geometry.setAttribute('aSize', this.sizeAttr)
    geometry.setAttribute('aAlpha', this.alphaAttr)
    // Step 57: each particle's own ground height, for the soft fade where it meets the ground
    this.floorAttr = new THREE.BufferAttribute(this.floor, 1)
    this.floorAttr.setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute('aFloor', this.floorAttr)
    this.miscAttr = new THREE.BufferAttribute(this.misc, 2)
    this.miscAttr.setUsage(THREE.DynamicDrawUsage)
    this.velAttr = new THREE.BufferAttribute(this.vel, 3)
    this.velAttr.setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute('aMisc', this.miscAttr)
    geometry.setAttribute('aVel', this.velAttr)
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 2, 0), 140)

    this.texture = createAtlasTexture()

    const lit = opts.blend === 'normal'
    const near = opts.near ?? [SOFT.nearFrom, SOFT.nearTo]
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: this.texture },
        uScale: { value: 12 },
        uMaxPt: { value: 96 },
        uAspect: { value: 1.6 },
      },
      defines: lit ? { FX_LIT: 1 } : {},
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aAlpha;
        attribute vec2 aMisc;
        attribute vec3 aVel;
        attribute float aFloor;
        uniform float uScale;
        uniform float uMaxPt;
        uniform float uAspect;
        varying vec3 vColor;
        varying float vAlpha;
        varying vec2 vTile;
        varying vec2 vRot;
        varying float vGain;
        varying float vAbove;
        varying float vDiam;
        varying float vUpY;
        void main() {
          vColor = aColor;
          float tile = aMisc.x;
          vTile = vec2(mod(tile, ${COLS}.0), floor(tile / ${COLS}.0));
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          float dist = max(1.0, -mvPosition.z);
          // Step 57: the sprite is about aSize/60 m across; its centre is vAbove m over its own ground; screen-up is
          // world-up by the view's tilt (vUpY); sprites right at the lens fade out
          vDiam = aSize / 60.0;
          vAbove = position.y - aFloor;
          vUpY = clamp(viewMatrix[1][1], 0.2, 1.0);
          vAlpha = aAlpha * smoothstep(${near[0].toFixed(2)}, ${near[1].toFixed(2)}, -mvPosition.z);
          // uScale = drawingBufferHeight*0.5/tan(fov/2)/60, already includes pixel ratio
          float px = (aSize * uScale) / dist;
          gl_Position = projectionMatrix * mvPosition;
          float ang = aMisc.y;
          bool streak = tile > ${TILE.streak}.5 - 1.0 && tile < ${TILE.streak}.5;
          bool flame = (tile > ${TILE.flame}.5 - 1.0 && tile < ${TILE.flame}.5) || (tile > ${TILE.flameB}.5 - 1.0 && tile < ${TILE.flameC}.5);
          bool ember = tile == ${TILE.ember}.0;
          if (streak || flame || ember) {
            // where the particle moves on screen
            vec4 ahead = projectionMatrix * (modelViewMatrix * vec4(position + aVel * 0.06, 1.0));
            vec2 d = (ahead.xy / ahead.w - gl_Position.xy / gl_Position.w) * vec2(uAspect, 1.0);
            float len = length(d);
            if (ember) {
              // Glowing coal at the front, a confined trail behind it.
              ang = len > 1e-5 ? atan(d.y, d.x) : 0.0;
              px *= 1.0 + clamp(len * 12.0, 0.0, 0.9);
            } else if (streak) {
              // a streak lies along its motion, longer the faster it goes
              ang = len > 1e-5 ? atan(d.y, d.x) : 0.0;
              px *= 1.0 + clamp(len * 18.0, 0.0, 2.2);
            } else {
              // a flame's tip trails behind it when it is thrown fast (the jet), stands up when it drifts
              vec2 up = vec2(0.0, 1.0);
              vec2 back = len > 1e-5 ? -d / len : up;
              vec2 dir = normalize(mix(up, back, clamp(len * 22.0, 0.0, 0.85)) + vec2(1e-4, 0.0));
              ang += atan(dir.y, dir.x) - 1.5707963;
              px *= 1.0 + clamp(len * 8.0, 0.0, 0.6);
            }
          }
          vRot = vec2(cos(ang), sin(ang));
          // a flame also hides what is behind it (see the blending below), so a stream of them stays orange, not white
          vGain = flame ? 1.0 : ember ? -1.0 : 0.0;
          gl_PointSize = clamp(px, 2.0, uMaxPt);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        varying vec3 vColor;
        varying float vAlpha;
        varying vec2 vTile;
        varying vec2 vRot;
        varying float vGain;
        varying float vAbove;
        varying float vDiam;
        varying float vUpY;
        void main() {
          // screen point coords with y up, turned back by the particle's angle
          vec2 c = vec2(gl_PointCoord.x - 0.5, 0.5 - gl_PointCoord.y);
          vec2 q = vec2(c.x * vRot.x + c.y * vRot.y, -c.x * vRot.y + c.y * vRot.x) + 0.5;
          if (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0) discard;
          if (vGain < -0.5) {
            q.y = (q.y - 0.5) * 1.55 + 0.5;
            q.x = q.x < 0.58 ? 0.5 + (q.x - 0.58) * 0.51 : q.x - 0.08;
          }
          vec2 uv = (vTile + clamp(q, 0.02, 0.98)) / vec2(${COLS}.0, ${ROWS}.0);
          vec4 tex = texture2D(uMap, uv);
          // Step 57: fade where this pixel of the sprite meets its ground (no hard line where a puff cuts the ground)
          float above = vAbove + c.y * vDiam * vUpY;
          float gh = max(${SOFT.minFade.toFixed(2)}, vDiam * ${SOFT.ground.toFixed(2)});
          float gu = clamp(above / gh, 0.0, 1.0);
          float a = tex.a * vAlpha * gu * gu * (3.0 - 2.0 * gu);
          if (a <= 0.004) discard;
          #ifdef FX_LIT
            // lit from above in screen space whatever the puff's turn: the sky side is brighter
            vec3 col = vColor * (0.35 + 0.65 * tex.rgb) * mix(0.57, 1.27, clamp(0.5 + c.y * 1.4, 0.0, 1.0));
          #else
            // glows: the bright core runs a little hotter towards white
            vec3 col = vColor * tex.rgb + vec3(0.12) * tex.r * tex.r * vColor.r;
            if (vGain < -0.5) {
              float hot = smoothstep(0.22, 0.55, q.x);
              gl_FragColor = vec4((col + vec3(1.12, 0.49, 0.085) * hot) * a * hot, 0.0);
              return;
            }
            // light is only added; a flame is laid over what is behind it, or on a sunlit meadow it is a pale smear
            // (hot down its middle, a shade further gone at its edges)
            vec3 burn = mix(vColor * vec3(1.05, 0.5, 0.16), vColor * vec3(1.68, 1.33, 1.04), smoothstep(0.62, 1.0, tex.r));
            gl_FragColor = vGain > 0.5 ? vec4(burn * a, a * 0.82) : vec4(col * a * a, 0.0);
            return;
          #endif
          gl_FragColor = vec4(col * a, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      // the shader writes colour already multiplied by alpha
      blending: lit ? THREE.NormalBlending : THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      premultipliedAlpha: lit,
    })

    this.points = new THREE.Points(geometry, this.material)
    this.points.frustumCulled = false
    this.points.renderOrder = opts.blend === 'normal' ? 3 : 4
    scene.add(this.points)
  }

  /** Keep point size readable at play-camera distance. Call once per frame. */
  /** Take another bus's screen scale (a bus with no renderer of its own, e.g. aftermath.ts). */
  copyScale(from: FxBus): void {
    const a = this.material.uniforms
    const b = from.material.uniforms
    a.uScale.value = b.uScale.value
    a.uAspect.value = b.uAspect.value
    a.uMaxPt.value = b.uMaxPt.value
  }

  syncScale(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera): void {
    renderer.getDrawingBufferSize(this.sizeScratch)
    const fov = (camera.fov * Math.PI) / 180
    this.material.uniforms.uScale.value =
      (this.sizeScratch.y * 0.5) / Math.tan(fov * 0.5) / 60
    this.material.uniforms.uAspect.value = camera.aspect
    if (this.maxPt === 0) {
      // the biggest point the device draws, and no bigger than a sixth of the screen's height (fill cost)
      const range = renderer.getContext().getParameter(renderer.getContext().ALIASED_POINT_SIZE_RANGE) as Float32Array | null
      this.maxPt = Math.max(64, Math.min(range ? range[1] : 96, 256))
    }
    // a phone pays for every covered pixel: its biggest particle is a ninth of the screen's height
    this.material.uniforms.uMaxPt.value = Math.max(64, Math.min(this.maxPt, (this.sizeScratch.y / (COARSE ? 9 : 6)) * LOAD_SHED.cover))
  }

  private allocIndex(): number {
    const idx = this.cursor
    this.cursor = (this.cursor + 1) % this.n
    return idx
  }

  private spawnOne(
    pMode: number,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    maxLife: number,
    size: number,
    hex: number,
    phase = 0,
    dirX = 0,
    dirZ = 1,
  ): void {
    if (LOAD_SHED.share < 1) {
      const t = thin(this.owed)
      this.owed = t.owed
      if (!t.make) return
      size *= LOAD_SHED.grow
    }
    this.points.visible = true
    const idx = this.allocIndex()
    const i3 = idx * 3

    this.scratchColor.setHex(hex)
    this.positions[i3] = x
    this.positions[i3 + 1] = y + this.groundY
    this.positions[i3 + 2] = z

    this.colors[i3] = this.scratchColor.r
    this.colors[i3 + 1] = this.scratchColor.g
    this.colors[i3 + 2] = this.scratchColor.b

    this.vx[idx] = vx
    this.vy[idx] = vy
    this.vz[idx] = vz
    this.life[idx] = maxLife
    this.maxLife[idx] = Math.max(0.01, maxLife)
    this.baseSize[idx] = size
    this.mode[idx] = pMode
    this.phase[idx] = phase
    this.floor[idx] = this.nextFloor ?? this.groundY
    this.dirX[idx] = dirX
    this.dirZ[idx] = dirZ

    this.sizes[idx] = size
    this.alphas[idx] = 0.85
    let tile = TILE_OF[pMode]
    if (tile === TILE.puffA && (idx & 1) === 1) tile = TILE.puffB
    if (pMode === MODE_SMOKE && idx % 3 === 0) tile = TILE.wisp
    const flame = tile === TILE.flame
    if (flame && idx % 3) tile = idx % 3 === 1 ? TILE.flameB : TILE.flameC
    this.misc[idx * 2] = tile
    // flames stand nearly upright and sway; everything else starts at any angle
    this.rot[idx] = flame ? (Math.random() - 0.5) * 0.5 : Math.random() * Math.PI * 2
    this.spin[idx] = SPIN_OF[pMode] * (Math.random() < 0.5 ? -1 : 1) * (0.6 + Math.random() * 0.8)
    this.misc[idx * 2 + 1] = this.rot[idx]
  }

  cast(kind: ElementId, x: number, z: number, yaw: number): void {
    // Ground-level effect: everything below is relative to the terrain here.
    this.groundY = heightAt(x, z)
    const fx = Math.sin(yaw)
    const fz = Math.cos(yaw)
    const rx = Math.cos(yaw)
    const rz = -Math.sin(yaw)

    if (kind === 'earth') {
      const cx = x + fx * 2.2
      const cz = z + fz * 2.2
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2 + (Math.random() - 0.5) * 0.35
        const spd = 1.4 + Math.random() * 2.8
        this.spawnOne(
          MODE_EARTH_DUST,
          cx + Math.cos(a) * 0.6,
          0.35 + Math.random() * 0.5,
          cz + Math.sin(a) * 0.6,
          Math.cos(a) * spd,
          1.2 + Math.random() * 2.2,
          Math.sin(a) * spd,
          0.42 + Math.random() * 0.22,
          34 + Math.random() * 18,
          i % 2 === 0 ? 0x9c8b68 : 0x6f7d4b,
          Math.random() * 6.28,
          fx,
          fz,
        )
      }
      for (let i = 0; i < 8; i++) {
        const spread = (Math.random() - 0.5) * 1.9
        const spd = 3.2 + Math.random() * 3.8
        const dx = fx + rx * spread
        const dz = fz + rz * spread
        const len = Math.hypot(dx, dz) || 1
        this.spawnOne(
          MODE_EARTH_CHIP,
          cx + rx * (Math.random() - 0.5) * 1.4,
          0.5 + Math.random() * 0.6,
          cz + rz * (Math.random() - 0.5) * 1.4,
          (dx / len) * spd,
          4.2 + Math.random() * 3.6,
          (dz / len) * spd,
          0.48 + Math.random() * 0.24,
          16 + Math.random() * 10,
          i % 2 === 0 ? 0x8dff78 : 0x6b5d45,
          Math.random() * 12,
          fx,
          fz,
        )
      }
      return
    }

    if (kind === 'fire') {
      for (let i = 0; i < 5; i++) {
        this.spawnOne(
          MODE_FIRE_FLASH,
          x + (Math.random() - 0.5) * 0.6,
          1.0 + Math.random() * 0.6,
          z + (Math.random() - 0.5) * 0.6,
          (Math.random() - 0.5) * 0.8,
          0.8 + Math.random() * 0.9,
          (Math.random() - 0.5) * 0.8,
          0.18 + Math.random() * 0.08,
          56 + Math.random() * 22,
          i === 0 ? 0xfff0b8 : 0xff7a3c,
          Math.random() * 6.28,
          fx,
          fz,
        )
      }
      for (let i = 0; i < 22; i++) {
        const a = Math.random() * Math.PI * 2
        const r = Math.random() * 2.2
        const spd = 1.1 + Math.random() * 2.4
        this.spawnOne(
          MODE_FIRE_EMBER,
          x + Math.cos(a) * r,
          0.3 + Math.random() * 1.1,
          z + Math.sin(a) * r,
          Math.cos(a) * spd,
          3.2 + Math.random() * 4.2,
          Math.sin(a) * spd,
          0.5 + Math.random() * 0.35,
          14 + Math.random() * 12,
          i % 3 === 0 ? 0xffc857 : i % 2 === 0 ? 0xff7a3c : 0xff4518,
          Math.random() * 6.28,
          fx,
          fz,
        )
      }
      return
    }

    if (kind === 'air') {
      const count = 24
      for (let i = 0; i < count; i++) {
        const t = i / count
        const angle = t * Math.PI * 4.5
        const radius = 0.45 + t * 1.35
        const forwardSpeed = 10.5 + Math.random() * 5.0
        const swirlSpeed = 4.2 + t * 2.5
        const sx = x + fx * (0.6 + t * 2.6) + rx * Math.cos(angle) * radius
        const sy = 0.65 + Math.sin(angle) * radius * 0.65 + 0.55
        const sz = z + fz * (0.6 + t * 2.6) + rz * Math.cos(angle) * radius
        const tangX = -rx * Math.sin(angle) * swirlSpeed
        const tangY = Math.cos(angle) * swirlSpeed * 0.6
        const tangZ = -rz * Math.sin(angle) * swirlSpeed

        this.spawnOne(
          MODE_AIR_STREAK,
          sx,
          sy,
          sz,
          fx * forwardSpeed + tangX,
          tangY + 0.8,
          fz * forwardSpeed + tangZ,
          0.34 + Math.random() * 0.16,
          18 + Math.random() * 10,
          i % 2 === 0 ? 0xf3f7fb : 0xbbe6ff,
          angle,
          fx,
          fz,
        )
      }
      return
    }

    for (let i = 0; i < 24; i++) {
      const a = Math.random() * Math.PI * 2
      const radial = 0.6 + Math.random() * 2.6
      const upSpeed = 6.5 + Math.random() * 4.2
      const outSpeed = radial * 1.35
      this.spawnOne(
        MODE_WATER_UP,
        x + Math.cos(a) * 0.7,
        0.35 + Math.random() * 0.4,
        z + Math.sin(a) * 0.7,
        Math.cos(a) * outSpeed,
        upSpeed,
        Math.sin(a) * outSpeed,
        0.65 + Math.random() * 0.25,
        16 + Math.random() * 11,
        i % 3 === 0 ? 0xd8f7ff : i % 2 === 0 ? 0x8ee7ff : 0x2b95e8,
        Math.random() * 6.28,
        fx,
        fz,
      )
    }
  }

  /** One bend-flight trail particle at a world position: jet flame, wind wake, spray or dust. */
  trail(kind: ElementId, x: number, y: number, z: number, vx: number, vy: number, vz: number): void {
    this.groundY = 0
    const r = () => Math.random() - 0.5
    const ph = Math.random() * 6.28
    if (kind === 'fire') {
      const flash = Math.random() < 0.7
      this.spawnOne(flash ? MODE_FIRE_FLASH : MODE_FIRE_EMBER, x, y, z, vx + r(), vy + r(), vz + r(),
        flash ? 0.14 + Math.random() * 0.12 : 0.4, flash ? 18 + Math.random() * 14 : 9, Math.random() < 0.35 ? 0xfff0b0 : 0xff6418, ph)
    } else if (kind === 'air') {
      const l = Math.hypot(vx, vz) || 1
      this.spawnOne(MODE_AIR_STREAK, x, y, z, vx, vy, vz, 0.32 + Math.random() * 0.2, 9 + Math.random() * 6, 0xeef8ff, ph, vx / l, vz / l)
    } else if (kind === 'water') {
      this.spawnOne(MODE_WATER_UP, x, y, z, vx + r() * 2, vy, vz + r() * 2, 0.5, 9 + Math.random() * 6, Math.random() < 0.5 ? 0xd8f2ff : 0x58b8ff, ph)
    } else {
      this.spawnOne(MODE_EARTH_DUST, x, y, z, vx + r(), vy, vz + r(), 0.6 + Math.random() * 0.3, 22 + Math.random() * 12, 0x9a8064, ph)
    }
  }

  // ---- Bend-flight extras (MASTER_PLAN 2.7). Positions are world positions; `ground` is the
  // terrain height under the particle, where drops and chips land. ----

  /** A fire ember dropping away below a jet. */
  ember(x: number, y: number, z: number, ground: number, vx: number, vz: number): void {
    this.groundY = 0
    this.nextFloor = ground
    this.spawnOne(MODE_FIRE_EMBER, x, y, z, vx, -1.6 - Math.random() * 1.6, vz, 0.7 + Math.random() * 0.5, 5 + Math.random() * 4,
      Math.random() < 0.4 ? 0xffc060 : 0xff5a14, Math.random() * 6.28)
    this.nextFloor = null
  }

  /** Heat haze behind a jet: a large, very dim warm glow that swells and fades (a soft shimmer, not a flame). */
  haze(x: number, y: number, z: number, vx: number, vy: number, vz: number): void {
    this.groundY = 0
    this.spawnOne(MODE_FIRE_FLASH, x, y, z, vx, vy, vz, 0.35 + Math.random() * 0.2, 46 + Math.random() * 24, 0x3a1c08, Math.random() * 6.28)
  }

  /** A water drop falling from a spout or a flyer; it lands on `ground`. */
  drop(x: number, y: number, z: number, ground: number, vx: number, vz: number): void {
    this.groundY = 0
    this.nextFloor = ground
    this.spawnOne(MODE_WATER_UP, x, y, z, vx, 0.2 + Math.random() * 0.8, vz, 1.4, 5 + Math.random() * 4, Math.random() < 0.5 ? 0xd8f2ff : 0x6cc4ff, Math.random() * 6.28)
    this.nextFloor = null
  }

  /** A small rain-like splash on the ground. */
  splash(x: number, z: number, ground: number): void {
    this.groundY = 0
    this.nextFloor = ground
    for (let i = 0; i < 4; i++) {
      const a = Math.random() * Math.PI * 2
      const out = 0.5 + Math.random() * 0.8
      this.spawnOne(MODE_WATER_UP, x, ground + 0.05, z, Math.cos(a) * out, 1.2 + Math.random() * 1.4, Math.sin(a) * out, 0.35, 4 + Math.random() * 3, i % 2 ? 0xe8faff : 0x8fd8ff, Math.random() * 6.28)
    }
    this.nextFloor = null
  }

  /** A pebble crumbling off the bottom of a flying rock slab; it bounces on `ground`. */
  pebble(x: number, y: number, z: number, ground: number, vx: number, vz: number): void {
    this.groundY = 0
    this.nextFloor = ground
    this.spawnOne(MODE_EARTH_CHIP, x, y, z, vx + (Math.random() - 0.5), -0.3 - Math.random(), vz + (Math.random() - 0.5), 0.9 + Math.random() * 0.5, 5 + Math.random() * 4,
      Math.random() < 0.5 ? 0x6e5a44 : 0x8a7458, Math.random() * 6.28)
    this.nextFloor = null
  }

  /** A leaf caught in a glider's wake: tumbles along with the swirl of the air. */
  leaf(x: number, y: number, z: number, vx: number, vy: number, vz: number): void {
    this.groundY = 0
    const l = Math.hypot(vx, vz) || 1
    const c = [0xb8481c, 0xd88a2a, 0xc9a24e, 0x8a3a18][Math.floor(Math.random() * 4)]
    this.spawnOne(MODE_AIR_STREAK, x, y, z, vx, vy, vz, 0.8 + Math.random() * 0.5, 7 + Math.random() * 4, c, Math.random() * 6.28, vx / l, vz / l)
  }

  /** A rock slab breaking up when a rock ride ends: chips and a puff of dust. */
  crumble(x: number, y: number, z: number, ground: number): void {
    this.groundY = 0
    this.nextFloor = ground
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2
      const out = 1 + Math.random() * 2.5
      this.spawnOne(MODE_EARTH_CHIP, x, y, z, Math.cos(a) * out, 1 + Math.random() * 3, Math.sin(a) * out, 0.8 + Math.random() * 0.5, 7 + Math.random() * 6,
        i % 2 ? 0x6e5a44 : 0x8a7458, Math.random() * 6.28)
    }
    for (let i = 0; i < 8; i++) {
      const a = Math.random() * Math.PI * 2
      this.spawnOne(MODE_EARTH_DUST, x, y, z, Math.cos(a) * 1.5, 0.4, Math.sin(a) * 1.5, 0.7 + Math.random() * 0.3, 24 + Math.random() * 12, 0x9a8064, Math.random() * 6.28, Math.cos(a), Math.sin(a))
    }
    this.nextFloor = null
  }

  /** A parry (MASTER_PLAN 2.6): a bright burst of sparks where the blades meet, a white flash at the
   *  centre and a few slower embers in the element's colour. */
  parry(x: number, y: number, z: number, color: number): void {
    this.groundY = 0
    for (let i = 0; i < 4; i++) {
      this.spawnOne(MODE_HIT_SPARK, x, y, z, (Math.random() - 0.5) * 0.6, 0.4, (Math.random() - 0.5) * 0.6, 0.1 + i * 0.03, 46 - i * 6, 0xffffff, Math.random() * 6.28)
    }
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2
      const pitch = (Math.random() - 0.3) * 1.4
      const spd = 5 + Math.random() * 7
      this.spawnOne(MODE_HIT_SPARK, x, y, z, Math.cos(a) * Math.cos(pitch) * spd, Math.sin(pitch) * spd + 1.5, Math.sin(a) * Math.cos(pitch) * spd,
        0.16 + Math.random() * 0.14, 10 + Math.random() * 8, i % 3 === 0 ? 0xffffff : i % 3 === 1 ? 0xffe08a : color, Math.random() * 6.28)
    }
    for (let i = 0; i < 8; i++) {
      const a = Math.random() * Math.PI * 2
      this.spawnOne(MODE_HIT_SPARK, x, y, z, Math.cos(a) * 2, 1 + Math.random() * 2, Math.sin(a) * 2, 0.45 + Math.random() * 0.2, 9 + Math.random() * 5, color, Math.random() * 6.28)
    }
  }

  /** A landing (MASTER_PLAN 2.4): a low ring of dust kicked out from the feet, or a splash in water.
   *  strength 0..1 (how hard the landing was). */
  land(x: number, z: number, strength: number, water: boolean): void {
    this.groundY = heightAt(x, z)
    const k = Math.max(0, Math.min(1, strength))
    if (water) {
      const n = Math.round(14 + 22 * k)
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.4
        const out = 1.2 + Math.random() * 1.8 * (0.5 + k)
        this.spawnOne(MODE_WATER_UP, x + Math.cos(a) * 0.35, 0.08, z + Math.sin(a) * 0.35, Math.cos(a) * out, 2.8 + Math.random() * 3.8 * (0.4 + k), Math.sin(a) * out,
          0.5 + Math.random() * 0.3, 15 + Math.random() * 12, i % 3 === 0 ? 0xe8faff : i % 2 === 0 ? 0x9fe6ff : 0x3aa0e8, Math.random() * 6.28)
      }
      return
    }
    const n = Math.round(6 + 14 * k)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.5
      const out = 1.0 + Math.random() * 1.6 * (0.4 + k)
      this.spawnOne(MODE_EARTH_DUST, x + Math.cos(a) * 0.3, 0.06 + Math.random() * 0.1, z + Math.sin(a) * 0.3, Math.cos(a) * out, 0.3 + Math.random() * 0.8 * k, Math.sin(a) * out,
        0.5 + Math.random() * 0.35, 18 + Math.random() * 14 * (0.5 + k), i % 2 === 0 ? 0xa08a6c : 0x857256, Math.random() * 6.28, Math.cos(a), Math.sin(a))
    }
  }

  hit(x: number, y: number, z: number, color: number): void {
    this.groundY = 0
    const count = 9
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.5
      const pitch = (Math.random() - 0.25) * 1.2
      const spd = 2.8 + Math.random() * 3.6
      this.spawnOne(
        MODE_HIT_SPARK,
        x,
        y,
        z,
        Math.cos(a) * Math.cos(pitch) * spd,
        Math.abs(Math.sin(pitch)) * spd + 1.4,
        Math.sin(a) * Math.cos(pitch) * spd,
        0.18 + Math.random() * 0.1,
        14 + Math.random() * 8,
        i === 0 ? 0xffffff : color,
        Math.random() * 6.28,
      )
    }
  }

  coreHit(x: number, z: number, color: number): void {
    // Ground-level effect: everything below is relative to the terrain here.
    this.groundY = heightAt(x, z)
    const count = 14
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2
      const spd = 2.4 + Math.random() * 4.2
      this.spawnOne(
        MODE_CRYSTAL_CHIP,
        x + (Math.random() - 0.5) * 0.8,
        1.6 + Math.random() * 1.4,
        z + (Math.random() - 0.5) * 0.8,
        Math.cos(a) * spd,
        3.2 + Math.random() * 3.8,
        Math.sin(a) * spd,
        0.38 + Math.random() * 0.18,
        18 + Math.random() * 10,
        i % 3 === 0 ? 0xffffff : color,
        Math.random() * 6.28,
      )
    }
  }

  coreShatter(x: number, z: number, color: number): void {
    // Ground-level effect: everything below is relative to the terrain here.
    this.groundY = heightAt(x, z)
    const count = 42
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.25
      const spd = 3.5 + Math.random() * 7.5
      this.spawnOne(
        MODE_CRYSTAL_CHIP,
        x + (Math.random() - 0.5) * 1.4,
        1.0 + Math.random() * 2.6,
        z + (Math.random() - 0.5) * 1.4,
        Math.cos(a) * spd,
        4.5 + Math.random() * 6.5,
        Math.sin(a) * spd,
        0.65 + Math.random() * 0.4,
        24 + Math.random() * 18,
        i % 4 === 0 ? 0xffffff : i % 2 === 0 ? color : 0xdff8ff,
        Math.random() * 6.28,
      )
    }
  }

  // ---- Fire (MASTER_PLAN 6.1). World positions; `floor` is the ground height where it lands. ----

  /** One tongue of flame: starts white-yellow, burns orange, ends dark red. `start` (0..1) begins it
   *  further down the colour ramp (0.3 = already orange: thin flames away from the hot core). */
  flame(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, start = 0): void {
    // (a flame of any size is a torn, living card; the smallest licks stay points)
    const p = size > CARD_FLAME ? plumes() : null
    if (p) return p.flame(x, y, z, vx, vy, vz, life * 1.25, (size * POWER.fire.size) / 60 * 1.7, Math.min(y, heightAt(x, z)), 1.7, 2, 1 - start * 0.4)
    this.groundY = 0
    // dirX holds the ramp start for flames (they have no travel direction)
    this.spawnOne(MODE_FLAME, x, y, z, vx, vy, vz, life, size * POWER.fire.size, 0xfff0c0, Math.random() * 6.28, start, 0)
  }

  /** A flame thrown hard (the flamethrower): keeps most of its speed and rises less, so the stream reaches. */
  jet(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, start = 0): void {
    const p = size > CARD_FLAME ? plumes() : null
    if (p) return p.flame(x, y, z, vx, vy, vz, life * 1.15, (size * POWER.fire.size) / 60 * 1.6, Math.min(y, heightAt(x, z)), 2.1, 1.2, 1 - start * 0.4)
    this.groundY = 0
    this.spawnOne(MODE_FLAME, x, y, z, vx, vy, vz, life, size * POWER.fire.size, 0xfff0c0, Math.random() * 6.28, start, 1)
  }

  /** A bright spark that falls and bounces on the ground (`hex`: not a warm one). */
  spark(x: number, y: number, z: number, vx: number, vy: number, vz: number, floor: number, hex?: number): void {
    this.groundY = 0
    this.nextFloor = floor
    this.spawnOne(MODE_SPARK, x, y, z, vx, vy, vz, 0.35 + Math.random() * 0.35, 4.5 + Math.random() * 3.5, hex ?? (Math.random() < 0.5 ? 0xfff4d0 : 0xffc050))
    this.nextFloor = null
  }

  /** Something carried round (cx, cz) from where it is, `spin` rad/s, drifting out at `out` m/s and rising at `rise`:
   *  an ember (glowing bus), or grit, dust or a leaf in a whirlwind (normal bus). */
  swirl(what: 'ember' | 'grit' | 'dust' | 'leaf', x: number, y: number, z: number, cx: number, cz: number, spin: number, out: number, rise: number, life: number, size: number, hex?: number): void {
    const p = what === 'dust' ? plumes() : null
    if (p) {
      // (a billow is slow to turn: it is let go along the round, and spreads)
      const dx = x - cx, dz = z - cz
      return p.smoke(x, y, z, dz * spin * 0.6 + dx * out, rise, -dx * spin * 0.6 + dz * out, life * 1.3, (size / 60) * 3, Math.min(y, heightAt(x, z)), hex ?? 0xb8ab94, 0.34, 0.2)
    }
    this.groundY = 0
    const c = hex ?? (Math.random() < 0.4 ? 0xffb040 : 0xff5a14)
    this.spawnOne(MODE_SWIRL, x, y, z, spin, rise, out, life, size, c, Math.random() * 6.28, cx, cz)
    const i = (this.cursor + this.n - 1) % this.n
    this.misc[i * 2] = what === 'ember' ? TILE.ember : what === 'grit' ? TILE.chip : what === 'leaf' ? TILE.leaf : TILE.puffA
    this.spin[i] = what === 'ember' ? 0 : what === 'dust' ? 0.8 : 7
    // dust swells as it goes and is thinner than what is solid
    this.floor[i] = y - 1
    this.phase[i] = what === 'dust' ? -1 : Math.random() * 6.28
  }

  /** An ember that falls with gravity and drifts, glowing out where it lands. */
  emberFall(x: number, y: number, z: number, vx: number, vy: number, vz: number, floor: number): void {
    this.groundY = 0
    this.nextFloor = floor
    this.spawnOne(MODE_EMBER_FALL, x, y, z, vx, vy, vz, 0.8 + Math.random() * 1.1, 5.5 + Math.random() * 4.5,
      Math.random() < 0.35 ? 0xffb040 : 0xff5a14, Math.random() * 6.28)
    this.nextFloor = null
  }

  /** A puff of smoke (use on a normal-blend bus); `shade` 0 = dark soot, 1 = pale grey. */
  smoke(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, shade = 0.4): void {
    const p = plumes()
    // (`size` is in the particles' own units, 60 to the metre)
    if (p) return p.smoke(x, y, z, vx, vy, vz, life * 1.25, (size / 60) * 2.3, Math.min(y, heightAt(x, z)), shade < 0.3 ? 0x6a5f57 : 0x8a817a, 0.5 - shade * 0.25, 0.9)
    this.groundY = 0
    const g = Math.round(40 + shade * 110)
    this.spawnOne(MODE_SMOKE, x, y, z, vx, vy, vz, life, size, (g << 16) | (g << 8) | Math.round(g * 0.96))
  }

  // ---- Water (MASTER_PLAN 6.2). World positions; `floor` is the ground height where it lands. ----

  /** A drop of water: falls with gravity and bursts into a tiny splash where it lands. */
  droplet(x: number, y: number, z: number, vx: number, vy: number, vz: number, floor: number, size = 4 + Math.random() * 3, life = 2.5): void {
    this.groundY = 0
    this.nextFloor = floor
    this.spawnOne(MODE_DROP, x, y, z, vx, vy, vz, life, size * POWER.water.size * 0.7, Math.random() < 0.5 ? 0xffffff : 0xb9dbe2, Math.random() * 6.28)
    this.nextFloor = null
  }

  /** Fine spray: fast at first, slowed by the air, spreading and fading (white-blue). */
  spray(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number): void {
    this.groundY = 0
    this.spawnOne(MODE_SPRAY, x, y, z, vx, vy, vz, life, size * POWER.water.size, Math.random() < 0.5 ? 0xf2fcff : 0xb8e8f4, Math.random() * 6.28)
  }

  /** A drift of mist (use on a normal-blend bus): pale, hangs in the air, spreads and thins. */
  mist(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number): void {
    const p = plumes()
    if (p) return p.smoke(x, y, z, vx, vy, vz, life * 1.2, (size / 60) * 2.6, Math.min(y, heightAt(x, z)), 0xbce4f8, 0.115, 0.18)
    this.groundY = 0
    this.spawnOne(MODE_MIST, x, y, z, vx, vy, vz, life, size, 0xb4def2)
  }

  // ---- Earth (MASTER_PLAN 6.3). Use on the normal-blend bus. ----

  /** Dust that rolls out low along the ground, slows, sinks and settles. `hex` brown-grey. */
  dust(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, hex = 0x8a7a66, floor = y - 0.3): void {
    const p = plumes()
    if (p) return p.smoke(x, y, z, vx, vy, vz, life * 1.2, (size / 60) * POWER.earth.size * 2, floor, sandy(hex), 0.43, 0.14)
    this.groundY = 0
    this.nextFloor = floor
    this.spawnOne(MODE_DUST, x, y, z, vx, vy, vz, life, size * POWER.earth.size, hex, Math.random() * 6.28)
    this.nextFloor = null
  }

  /** A small chip of rock or dirt that falls and bounces on `floor`. */
  grit(x: number, y: number, z: number, vx: number, vy: number, vz: number, floor: number, hex?: number): void {
    this.groundY = 0
    this.nextFloor = floor
    const c = hex ?? [0x4a3e32, 0x6b5a48, 0x7d6d5a][Math.floor(Math.random() * 3)]
    this.spawnOne(MODE_GRIT, x, y, z, vx, vy, vz, 0.9 + Math.random() * 0.7, (3 + Math.random() * 3) * POWER.earth.size, c, Math.random() * 6.28)
    this.nextFloor = null
  }

  /** A leaf blown by the wind: carried along, then fluttering down, swaying, and lying on `floor`. */
  leafFall(x: number, y: number, z: number, vx: number, vy: number, vz: number, floor: number, hex: number): void {
    this.groundY = 0
    this.nextFloor = floor
    this.spawnOne(MODE_LEAF, x, y, z, vx, vy, vz, 1.6 + Math.random() * 1.2, (4.5 + Math.random() * 3) * POWER.air.size, hex, Math.random() * 6.28)
    this.nextFloor = null
  }

  /** A short bright twinkle (light catching ice). */
  glint(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number): void {
    this.groundY = 0
    this.spawnOne(MODE_GLINT, x, y, z, vx, vy, vz, life, size, 0xffffff, Math.random() * 6.28)
  }

  update(dt: number): void {
    if (dt <= 0) return
    const step = Math.min(dt, 0.05)
    let anyActive = false
    let live = 0

    for (let i = 0; i < this.n; i++) {
      const m = this.mode[i]
      if (m === MODE_OFF) continue
      anyActive = true

      const rem = this.life[i] - step
      this.life[i] = rem
      const i3 = i * 3

      if (rem <= 0) {
        this.mode[i] = MODE_OFF
        this.life[i] = 0
        this.positions[i3 + 1] = -9999
        this.sizes[i] = 0
        this.alphas[i] = 0
        continue
      }

      live++
      const maxL = this.maxLife[i]
      const ageNorm = 1 - rem / maxL
      const fade = Math.min(1, rem / (maxL * 0.35))
      const baseSz = this.baseSize[i]

      let px = this.positions[i3]
      let py = this.positions[i3 + 1]
      let pz = this.positions[i3 + 2]

      if (m === MODE_EARTH_DUST) {
        this.vx[i] *= 0.92
        this.vz[i] *= 0.92
        this.vy[i] = Math.max(0.2, this.vy[i] * 0.94)
        px += this.vx[i] * step
        py += this.vy[i] * step
        pz += this.vz[i] * step
        this.sizes[i] = baseSz * (0.8 + ageNorm * 1.3)
        this.alphas[i] = fade * 0.4
      } else if (m === MODE_EARTH_CHIP) {
        this.vy[i] -= 14.5 * step
        px += this.vx[i] * step
        py += this.vy[i] * step
        pz += this.vz[i] * step
        if (py < this.floor[i] + 0.1) {
          py = this.floor[i] + 0.1
          this.vy[i] = Math.abs(this.vy[i]) * 0.35
          this.vx[i] *= 0.65
          this.vz[i] *= 0.65
        }
        this.phase[i] += step * 18
        this.sizes[i] = baseSz * (0.78 + 0.22 * Math.cos(this.phase[i]))
        this.alphas[i] = fade * 0.85
      } else if (m === MODE_FIRE_EMBER) {
        this.phase[i] += step * 9
        px += (this.vx[i] + Math.cos(this.phase[i]) * 1.1) * step
        py += this.vy[i] * step
        pz += (this.vz[i] + Math.sin(this.phase[i]) * 1.1) * step
        this.sizes[i] = baseSz * (1.0 - ageNorm * 0.55)
        this.alphas[i] = fade * 0.9
      } else if (m === MODE_FIRE_FLASH) {
        px += this.vx[i] * step
        py += this.vy[i] * step
        pz += this.vz[i] * step
        const pulse = ageNorm < 0.25 ? ageNorm / 0.25 : 1 - (ageNorm - 0.25) / 0.75
        this.sizes[i] = baseSz * (0.6 + pulse * 0.8)
        this.alphas[i] = Math.max(0, pulse) * 0.95
      } else if (m === MODE_AIR_STREAK) {
        this.phase[i] += step * 14
        const swirl = Math.cos(this.phase[i]) * 2.6
        const perpX = -this.dirZ[i] * swirl
        const perpZ = this.dirX[i] * swirl
        px += (this.vx[i] + perpX) * step
        py += (this.vy[i] + Math.sin(this.phase[i]) * 1.4) * step
        pz += (this.vz[i] + perpZ) * step
        this.sizes[i] = baseSz * (1.24 - ageNorm * 0.47)
        this.alphas[i] = fade * 0.89
      } else if (m === MODE_WATER_UP) {
        this.vy[i] -= 18.0 * step
        px += this.vx[i] * step
        py += this.vy[i] * step
        pz += this.vz[i] * step
        this.sizes[i] = baseSz * (0.9 + ageNorm * 0.25)
        this.alphas[i] = Math.min(1, fade * 0.9)
        if (this.vy[i] <= 0) {
          this.mode[i] = MODE_WATER_DOWN
          this.vx[i] *= 0.45
          this.vz[i] *= 0.45
        }
      } else if (m === MODE_WATER_DOWN) {
        this.vy[i] = Math.max(-16.0, this.vy[i] - 22.0 * step)
        px += this.vx[i] * step
        py += this.vy[i] * step
        pz += this.vz[i] * step
        if (py <= this.floor[i] + 0.06) {
          py = this.floor[i] + 0.06
          this.vy[i] = 0
          this.vx[i] *= 0.5
          this.vz[i] *= 0.5
          this.life[i] = Math.min(this.life[i], step * 2)
        }
        this.sizes[i] = baseSz * 0.85
        this.alphas[i] = fade * 0.85
      } else if (m === MODE_HIT_SPARK) {
        this.vy[i] -= 11.0 * step
        px += this.vx[i] * step
        py += this.vy[i] * step
        pz += this.vz[i] * step
        this.sizes[i] = baseSz * (1.0 - ageNorm * 0.5)
        this.alphas[i] = fade * 0.95
      } else if (m === MODE_CRYSTAL_CHIP) {
        this.vy[i] -= 15.5 * step
        px += this.vx[i] * step
        py += this.vy[i] * step
        pz += this.vz[i] * step
        if (py < this.floor[i] + 0.12) {
          py = this.floor[i] + 0.12
          this.vy[i] = Math.abs(this.vy[i]) * 0.3
          this.vx[i] *= 0.6
          this.vz[i] *= 0.6
        }
        this.phase[i] += step * 22
        this.sizes[i] = baseSz * (0.7 + 0.3 * Math.abs(Math.sin(this.phase[i])))
        this.alphas[i] = fade * 0.92
      } else if (m === MODE_SWIRL) {
        // (vx: turn, vz: outward speed, dirX / dirZ: the middle it goes round)
        const ox = px - this.dirX[i], oz = pz - this.dirZ[i]
        const r0 = Math.hypot(ox, oz) || 0.01
        const r1 = r0 + this.vz[i] * step
        const c = Math.cos(this.vx[i] * step), s = Math.sin(this.vx[i] * step)
        px = this.dirX[i] + ((ox * c + oz * s) * r1) / r0
        pz = this.dirZ[i] + ((oz * c - ox * s) * r1) / r0
        py += this.vy[i] * step
        const dust = this.phase[i] < 0
        if (!dust) this.phase[i] += step * 15
        this.sizes[i] = baseSz * (dust ? 0.8 + ageNorm * 1.2 : 1 - ageNorm * 0.4)
        this.alphas[i] = fade * Math.min(1, ageNorm * 10) * (dust ? 0.4 : 0.8 + 0.2 * Math.sin(this.phase[i]))
      } else if (m === MODE_FLAME) {
        // rises and slows, licking side to side; colour runs down the flame ramp (fire-fx.ts)
        this.phase[i] += step * 11
        // dirZ marks a jet (the flamethrower): much less drag and rise
        const jet = this.dirZ[i] > 0.5
        const drag = jet ? 0.985 : 0.9
        this.vx[i] *= drag
        this.vz[i] *= drag
        this.vy[i] = this.vy[i] * (jet ? 0.97 : 0.95) + (jet ? 0.6 : 0.9) * step
        px += (this.vx[i] + Math.cos(this.phase[i]) * 0.5) * step
        py += this.vy[i] * step
        pz += (this.vz[i] + Math.sin(this.phase[i] * 1.3) * 0.5) * step
        const c0 = this.dirX[i]
        flameColor(c0 + ageNorm * (0.85 - c0), _flame)
        this.colors[i3] = _flame[0]
        this.colors[i3 + 1] = _flame[1]
        this.colors[i3 + 2] = _flame[2]
        const grow = ageNorm < 0.2 ? 0.55 + ageNorm * 2.25 : 1 - (ageNorm - 0.2) * 0.55
        this.sizes[i] = baseSz * grow
        this.alphas[i] = (1 - ageNorm * ageNorm) * 0.95
      } else if (m === MODE_SPARK) {
        this.vy[i] -= 9.8 * step
        px += this.vx[i] * step
        py += this.vy[i] * step
        pz += this.vz[i] * step
        if (py < this.floor[i] + 0.03 && this.vy[i] < 0) {
          py = this.floor[i] + 0.03
          this.vy[i] = -this.vy[i] * 0.4
          this.vx[i] *= 0.55
          this.vz[i] *= 0.55
        }
        this.sizes[i] = baseSz * (1 - ageNorm * 0.6)
        this.alphas[i] = fade
      } else if (m === MODE_EMBER_FALL) {
        // light: falls slowly, drifts on the air, glows out where it lands
        this.phase[i] += step * 6
        this.vy[i] = Math.max(-2.6, this.vy[i] - 3.2 * step)
        this.vx[i] *= 0.985
        this.vz[i] *= 0.985
        px += (this.vx[i] + Math.cos(this.phase[i]) * 0.6) * step
        py += this.vy[i] * step
        pz += (this.vz[i] + Math.sin(this.phase[i]) * 0.6) * step
        if (py < this.floor[i] + 0.04) {
          py = this.floor[i] + 0.04
          this.vx[i] = 0
          this.vy[i] = 0
          this.vz[i] = 0
        }
        this.sizes[i] = baseSz * (0.8 + 0.2 * Math.sin(this.phase[i] * 3))
        this.alphas[i] = fade * (0.75 + 0.25 * Math.sin(this.phase[i] * 5))
      } else if (m === MODE_DROP) {
        this.vy[i] -= 15 * step
        px += this.vx[i] * step
        py += this.vy[i] * step
        pz += this.vz[i] * step
        this.sizes[i] = baseSz
        this.alphas[i] = 0.85
        if (py <= this.floor[i] + 0.04 && this.vy[i] < 0) {
          // lands: becomes a little splash (two specks thrown up) and is gone
          const fy = this.floor[i]
          this.mode[i] = MODE_OFF
          this.life[i] = 0
          this.positions[i3 + 1] = -9999
          this.sizes[i] = 0
          this.alphas[i] = 0
          if ((i & 1) === 0) {
            this.groundY = 0
            this.nextFloor = fy
            for (let k = 0; k < 2; k++) {
              const a = Math.random() * 6.28
              this.spawnOne(MODE_WATER_UP, px, fy + 0.05, pz, Math.cos(a) * 0.9, 1 + Math.random() * 0.8, Math.sin(a) * 0.9, 0.28, baseSz * 0.6, 0xe8faff, a)
            }
            this.nextFloor = null
          }
          continue
        }
      } else if (m === MODE_SPRAY) {
        this.vx[i] *= 0.9
        this.vz[i] *= 0.9
        this.vy[i] = this.vy[i] * 0.92 - 3 * step
        px += this.vx[i] * step
        py += this.vy[i] * step
        pz += this.vz[i] * step
        this.sizes[i] = baseSz * (0.5 + ageNorm * 1.1)
        this.alphas[i] = (1 - ageNorm) * 0.55
      } else if (m === MODE_MIST) {
        const linger = Math.exp(-2.7 * step)
        this.vx[i] *= linger
        this.vz[i] *= linger
        this.vy[i] = this.vy[i] * linger + 0.15 * step
        px += this.vx[i] * step
        py += this.vy[i] * step
        pz += this.vz[i] * step
        this.sizes[i] = baseSz * (0.7 + ageNorm * 1.4)
        this.alphas[i] = Math.min(1, ageNorm * 5) * (1 - ageNorm) * 0.46
      } else if (m === MODE_GLINT) {
        this.vy[i] -= 4 * step
        px += this.vx[i] * step
        py += this.vy[i] * step
        pz += this.vz[i] * step
        this.phase[i] += step * 30
        const tw = Math.max(0, Math.sin(this.phase[i]))
        this.sizes[i] = baseSz * (0.3 + 0.7 * tw)
        this.alphas[i] = fade * tw
      } else if (m === MODE_DUST) {
        // rolls out low, slows quickly, sinks back toward the ground and spreads
        const drag = Math.exp(-2.6 * step)
        this.vx[i] *= drag
        this.vz[i] *= drag
        this.vy[i] = this.vy[i] * Math.exp(-3 * step) - 0.35 * step
        px += this.vx[i] * step
        py += this.vy[i] * step
        pz += this.vz[i] * step
        if (py < this.floor[i] + 0.15) {
          py = this.floor[i] + 0.15
          this.vy[i] = 0
        }
        // (look pass) spreads wider and thinner, so a cloud of it reads as dust, not cotton balls
        this.sizes[i] = baseSz * (0.7 + ageNorm * 2.0)
        this.alphas[i] = Math.min(1, ageNorm * 8) * (1 - ageNorm) * (1 - ageNorm * 0.4) * 0.6
      } else if (m === MODE_LEAF) {
        // the air slows it; it falls slowly, swaying side to side and flickering as it turns
        const drag = Math.exp(-2.2 * step)
        this.vx[i] *= drag
        this.vz[i] *= drag
        this.vy[i] = Math.max(-1.1, this.vy[i] * Math.exp(-1.5 * step) - 4 * step)
        this.phase[i] += step * 7
        px += (this.vx[i] + Math.cos(this.phase[i]) * 0.7) * step
        py += this.vy[i] * step
        pz += (this.vz[i] + Math.sin(this.phase[i] * 1.3) * 0.7) * step
        if (py < this.floor[i] + 0.04) {
          py = this.floor[i] + 0.04
          this.vx[i] = 0
          this.vz[i] = 0
          this.vy[i] = 0
        }
        this.sizes[i] = baseSz * (0.55 + 0.45 * Math.abs(Math.cos(this.phase[i])))
        this.alphas[i] = fade
      } else if (m === MODE_GRIT) {
        this.vy[i] -= 15 * step
        px += this.vx[i] * step
        py += this.vy[i] * step
        pz += this.vz[i] * step
        if (py < this.floor[i] + 0.05) {
          py = this.floor[i] + 0.05
          this.vy[i] = Math.abs(this.vy[i]) * 0.3
          this.vx[i] *= 0.55
          this.vz[i] *= 0.55
        }
        this.sizes[i] = baseSz
        this.alphas[i] = fade
      } else if (m === MODE_SMOKE) {
        // rolls up and spreads, thinning out
        this.vx[i] *= 0.96
        this.vz[i] *= 0.96
        this.vy[i] = this.vy[i] * 0.97 + 0.25 * step
        px += this.vx[i] * step
        py += this.vy[i] * step
        pz += this.vz[i] * step
        this.sizes[i] = baseSz * (0.6 + ageNorm * 1.6)
        this.alphas[i] = Math.min(1, ageNorm * 6) * (1 - ageNorm) * 0.5
      }

      this.positions[i3] = px
      this.positions[i3 + 1] = py
      this.positions[i3 + 2] = pz
      this.vel[i3] = this.vx[i]
      this.vel[i3 + 1] = this.vy[i]
      this.vel[i3 + 2] = this.vz[i]
      if (m === MODE_FLAME) {
        // a flame tongue sways about upright, and leans the way it is blown
        this.misc[i * 2 + 1] = this.rot[i] * 0.6 + Math.sin(this.phase[i] * 0.7) * 0.18
      } else if (this.spin[i] !== 0) {
        this.rot[i] += this.spin[i] * step
        this.misc[i * 2 + 1] = this.rot[i]
      }
    }
    LOAD_SHED.live += live - this.live // (all pools together, frame-budget.ts)
    this.live = live
    // an empty pool is no draw call
    this.points.visible = live > 0

    if (anyActive) {
      this.posAttr.needsUpdate = true
      this.sizeAttr.needsUpdate = true
      this.alphaAttr.needsUpdate = true
      this.floorAttr.needsUpdate = true
      this.colAttr.needsUpdate = true
      this.miscAttr.needsUpdate = true
      this.velAttr.needsUpdate = true
    }
  }
}

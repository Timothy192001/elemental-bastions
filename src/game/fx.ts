import * as THREE from 'three'
import { heightAt } from './terrain.ts'
import type { ElementId } from './elements.ts'
import { flameColor } from './fire-fx.ts'

const DEFAULT_POOL = 640

/** Look plan Step 57: soft particles. Sprites fade where they meet the ground under them (their own ground height,
 *  every tier; no depth texture needed) and close to the lens; smoke, dust and mist (the normal-blend bus) take the
 *  sun from its side, darker in shade, and the scene's fog. */
export const SOFT = {
  /** fade over this share of a sprite's size above its ground (at least `minFade` m) */
  ground: 0.45,
  minFade: 0.12,
  /** fade out sprites this close to the camera (m) */
  nearFrom: 0.35,
  nearTo: 1.1,
  /** smoke lighting: ambient share, sun share, how round the puff looks */
  ambient: 0.55,
  sun: 0.65,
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

const _flame: [number, number, number] = [0, 0, 0]

export interface FxOptions {
  /** Particles in the pool (oldest reused first). */
  size?: number
  /** 'add' glows (fire, sparks, spray); 'normal' covers (smoke, dust that should darken). */
  blend?: 'add' | 'normal'
}

/** Look plan Step 58: one small flipbook atlas made in code at load (4 x 4 cells of 128 px, 512 px in all, the
 *  phone size everywhere): cell 0 the old soft disc, cells 1-7 a smoke billow that grows and breaks up over its
 *  life, cells 8-15 a flame tongue licking upward (white-hot at the root, red at the tips, in the colour channels,
 *  so the particle's own colour ramp still rules). Smoke, dust and mist play 1-7, flames 8-15, the rest use 0. */
export const FLIPBOOK = {
  cells: 4,
  cell: 128,
  smoke: { first: 1, frames: 7, blobs: 10 },
  flame: { first: 8, frames: 8, blobs: 7 },
  /** flames run through their frames this many times over a life (they flicker); smoke once */
  flameLoops: 1.6,
  seed: 0x5eed,
}

/** The atlas frame (cell + blend toward the next) a particle shows at `ageNorm` (0 new .. 1 gone).
 *  `kind` 0 = the plain disc, 1 = smoke, 2 = flame; `offset` 0..1 starts flames at different points. */
export function flipFrame(kind: number, ageNorm: number, offset = 0): number {
  if (kind === 0) return 0
  const fb = kind === 1 ? FLIPBOOK.smoke : FLIPBOOK.flame
  const last = fb.frames - 1
  const t = Math.max(0, Math.min(1, ageNorm))
  const f = kind === 1 ? t * last : ((t * FLIPBOOK.flameLoops + offset) % 1) * last
  return fb.first + Math.min(last, f)
}

function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function blob(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rgb: string, a: number): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, `rgba(${rgb}, ${a})`)
  g.addColorStop(0.55, `rgba(${rgb}, ${a * 0.55})`)
  g.addColorStop(1, `rgba(${rgb}, 0)`)
  ctx.fillStyle = g
  ctx.fillRect(x - r, y - r, r * 2, r * 2)
}

/** Fade a cell's edge to nothing so no frame ever touches its neighbours (mipmaps stay clean). */
function maskCell(ctx: CanvasRenderingContext2D, ox: number, oy: number, c: number): void {
  ctx.save()
  ctx.globalCompositeOperation = 'destination-in'
  const g = ctx.createRadialGradient(ox + c / 2, oy + c / 2, c * 0.3, ox + c / 2, oy + c / 2, c * 0.47)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(ox, oy, c, c)
  ctx.restore()
}

function createFlipbookTexture(): THREE.CanvasTexture {
  const { cells, cell: c } = FLIPBOOK
  const canvas = document.createElement('canvas')
  canvas.width = cells * c
  canvas.height = cells * c
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const at = (n: number): [number, number] => [(n % cells) * c, Math.floor(n / cells) * c]
    // 0: the soft disc every other particle uses
    {
      const g = ctx.createRadialGradient(c / 2, c / 2, 0, c / 2, c / 2, c / 2)
      g.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)')
      g.addColorStop(0.45, 'rgba(255, 255, 255, 0.72)')
      g.addColorStop(0.8, 'rgba(255, 255, 255, 0.18)')
      g.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, c, c)
    }
    // smoke: the same lumps each frame, drifting apart, growing and thinning (frame by frame, so it billows)
    const sm = FLIPBOOK.smoke
    const r1 = rng(FLIPBOOK.seed)
    const lumps = Array.from({ length: sm.blobs }, () => ({
      a: r1() * Math.PI * 2, d: 0.05 + r1() * 0.16, r: 0.13 + r1() * 0.1, shade: 205 + Math.floor(r1() * 50), up: r1(),
    }))
    for (let k = 0; k < sm.frames; k++) {
      const t = k / (sm.frames - 1)
      const [ox, oy] = at(sm.first + k)
      for (const l of lumps) {
        const d = (l.d + t * 0.14) * c
        const x = ox + c / 2 + Math.cos(l.a + t * 0.6) * d
        const y = oy + c / 2 + Math.sin(l.a + t * 0.6) * d * 0.85 - t * l.up * c * 0.05
        // the top of a lump is lit, the underside in shade (the shader lights the whole puff from the sun too)
        const v = Math.round(l.shade * (y < oy + c / 2 ? 1 : 0.86))
        blob(ctx, x, y, (l.r + t * 0.07) * c, `${v}, ${v}, ${v}`, 0.6 - t * 0.22)
      }
      maskCell(ctx, ox, oy, c)
    }
    // flames: a tongue of stacked lumps from the root up, swaying a little more each frame
    const fl = FLIPBOOK.flame
    const r2 = rng(FLIPBOOK.seed + 1)
    const sway = Array.from({ length: fl.blobs }, () => r2() * Math.PI * 2)
    for (let k = 0; k < fl.frames; k++) {
      const ph = (k / fl.frames) * Math.PI * 2
      const [ox, oy] = at(fl.first + k)
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      for (let j = 0; j < fl.blobs; j++) {
        const u = j / (fl.blobs - 1)
        const x = ox + c / 2 + Math.sin(ph + sway[j]) * c * 0.07 * u * (1 + u)
        const y = oy + c * (0.72 - u * 0.5)
        const r = c * (0.2 - u * 0.13)
        // white-hot root, orange body, red tips (multiplies the particle's own colour)
        const rgb = u < 0.3 ? '255, 250, 235' : u < 0.7 ? '255, 196, 140' : '255, 130, 95'
        blob(ctx, x, y, r, rgb, 0.55 - u * 0.2)
      }
      ctx.restore()
      maskCell(ctx, ox, oy, c)
    }
  }
  const tex = new THREE.CanvasTexture(canvas)
  // row 0 of the canvas at the top of the sprite (gl_PointCoord runs down the screen)
  tex.flipY = false
  tex.generateMipmaps = true
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.needsUpdate = true
  return tex
}

export class FxBus {
  private readonly points: THREE.Points
  // Terrain height added to particle heights: set by the ground-level effects (cast, core hits),
  // zero for hit(), whose height is already a world height.
  private groundY = 0
  private readonly material: THREE.ShaderMaterial
  private readonly texture: THREE.CanvasTexture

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
  // Step 58: the flipbook frame each particle shows (cell + blend)
  private readonly frames: Float32Array
  private readonly frameAttr: THREE.BufferAttribute
  private nextFloor: number | null = null

  private readonly scratchColor = new THREE.Color()
  private readonly sizeScratch = new THREE.Vector2()
  private cursor = 0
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
    this.frames = new Float32Array(POOL_SIZE)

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

    this.floorAttr = new THREE.BufferAttribute(this.floor, 1)
    this.floorAttr.setUsage(THREE.DynamicDrawUsage)

    this.frameAttr = new THREE.BufferAttribute(this.frames, 1)
    this.frameAttr.setUsage(THREE.DynamicDrawUsage)

    geometry.setAttribute('position', this.posAttr)
    geometry.setAttribute('aColor', this.colAttr)
    geometry.setAttribute('aSize', this.sizeAttr)
    geometry.setAttribute('aAlpha', this.alphaAttr)
    geometry.setAttribute('aFloor', this.floorAttr)
    geometry.setAttribute('aFrame', this.frameAttr)
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 2, 0), 140)

    this.texture = createFlipbookTexture()

    const normal = opts.blend === 'normal'
    this.material = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        {
          uMap: { value: this.texture },
          uScale: { value: 12 },
          uSunV: { value: new THREE.Vector3(0, 1, 0) },
          uSunCol: { value: new THREE.Color(1, 1, 1) },
          uAmbCol: { value: new THREE.Color(1, 1, 1) },
        },
      ]),
      defines: normal ? { EB_LIT: '' } : {},
      // the smoke bus takes the scene's fog (the atmosphere's fog chunks); the glowing bus does not
      fog: normal,
      vertexShader: /* glsl */ `
        #include <fog_pars_vertex>
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aAlpha;
        attribute float aFloor;
        attribute float aFrame;
        uniform float uScale;
        varying float vFrame;
        varying float vFlip;
        varying vec3 vColor;
        varying float vAlpha;
        varying float vAbove;
        varying float vDiam;
        varying float vUpY;
        void main() {
          vColor = aColor;
          vFrame = aFrame;
          vFlip = float(gl_VertexID % 2);
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          float dist = max(1.0, -mvPosition.z);
          // uScale = drawingBufferHeight*0.5/tan(fov/2)/60, already includes pixel ratio
          gl_PointSize = clamp((aSize * uScale) / dist, 2.0, 96.0);
          gl_Position = projectionMatrix * mvPosition;
          // Step 57: the sprite is about aSize/60 m across (as drawn, before the clamp); its centre is vAbove m
          // over its own ground; screen-up is world-up by the view's tilt (vUpY)
          vDiam = gl_PointSize * dist / max(1.0, uScale) / 60.0;
          vAbove = position.y - aFloor;
          vUpY = clamp(viewMatrix[1][1], 0.2, 1.0);
          vAlpha = aAlpha * smoothstep(${SOFT.nearFrom.toFixed(2)}, ${SOFT.nearTo.toFixed(2)}, -mvPosition.z);
          #include <fog_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        #include <fog_pars_fragment>
        uniform sampler2D uMap;
        uniform vec3 uSunV;
        uniform vec3 uSunCol;
        uniform vec3 uAmbCol;
        varying vec3 vColor;
        varying float vAlpha;
        varying float vAbove;
        varying float vDiam;
        varying float vUpY;
        varying float vFrame;
        varying float vFlip;
        vec2 ebCell(float c, vec2 pc) {
          return (vec2(mod(c, ${FLIPBOOK.cells}.0), floor(c / ${FLIPBOOK.cells}.0)) + pc) / ${FLIPBOOK.cells}.0;
        }
        void main() {
          // Step 58: two flipbook frames blended (half the sprites mirrored, so neighbours differ)
          vec2 pc = vec2(mix(gl_PointCoord.x, 1.0 - gl_PointCoord.x, vFlip), gl_PointCoord.y);
          float c0 = floor(vFrame + 0.001);
          float bl = vFrame - c0;
          float c1 = (c0 < 0.5 || c0 > ${(FLIPBOOK.flame.first + FLIPBOOK.flame.frames - 1.5).toFixed(1)} || abs(c0 - ${FLIPBOOK.smoke.first + FLIPBOOK.smoke.frames - 1}.0) < 0.5) ? c0 : c0 + 1.0;
          vec4 tex = mix(texture2D(uMap, ebCell(c0, pc)), texture2D(uMap, ebCell(c1, pc)), bl);
          // soft where it meets the ground: this pixel's height over the sprite's ground
          float above = vAbove + (0.5 - gl_PointCoord.y) * vDiam * vUpY;
          float h = max(${SOFT.minFade.toFixed(2)}, vDiam * ${SOFT.ground.toFixed(2)});
          float a = tex.a * vAlpha * smoothstep(0.0, h, above);
          if (a <= 0.004) discard;
          vec3 col = vColor * tex.rgb;
          #ifdef EB_LIT
            // a round puff lit from the sun's side, darker in shade (the sun direction is in view space)
            vec2 q = gl_PointCoord * 2.0 - 1.0;
            vec3 n = normalize(vec3(q.x, -q.y, sqrt(max(0.0, 1.0 - dot(q, q))) + 0.35));
            float lit = max(0.0, dot(n, uSunV));
            col *= uAmbCol * ${SOFT.ambient.toFixed(2)} + uSunCol * lit * ${SOFT.sun.toFixed(2)};
          #endif
          gl_FragColor = vec4(col, 1.0);
          #include <fog_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb * a, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      // the shader writes colour already multiplied by alpha
      blending: opts.blend === 'normal' ? THREE.NormalBlending : THREE.AdditiveBlending,
      premultipliedAlpha: opts.blend === 'normal',
    })

    this.points = new THREE.Points(geometry, this.material)
    this.points.frustumCulled = false
    this.points.renderOrder = opts.blend === 'normal' ? 3 : 4
    scene.add(this.points)
  }

  /** Step 57: the sun (direction toward it, world space) and the sky's light for the smoke bus. Once a frame. */
  syncLight(camera: THREE.Camera, sunDir: THREE.Vector3, sun: THREE.Color, amb: THREE.Color): void {
    const u = this.material.uniforms
    ;(u.uSunV.value as THREE.Vector3).copy(sunDir).transformDirection(camera.matrixWorldInverse)
    ;(u.uSunCol.value as THREE.Color).copy(sun)
    ;(u.uAmbCol.value as THREE.Color).copy(amb)
  }

  /** Keep point size readable at play-camera distance. Call once per frame. */
  syncScale(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera): void {
    renderer.getDrawingBufferSize(this.sizeScratch)
    const fov = (camera.fov * Math.PI) / 180
    this.material.uniforms.uScale.value =
      (this.sizeScratch.y * 0.5) / Math.tan(fov * 0.5) / 60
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
    this.groundY = 0
    // dirX holds the ramp start for flames (they have no travel direction)
    this.spawnOne(MODE_FLAME, x, y, z, vx, vy, vz, life, size, 0xfff0c0, Math.random() * 6.28, start, 0)
  }

  /** A flame thrown hard (the flamethrower): keeps most of its speed and rises less, so the stream reaches. */
  jet(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, start = 0): void {
    this.groundY = 0
    this.spawnOne(MODE_FLAME, x, y, z, vx, vy, vz, life, size, 0xfff0c0, Math.random() * 6.28, start, 1)
  }

  /** A bright spark that falls and bounces on the ground. */
  spark(x: number, y: number, z: number, vx: number, vy: number, vz: number, floor: number): void {
    this.groundY = 0
    this.nextFloor = floor
    this.spawnOne(MODE_SPARK, x, y, z, vx, vy, vz, 0.35 + Math.random() * 0.35, 4.5 + Math.random() * 3.5, Math.random() < 0.5 ? 0xfff4d0 : 0xffc050)
    this.nextFloor = null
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
    this.groundY = 0
    const g = Math.round(40 + shade * 110)
    this.spawnOne(MODE_SMOKE, x, y, z, vx, vy, vz, life, size, (g << 16) | (g << 8) | Math.round(g * 0.96))
  }

  // ---- Water (MASTER_PLAN 6.2). World positions; `floor` is the ground height where it lands. ----

  /** A drop of water: falls with gravity and bursts into a tiny splash where it lands. */
  droplet(x: number, y: number, z: number, vx: number, vy: number, vz: number, floor: number, size = 4 + Math.random() * 3, life = 2.5): void {
    this.groundY = 0
    this.nextFloor = floor
    this.spawnOne(MODE_DROP, x, y, z, vx, vy, vz, life, size, Math.random() < 0.4 ? 0xeefaff : 0x7cd2e8, Math.random() * 6.28)
    this.nextFloor = null
  }

  /** Fine spray: fast at first, slowed by the air, spreading and fading (white-blue). */
  spray(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number): void {
    this.groundY = 0
    this.spawnOne(MODE_SPRAY, x, y, z, vx, vy, vz, life, size, Math.random() < 0.5 ? 0xf2fcff : 0xb8e8f4, Math.random() * 6.28)
  }

  /** A drift of mist (use on a normal-blend bus): pale, hangs in the air, spreads and thins. */
  mist(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number): void {
    this.groundY = 0
    this.spawnOne(MODE_MIST, x, y, z, vx, vy, vz, life, size, 0xd4e8ee)
  }

  // ---- Earth (MASTER_PLAN 6.3). Use on the normal-blend bus. ----

  /** Dust that rolls out low along the ground, slows, sinks and settles. `hex` brown-grey. */
  dust(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, hex = 0x8a7a66, floor = y - 0.3): void {
    this.groundY = 0
    this.nextFloor = floor
    this.spawnOne(MODE_DUST, x, y, z, vx, vy, vz, life, size, hex, Math.random() * 6.28)
    this.nextFloor = null
  }

  /** A small chip of rock or dirt that falls and bounces on `floor`. */
  grit(x: number, y: number, z: number, vx: number, vy: number, vz: number, floor: number, hex?: number): void {
    this.groundY = 0
    this.nextFloor = floor
    const c = hex ?? [0x4a3e32, 0x6b5a48, 0x7d6d5a][Math.floor(Math.random() * 3)]
    this.spawnOne(MODE_GRIT, x, y, z, vx, vy, vz, 0.9 + Math.random() * 0.7, 3 + Math.random() * 3, c, Math.random() * 6.28)
    this.nextFloor = null
  }

  /** A leaf blown by the wind: carried along, then fluttering down, swaying, and lying on `floor`. */
  leafFall(x: number, y: number, z: number, vx: number, vy: number, vz: number, floor: number, hex: number): void {
    this.groundY = 0
    this.nextFloor = floor
    this.spawnOne(MODE_LEAF, x, y, z, vx, vy, vz, 1.6 + Math.random() * 1.2, 4.5 + Math.random() * 3, hex, Math.random() * 6.28)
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
        this.sizes[i] = baseSz * (0.75 + ageNorm * 0.9)
        this.alphas[i] = fade * 0.52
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
        this.sizes[i] = baseSz * (1.05 - ageNorm * 0.35)
        this.alphas[i] = fade * 0.75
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
        this.vx[i] *= 0.95
        this.vz[i] *= 0.95
        this.vy[i] = this.vy[i] * 0.95 + 0.08 * step
        px += this.vx[i] * step
        py += this.vy[i] * step
        pz += this.vz[i] * step
        this.sizes[i] = baseSz * (0.7 + ageNorm * 1.4)
        this.alphas[i] = Math.min(1, ageNorm * 5) * (1 - ageNorm) * 0.38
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
        this.sizes[i] = baseSz * (0.55 + ageNorm * 1.5)
        this.alphas[i] = Math.min(1, ageNorm * 8) * (1 - ageNorm) * (1 - ageNorm * 0.4) * 0.85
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

      this.frames[i] = m === MODE_FLAME
        ? flipFrame(2, ageNorm, (i * 0.618) % 1)
        : m === MODE_SMOKE || m === MODE_DUST || m === MODE_MIST || m === MODE_EARTH_DUST
          ? flipFrame(1, ageNorm)
          : 0
      this.positions[i3] = px
      this.positions[i3 + 1] = py
      this.positions[i3 + 2] = pz
    }
    this.live = live

    if (anyActive) {
      this.posAttr.needsUpdate = true
      this.sizeAttr.needsUpdate = true
      this.alphaAttr.needsUpdate = true
      this.colAttr.needsUpdate = true
      this.floorAttr.needsUpdate = true
      this.frameAttr.needsUpdate = true
    }
  }
}

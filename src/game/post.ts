// Modern-game image pipeline: ambient occlusion, bloom, anti-aliasing, tone mapping and a colour
// grade, scaled to the quality tier so phones keep their frame rate.
//
//   high    MSAA (4x) + GTAO contact shadows + bloom + grade
//   medium  SMAA + bloom + grade
//   low     plain render (no post at all)
//
// Everything here is three.js's own example passes (MIT), so nothing new to install.
import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { HEAT, HeatHazeShader, RIP_SLOTS } from './surfaces.ts'
import type { ConcreteTier } from './perf.ts'
import { SunShaftShader } from './atmosphere.ts'
import { GRADES, LUT_SIZE, makeLut, type Grade } from './grade.ts'

// Tuning in one place.
export const POST = {
  // Contact shadows: radius in metres, strength 0..1.
  aoRadius: 0.55,
  aoStrength: 0.85,
  // Bloom only catches really bright things (fire, glows, sun glints), not the whole sunny field.
  bloomStrength: 0.42,
  bloomRadius: 0.55,
  bloomThreshold: 0.82,
  // The colour grade (saturation, contrast, tint, split tone, vignette) is per time of day in grade.ts (look plan Step 11).
}

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uSat: { value: GRADES.gold.saturation },
    uContrast: { value: GRADES.gold.contrast },
    uTint: { value: new THREE.Vector3(...GRADES.gold.tint) },
    uVig: { value: GRADES.gold.vignette },
    uShadow: { value: new THREE.Vector3(...GRADES.gold.shadow) },
    uHigh: { value: new THREE.Vector3(...GRADES.gold.high) },
    // a map's own grade as a small lookup table (look plan Step 11.2); uLutK 0 skips it
    uLut: { value: null as THREE.Data3DTexture | null },
    uLutK: { value: 0 },
    // Trial cinematics (trial-cine.ts): fine film grain, 0 = none
    uGrain: { value: 0 },
    uGrainT: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uSat;
    uniform float uContrast;
    uniform vec3 uTint;
    uniform float uVig;
    uniform vec3 uShadow;
    uniform vec3 uHigh;
    uniform highp sampler3D uLut;
    uniform float uLutK;
    uniform float uGrain;
    uniform float uGrainT;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      vec3 col = c.rgb;
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, uSat);
      col = (col - 0.5) * uContrast + 0.5;
      col *= uTint;
      // cool shadows, warm highlights (weights from the brightness before the grade)
      float hi = smoothstep(0.25, 0.85, l);
      col *= mix(uShadow, uHigh, hi);
      vec2 d = vUv - 0.5;
      col *= 1.0 - uVig * dot(d, d) * 2.4;
      if (uLutK > 0.0) {
        vec3 lc = clamp(col, 0.0, 1.0) * ${((LUT_SIZE - 1) / LUT_SIZE).toFixed(6)} + ${(0.5 / LUT_SIZE).toFixed(6)};
        col = mix(col, texture(uLut, lc).rgb, uLutK);
      }
      if (uGrain > 0.0) {
        // film grain: a hash per pixel that changes every frame, strongest in the mid tones
        vec2 gp = floor(gl_FragCoord.xy) + fract(uGrainT * 7.31) * 113.0;
        float n = fract(sin(dot(gp, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
        float mid = 1.0 - abs(dot(col, vec3(0.333)) - 0.5) * 1.4;
        col += n * uGrain * mid;
      }
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), c.a);
    }`,
}

// GTAO renders a normal/depth pass of the scene. Alpha-cut cards (grass) and see-through effects would
// show up as solid quads there and cast blocky shadows, so they are hidden from that pass.
class SceneAO extends GTAOPass {
  overrideVisibility(): void {
    const cache = (this as unknown as { _visibilityCache: Map<THREE.Object3D, boolean> })._visibilityCache
    this.scene.traverse((o) => {
      cache.set(o, o.visible)
      const any = o as THREE.Object3D & { isPoints?: boolean; isLine?: boolean; isSprite?: boolean }
      if (any.isPoints || any.isLine || any.isSprite || o.userData.noAO) {
        o.visible = false
        return
      }
      const mat = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined
      if (!mat) return
      const m = Array.isArray(mat) ? mat[0] : mat
      if (m && (m.transparent || m.alphaTest > 0)) o.visible = false
    })
  }
}

export class PostFX {
  private composer: EffectComposer | null = null
  // One pipeline per tier, built the first time it is needed and kept: switching tiers just picks
  // one (rebuilding render targets mid-game caused black frames).
  private cache = new Map<ConcreteTier, EffectComposer>()
  private tier: ConcreteTier = 'low'
  // sun shafts: one pass per pipeline, all fed the same sun position
  private shafts: ShaderPass[] = []
  private hazes: ShaderPass[] = []
  // the colour grade passes, and how much colour low health drains from the world (MASTER_PLAN 8.4)
  private grades: ShaderPass[] = []
  private drain = 0
  // the grade now (time of day, weather, map) and the lookup table every grade pass shares
  private grade: Grade = { ...GRADES.gold }
  private readonly lut = PostFX.lutTexture(makeLut(LUT_SIZE))
  private readonly ripRight = new THREE.Vector3()
  private heatP = new THREE.Vector3()
  private sunNdc = new THREE.Vector3()
  private w = 1
  private h = 1

  constructor(
    private renderer: THREE.WebGLRenderer,
    private scene: THREE.Scene,
    private camera: THREE.PerspectiveCamera,
  ) {}

  get active(): ConcreteTier {
    return this.tier
  }

  setTier(tier: ConcreteTier): void {
    if (tier === this.tier && this.composer) return
    this.tier = tier
    this.composer = null
    const cached = this.cache.get(tier)
    if (cached) {
      this.composer = cached
      this.setSize(this.w, this.h)
      return
    }
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2())
    // Half-float so bloom sees real brightness above 1; MSAA inside the composer on high.
    const target = new THREE.WebGLRenderTarget(size.x, size.y, {
      type: THREE.HalfFloatType,
      samples: tier === 'high' ? 4 : 0,
    })
    const c = new EffectComposer(this.renderer, target)
    c.addPass(new RenderPass(this.scene, this.camera))
    // Low draws through a bare composer (scene, then tone mapping and colour out) rather than straight to the
    // screen: drawing into a target gives every material a different shader than drawing to the screen, so
    // a step down to Low used to rebuild them all mid-fight (speed pass)
    if (tier === 'low') {
      c.addPass(new OutputPass())
      this.composer = c
      this.cache.set(tier, c)
      this.setSize(this.w, this.h)
      return
    }
    if (tier === 'high') {
      const ao = new SceneAO(this.scene, this.camera, size.x, size.y)
      ao.updateGtaoMaterial({ radius: POST.aoRadius, distanceExponent: 1.4, thickness: 1.2, scale: 1, samples: 12 })
      ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 })
      ao.blendIntensity = POST.aoStrength
      c.addPass(ao)
    }
    // heat shimmer over the lava pools (MASTER_PLAN 3.6)
    const haze = new ShaderPass(HeatHazeShader)
    this.hazes.push(haze)
    c.addPass(haze)
    // sun shafts through the trees (linear image, before bloom and tone mapping)
    const shafts = new ShaderPass(SunShaftShader)
    if (tier === 'medium') shafts.material.defines = { SAMPLES: 16 }
    this.shafts.push(shafts)
    c.addPass(shafts)
    c.addPass(new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), POST.bloomStrength, POST.bloomRadius, POST.bloomThreshold))
    c.addPass(new OutputPass())
    const grade = new ShaderPass(GradeShader)
    grade.uniforms.uLut.value = this.lut
    this.grades.push(grade)
    this.applyGrade(grade)
    c.addPass(grade)
    if (tier === 'medium') c.addPass(new SMAAPass(size.x, size.y))
    this.composer = c
    this.cache.set(tier, c)
    this.setSize(this.w, this.h)
  }

  /** Look-and-move plan Step 6: the passes the current tier draws, in order (for the `lookInfo` hook). */
  passNames(): string[] {
    return (this.composer?.passes ?? []).map((p) => {
      if (this.hazes.includes(p as ShaderPass)) return 'heatHaze'
      if (this.shafts.includes(p as ShaderPass)) return 'sunShafts'
      if (this.grades.includes(p as ShaderPass)) return 'grade'
      if (p instanceof RenderPass) return 'scene'
      if (p instanceof OutputPass) return 'toneMapOutput'
      if (p instanceof UnrealBloomPass) return 'bloom'
      if (p instanceof SMAAPass) return 'smaa'
      if (p instanceof SceneAO) return 'gtao'
      return p.constructor.name
    })
  }

  /** Test hook (look plan Step 13): switch one pass of the current tier off or on by its `passNames` name. */
  setPassOn(name: string, on: boolean): number {
    const names = this.passNames()
    let n = 0
    names.forEach((p, i) => {
      if (p !== name || !this.composer) return
      this.composer.passes[i].enabled = on
      n++
    })
    return n
  }

  /** Low health (MASTER_PLAN 8.4): drain this share (0..1) of the world's colour. Medium / High only. */
  setDrain(share: number): void {
    if (Math.abs(share - this.drain) < 0.004) return
    this.drain = share
    for (const g of this.grades) g.uniforms.uSat.value = this.grade.saturation * this.cine.saturation * (1 - share)
  }

  /** Look plan Step 11: the colour grade for the time of day / weather / map (`grade.ts` `gradeFor`), and an
   *  optional lookup table (`makeLut`, LUT_SIZE³) mixed in by `grade.lut`. Uniforms only: no shader rebuilds. */
  setGrade(g: Grade, lut?: Uint8Array): void {
    this.grade = { ...g }
    if (lut) {
      ;(this.lut.image.data as Uint8Array).set(lut)
      this.lut.needsUpdate = true
    }
    for (const p of this.grades) this.applyGrade(p)
  }

  /**
   * Trial cinematics (trial-cine.ts): numbers on top of the grade, set every frame (uniforms only). `vignette`
   * is added, `contrast` and `saturation` multiply, `grain` is the film grain (0 = none); `time` moves the grain.
   */
  setCine(c: { vignette: number; contrast: number; saturation: number; grain: number }, time: number): void {
    this.cine = c
    for (const p of this.grades) {
      this.applyGrade(p)
      p.uniforms.uGrainT.value = time
    }
  }

  private cine = { vignette: 0, contrast: 1, saturation: 1, grain: 0 }

  private applyGrade(p: ShaderPass): void {
    const g = this.grade
    const u = p.uniforms
    const c = this.cine
    u.uSat.value = g.saturation * c.saturation * (1 - this.drain)
    u.uContrast.value = g.contrast * c.contrast
    u.uGrain.value = c.grain
    ;(u.uTint.value as THREE.Vector3).set(...g.tint)
    ;(u.uShadow.value as THREE.Vector3).set(...g.shadow)
    ;(u.uHigh.value as THREE.Vector3).set(...g.high)
    u.uVig.value = g.vignette + c.vignette
    u.uLutK.value = g.lut
  }

  private static lutTexture(data: Uint8Array<ArrayBuffer>): THREE.Data3DTexture {
    const t = new THREE.Data3DTexture(data, LUT_SIZE, LUT_SIZE, LUT_SIZE)
    t.format = THREE.RGBAFormat
    t.type = THREE.UnsignedByteType
    t.minFilter = THREE.LinearFilter
    t.magFilter = THREE.LinearFilter
    t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping
    t.unpackAlignment = 1
    t.needsUpdate = true
    return t
  }

  /** The grade in use now (for the `lookInfo` hook). */
  gradeNow(): Grade {
    return this.grade
  }

  setSize(w: number, h: number): void {
    this.w = w
    this.h = h
    if (!this.composer) return
    this.composer.setPixelRatio(this.renderer.getPixelRatio())
    this.composer.setSize(w, h)
  }

  /** Where the sun is (a direction from the camera's position): drives the sun shafts. */
  setSun(dir: THREE.Vector3, tint: THREE.Color): void {
    const cam = this.camera
    const p = this.sunNdc.copy(dir).multiplyScalar(500).add(cam.position).project(cam)
    // in front of the camera, and fading out as it leaves the screen
    const fwd = cam.getWorldDirection(new THREE.Vector3()).dot(dir)
    const edge = Math.max(Math.abs(p.x), Math.abs(p.y))
    const on = fwd > 0 ? Math.max(0, Math.min(1, (1.6 - edge) / 0.6)) * Math.min(1, fwd * 3) : 0
    for (const s of this.shafts) {
      s.uniforms.uSun.value.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5)
      s.uniforms.uOn.value = on
      s.uniforms.uTint.value.set(tint.r, tint.g, tint.b)
      s.uniforms.uAspect.value = this.w / Math.max(1, this.h)
    }
  }

  /** The lava pools (world middle and radius): a column of shimmer above each one near the camera. */
  setHeat(pools: { x: number; y: number; z: number; r: number }[], time: number, fires: readonly { x: number; y: number; z: number; r: number; h: number }[] = []): void {
    if (!this.composer) return
    const cam = this.camera
    for (const s of this.hazes) {
      s.uniforms.uTime.value = time
      for (let i = 0; i < HEAT.pools + HEAT.fires; i++) {
        const on = s.uniforms.uOn.value as number[]
        const h = i < HEAT.pools ? pools[i] : fires[i - HEAT.pools]
        on[i] = 0
        if (!h) continue
        const dist = cam.position.distanceTo(this.heatP.set(h.x, h.y, h.z))
        if (dist > HEAT.far) continue
        const base = this.heatP.set(h.x, h.y, h.z).project(cam)
        if (base.z > 1 || base.z < -1) continue
        const bx = base.x
        const by = base.y
        const top = this.heatP.set(h.x, h.y + ('h' in h ? (h.h as number) : HEAT.height), h.z).project(cam)
        // half width: the pool's radius seen from here, in screen units (0..1)
        const side = this.heatP.set(h.x, h.y, h.z).addScaledVector(new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), h.r).project(cam)
        const hw = Math.abs(side.x - bx) * 0.5
        if (Math.abs(bx) - hw * 2 > 1 || by > 1.2 || top.y < -1.2) continue
        ;(s.uniforms.uHeat.value as THREE.Vector4[])[i].set(bx * 0.5 + 0.5, by * 0.5 + 0.5, top.y * 0.5 + 0.5, hw)
        on[i] = 1 - Math.max(0, (dist - HEAT.far * 0.6) / (HEAT.far * 0.4))
      }
    }
  }

  /** Air ripples (MASTER_PLAN 6.4): rings in the world (middle, radius in m, strength 0..1) bend the picture. */
  setRipples(list: readonly { x: number; y: number; z: number; r: number; k: number }[]): void {
    if (!this.composer) return
    const cam = this.camera
    const right = this.ripRight.setFromMatrixColumn(cam.matrixWorld, 0)
    for (const s of this.hazes) {
      const rip = s.uniforms.uRip.value as THREE.Vector4[]
      s.uniforms.uAspect.value = this.w / Math.max(1, this.h)
      for (let i = 0; i < RIP_SLOTS; i++) {
        const h = list[i]
        rip[i].set(0, 0, 0, 0)
        if (!h) continue
        const c = this.heatP.set(h.x, h.y, h.z).project(cam)
        if (c.z > 1 || c.z < -1) continue
        const cx = c.x
        const cy = c.y
        const side = this.heatP.set(h.x, h.y, h.z).addScaledVector(right, h.r).project(cam)
        // radius in screen heights (the shader measures in those)
        const r = Math.abs(side.x - cx) * 0.5 * (this.w / Math.max(1, this.h))
        if (r < 0.004 || r > 1.5) continue
        rip[i].set(cx * 0.5 + 0.5, cy * 0.5 + 0.5, r, h.k)
      }
    }
  }

  /** A target like the one the scene is drawn into, for compiling shaders ahead (they differ from the screen's). */
  sceneTarget(): THREE.WebGLRenderTarget {
    if (!this.composer) this.setTier(this.tier)
    return (this.composer as EffectComposer).renderTarget1
  }

  render(): void {
    if (this.composer) this.composer.render()
    else this.renderer.render(this.scene, this.camera)
  }
}

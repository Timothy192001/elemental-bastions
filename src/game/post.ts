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
import type { ConcreteTier } from './perf.ts'

// Tuning in one place.
export const POST = {
  // Contact shadows: radius in metres, strength 0..1.
  aoRadius: 0.55,
  aoStrength: 0.85,
  // Bloom only catches really bright things (fire, glows, sun glints), not the whole sunny field.
  bloomStrength: 0.42,
  bloomRadius: 0.55,
  bloomThreshold: 0.82,
  // Colour grade (after tone mapping): saturation, contrast, warm tint, vignette strength.
  saturation: 1.1,
  contrast: 1.06,
  tint: [1.03, 1.0, 0.95] as [number, number, number],
  vignette: 0.32,
}

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uSat: { value: POST.saturation },
    uContrast: { value: POST.contrast },
    uTint: { value: new THREE.Vector3(...POST.tint) },
    uVig: { value: POST.vignette },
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
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      vec3 col = c.rgb;
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, uSat);
      col = (col - 0.5) * uContrast + 0.5;
      col *= uTint;
      vec2 d = vUv - 0.5;
      col *= 1.0 - uVig * dot(d, d) * 2.4;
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
    if (tier === this.tier && (this.composer || tier === 'low')) return
    this.tier = tier
    this.composer = null
    if (tier === 'low') return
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
    if (tier === 'high') {
      const ao = new SceneAO(this.scene, this.camera, size.x, size.y)
      ao.updateGtaoMaterial({ radius: POST.aoRadius, distanceExponent: 1.4, thickness: 1.2, scale: 1, samples: 12 })
      ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 })
      ao.blendIntensity = POST.aoStrength
      c.addPass(ao)
    }
    c.addPass(new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), POST.bloomStrength, POST.bloomRadius, POST.bloomThreshold))
    c.addPass(new OutputPass())
    c.addPass(new ShaderPass(GradeShader))
    if (tier === 'medium') c.addPass(new SMAAPass(size.x, size.y))
    this.composer = c
    this.cache.set(tier, c)
    this.setSize(this.w, this.h)
  }

  setSize(w: number, h: number): void {
    this.w = w
    this.h = h
    if (!this.composer) return
    this.composer.setPixelRatio(this.renderer.getPixelRatio())
    this.composer.setSize(w, h)
  }

  render(): void {
    if (this.composer) this.composer.render()
    else this.renderer.render(this.scene, this.camera)
  }
}

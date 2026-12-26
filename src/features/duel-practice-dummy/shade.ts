// The sun's shadow of the dummy and its fighter, where the city draws none: a phone's city has no shadow map (it would be
// all its walls and people once more, in every picture), and two figures on open ground with nothing under them float.
// Only these two are drawn from where the city's own sun stands, black, into a small picture, and that lies on the ground
// away from the sun, crisp and the right shape. No light, no shader made in a bout: three small ones as the city opens.
import * as THREE from 'three'
import { SPOT, STAND } from './place.ts'

const SHADE = {
  /** half the box round the two (m), and the picture's side: a centimetre a pixel */
  half: 2.6,
  pixels: 512,
  /** the ground it may fall on (m across), just above the paving and under the ring of light */
  ground: 11,
  y: 0.017,
  dark: 0.6,
  colour: 0x150d10,
} as const

/** Whoever draws the city's shadows itself needs none of ours. */
export const casts = (renderer: Pick<THREE.WebGLRenderer, 'shadowMap'>, sun: THREE.DirectionalLight | null): boolean => renderer.shadowMap.enabled && !!sun?.castShadow

export function citySun(scene: THREE.Object3D): THREE.DirectionalLight | null {
  const o = scene.getObjectByName('city-sun')
  return o instanceof THREE.DirectionalLight ? o : null
}

export class Shade {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>
  /** the settings drawer's Shadows */
  wanted = true
  private readonly picture = new THREE.WebGLRenderTarget(SHADE.pixels, SHADE.pixels, { generateMipmaps: false })
  private readonly eye = new THREE.OrthographicCamera(-SHADE.half, SHADE.half, SHADE.half, -SHADE.half, 1, 40)
  private readonly set = new THREE.Scene()
  private readonly black = new THREE.MeshBasicMaterial({ name: 'practice-dummy-silhouette', color: 0, fog: false, side: THREE.DoubleSide })
  private readonly own: readonly THREE.Object3D[]
  private readonly hero: THREE.Object3D
  private readonly mid = new THREE.Vector3((SPOT.x + STAND.x) / 2, 0.95, SPOT.z)
  private readonly to = new THREE.Vector3()
  private readonly clear = new THREE.Color()
  private sun: THREE.DirectionalLight | null = null

  /** `own`: the dummy's solid parts; `hero`: the fighter's root. */
  constructor(own: readonly THREE.Object3D[], hero: THREE.Object3D) {
    this.own = own
    this.hero = hero
    const { set } = this
    set.overrideMaterial = this.black
    // (its figures live in the city's scene, which has placed them by then)
    set.matrixWorldAutoUpdate = false
    // (other features listen on every scene; this is not one of theirs)
    set.onBeforeRender = set.onAfterRender = () => {}
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(SHADE.ground, SHADE.ground).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        name: 'practice-dummy-shade', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
        uniforms: { tShade: { value: this.picture.texture }, uSun: { value: new THREE.Matrix4() }, uColour: { value: new THREE.Color(SHADE.colour) }, uDark: { value: 0 } },
        vertexShader: /* glsl */ `
          uniform mat4 uSun;
          varying vec2 vAt;
          void main() {
            vec4 w = modelMatrix * vec4(position, 1.0);
            vAt = (uSun * w).xy * 0.5 + 0.5;
            gl_Position = projectionMatrix * viewMatrix * w;
          }`,
        fragmentShader: /* glsl */ `
          uniform sampler2D tShade;
          uniform vec3 uColour;
          uniform float uDark;
          varying vec2 vAt;
          void main() {
            vec2 e = min(vAt, 1.0 - vAt);
            float edge = smoothstep(0.0, 0.1, min(e.x, e.y));
            if (edge <= 0.0) discard;
            float s = ${(1.1 / SHADE.pixels).toFixed(6)};
            float a = texture2D(tShade, vAt).a * 0.28 + 0.18 * (texture2D(tShade, vAt + vec2(s, s)).a + texture2D(tShade, vAt + vec2(-s, s)).a
              + texture2D(tShade, vAt + vec2(s, -s)).a + texture2D(tShade, vAt - vec2(s, s)).a);
            gl_FragColor = vec4(uColour, a * edge * uDark);
            #include <colorspace_fragment>
          }`,
      }),
    )
    this.mesh.name = 'practice-dummy-shade'
    this.mesh.position.set(this.mid.x, SHADE.y, this.mid.z)
    this.mesh.renderOrder = -1
    this.mesh.onBeforeRender = (renderer, scene) => this.take(renderer, scene as THREE.Scene)
    this.black.toneMapped = false
  }

  /** Asked before each picture of the city: does its own shadow map do this? */
  look(renderer: THREE.WebGLRenderer, scene: THREE.Object3D): void {
    this.sun ??= citySun(scene)
    this.mesh.visible = this.wanted && !!this.sun && !casts(renderer, this.sun)
  }

  private readonly pick = (o: THREE.Object3D): void => {
    const m = o as THREE.Mesh
    // (a glow, a trail or a mark on the ground throws no shadow)
    if (m.isMesh && m.castShadow && !(m.material as THREE.Material).transparent) this.set.children.push(o)
  }

  private take(renderer: THREE.WebGLRenderer, scene: THREE.Scene): void {
    const { eye, set, sun, to, mid, clear, picture } = this
    const { uDark, uSun } = this.mesh.material.uniforms
    uDark.value = 0
    if (!sun || !this.wanted || casts(renderer, sun)) return
    to.setFromMatrixPosition(sun.matrixWorld).sub(eye.position.setFromMatrixPosition(sun.target.matrixWorld)).normalize()
    if (to.y < 0.12) return // (at the horizon a shadow has no end)
    eye.position.copy(mid).addScaledVector(to, 20)
    eye.lookAt(mid)
    eye.updateMatrixWorld()
    uSun.value.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse)
    uDark.value = SHADE.dark * Math.min(1, sun.intensity)
    set.children.length = 0
    for (const o of this.own) set.children.push(o)
    if (this.hero.parent === scene) this.hero.traverseVisible(this.pick)
    // a picture taken in the middle of another: everything it touches is put back
    const { info, shadowMap } = renderer
    const target = renderer.getRenderTarget()
    const reset = info.autoReset
    const auto = shadowMap.autoUpdate
    const alpha = renderer.getClearAlpha()
    renderer.getClearColor(clear)
    info.autoReset = false
    shadowMap.autoUpdate = false
    renderer.setClearColor(0, 0)
    renderer.setRenderTarget(picture)
    renderer.state.buffers.depth.setMask(true)
    renderer.clear()
    renderer.render(set, eye)
    renderer.setRenderTarget(target)
    renderer.setClearColor(clear, alpha)
    shadowMap.autoUpdate = auto
    info.autoReset = reset
    set.children.length = 0
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.black.dispose()
    this.picture.dispose()
  }
}

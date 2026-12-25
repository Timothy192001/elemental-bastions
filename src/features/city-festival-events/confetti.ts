// The confetti: one instanced draw call, moved wholly in the vertex shader. It falls through a box of air that goes along
// with the camera and wraps at its sides, where the pieces have shrunk to nothing.
import * as THREE from 'three'
import { makeRng } from '../../bases/core/index.ts'
import { AIR, type FestLook, type Flake } from './looks.ts'

const BOX = [AIR.x, AIR.y, AIR.z].map((v) => v.toFixed(1)).join(', ')
const FLAKE: Readonly<Record<Flake, number>> = { ember: 0, drop: 1, leaf: 2, petal: 3 }

const VERTEX = /* glsl */ `
attribute vec3 aHome;
attribute vec4 aSalt;
uniform float uTime;
uniform float uLevel;
uniform float uShare;
uniform vec3 uGo;
uniform vec3 uPaper[3];
uniform vec3 uFlake;
varying vec2 vP;
varying vec3 vTone;
varying float vFlake;
varying float vTurn;
void main() {
  const vec3 box = vec3(${BOX});
  vFlake = step(aSalt.x, uShare);
  float w = uTime * (0.8 + aSalt.y) + aSalt.z * 6.283;
  vec3 go = uGo;
#if FLAKE == 0
  go.y *= mix(1.0, -0.8, vFlake); // embers climb
#endif
  vec3 p = aHome * box + go * uTime * (0.7 + 0.6 * aSalt.w) + vec3(sin(w), 0.0, cos(w * 0.8)) * 0.45;
  p = mod(p - cameraPosition + box * 0.5, box) - box * 0.5;
  vec3 e = abs(p) / box;
  float edge = 1.0 - smoothstep(0.38, 0.5, max(e.x, max(e.y, e.z)));
  p += cameraPosition;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  // nobody has a piece in the eye; they come and go one by one
  float size = mix(0.045, 0.085, aSalt.w) * edge * smoothstep(1.2, 2.6, -mv.z) * step(aSalt.y, uLevel * 1.001) * step(0.05, p.y);
  float a = w * 1.3;
  vTurn = cos(uTime * (2.0 + aSalt.y * 3.5) + aSalt.z * 20.0);
  vec2 card = position.xy * vec2(1.0, mix(0.62, 1.0, vFlake));
  float round_ = 0.0;
#if FLAKE < 2
  round_ = vFlake;
#endif
  // paper, leaves and petals tumble: seen from ever another side
  card.y *= mix(0.15 + 0.85 * abs(vTurn), 1.0, round_);
  mv.xy += mat2(cos(a), sin(a), -sin(a), cos(a)) * card * size;
  vP = position.xy;
  float pick = floor(aSalt.z * 2.999);
  vTone = mix(pick < 0.5 ? uPaper[0] : pick < 1.5 ? uPaper[1] : uPaper[2], uFlake, vFlake);
  gl_Position = projectionMatrix * mv;
}`

const FRAGMENT = /* glsl */ `
uniform vec3 uLight;
varying vec2 vP;
varying vec3 vTone;
varying float vFlake;
varying float vTurn;
void main() {
  // the two sides of a piece take the light differently
  vec3 c = vTone * uLight * (0.82 + 0.3 * vTurn);
  if (vFlake > 0.5) {
    float r = length(vP);
#if FLAKE == 0
    if (r > 0.8) discard;
    c = mix(vec3(2.4, 1.5, 0.6), vTone * 1.7, smoothstep(0.0, 0.6, r));
#elif FLAKE == 1
    if (r > 0.75) discard;
    c = vTone * uLight * (0.7 + 0.5 * vP.y) + vec3(1.2) * (1.0 - smoothstep(0.1, 0.28, length(vP - vec2(-0.25, 0.3)))) * uLight;
#elif FLAKE == 2
    if (abs(vP.x) * 2.1 + vP.y * vP.y > 0.95) discard;
    c *= 0.75 + 0.25 * smoothstep(0.0, 0.12, abs(vP.x));
#else
    if (length(vec2(vP.x * 1.3, vP.y + 0.3 * vP.x * vP.x)) + 0.35 * smoothstep(0.25, 0.0, abs(vP.x)) * smoothstep(0.3, 1.0, vP.y) > 0.88) discard;
    c = mix(c, vec3(1.0) * uLight, 0.35 * smoothstep(-0.2, 0.9, vP.y));
#endif
  }
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

export class Confetti {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  private readonly uniforms

  constructor(scene: THREE.Scene, look: FestLook, seed: number, most: number) {
    const rnd = makeRng(seed * 131 + 7)
    const home = new Float32Array(most * 3)
    const salt = new Float32Array(most * 4)
    for (let i = 0; i < most; i++) {
      home.set([rnd(), rnd(), rnd()], i * 3)
      // (which kind one is: spread evenly, so that the share holds however many are drawn)
      salt.set([(0.03 + i * 0.618034) % 1, rnd(), rnd(), rnd()], i * 4)
    }
    const card = new THREE.PlaneGeometry(2, 2)
    const g = new THREE.InstancedBufferGeometry()
    g.index = card.index
    g.setAttribute('position', card.getAttribute('position'))
    g.setAttribute('aHome', new THREE.InstancedBufferAttribute(home, 3))
    g.setAttribute('aSalt', new THREE.InstancedBufferAttribute(salt, 4))
    g.instanceCount = most
    this.uniforms = {
      uTime: { value: 0 }, uLevel: { value: 1 }, uShare: { value: look.share },
      uGo: { value: new THREE.Vector3(...look.go) },
      uPaper: { value: look.paper.map((c) => new THREE.Color(c)) },
      uFlake: { value: new THREE.Color(look.flakeColor) },
      uLight: { value: new THREE.Color(1, 1, 1) },
    }
    // (cut out and not blended: nothing to sort, and it lies right before and behind the crowd)
    const m = new THREE.ShaderMaterial({
      name: 'festival-confetti', defines: { FLAKE: FLAKE[look.flake] }, uniforms: this.uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.DoubleSide,
    })
    const mesh = (this.mesh = new THREE.Mesh(g, m))
    mesh.name = 'festival-confetti'
    mesh.frustumCulled = false
    const sun = scene.getObjectByName('city-sun')
    const sky = scene.getObjectByName('city-sky')
    const light = this.uniforms.uLight.value
    mesh.onBeforeRender = () => {
      if (!(sun instanceof THREE.DirectionalLight) || !(sky instanceof THREE.HemisphereLight)) return
      const a = sun.intensity * 0.2
      const b = sky.intensity * 0.34
      light.setRGB(sun.color.r * a + sky.color.r * b, sun.color.g * a + sky.color.g * b, sun.color.b * a + sky.color.b * b)
    }
  }

  update(dt: number, level: number): void {
    this.uniforms.uTime.value += dt
    this.uniforms.uLevel.value = level
    this.mesh.visible = level > 0 && this.mesh.geometry.instanceCount > 0
  }

  dispose(): void {
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}

// The particles in a city's air: one instanced draw call, moved wholly in the vertex shader. They live in a box that goes
// along with the camera and wrap at its sides, where they are faded out.
import * as THREE from 'three'
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import type { CityAir } from './air.ts'
import { DRIFT, DRIFT_BOX, type DriftShape } from './looks.ts'

const BOX = [DRIFT_BOX.x, DRIFT_BOX.y, DRIFT_BOX.z].map((v) => v.toFixed(1)).join(', ')

const VERTEX = /* glsl */ `
attribute vec3 aHome;
attribute vec4 aSalt;
uniform float uTime;
uniform vec3 uGo;
uniform vec4 uDrift; // sway, smallest, largest, share of the other kind
uniform float uFogK;
varying vec2 vP;
varying float vOther;
varying float vSalt;
varying float vLevel;
varying float vTurn;
void main() {
  const vec3 box = vec3(${BOX});
  vP = position.xy;
  vSalt = aSalt.y;
  vOther = step(aSalt.x, uDrift.w);
  float w = uTime * (0.5 + aSalt.y * 0.7) + aSalt.z * 6.28;
  vec3 p = aHome * box + uGo * uTime * (0.65 + 0.7 * aSalt.w) + vec3(sin(w), 0.4 * sin(w * 1.3 + 2.0), cos(w * 0.8)) * uDrift.x;
  p.xz = mod(p.xz - cameraPosition.xz + box.xz * 0.5, box.xz) - box.xz * 0.5;
  p.y = mod(p.y, box.y);
  float edge = 1.0 - smoothstep(0.36, 0.49, max(abs(p.x) / box.x, abs(p.z) / box.z));
  float high = p.y / box.y;
  float size = mix(uDrift.y, uDrift.z, aSalt.w);
  float a = 0.0;
  vec2 card = position.xy;
  vTurn = 1.0;
#if SHAPE == 1
  // mist lies on the ground, wide and thin
  p.y = mix(p.y, 0.5 + aSalt.y * 0.8, vOther);
  high = mix(high, 0.3, vOther);
  size = mix(size, 3.2 + 2.0 * aSalt.w, vOther);
  card.y *= mix(1.0, 0.3, vOther);
#endif
#if SHAPE == 3
  // tumbling: turned in the picture, and seen from ever another side
  a = w * 1.7;
  vTurn = cos(uTime * (1.6 + aSalt.y * 2.0) + aSalt.z * 9.0);
  card.x *= 0.25 + 0.75 * abs(vTurn);
#endif
  p.xz += cameraPosition.xz;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  float d = length(mv.xyz);
  mv.xy += mat2(cos(a), sin(a), -sin(a), cos(a)) * card * size;
  float haze = exp(-uFogK * uFogK * d * d);
  float nearest = mix(2.0, 5.0, SHAPE == 1 ? vOther : 0.0);
  vLevel = edge * smoothstep(0.0, 0.05, high) * (1.0 - smoothstep(0.7, 0.98, high)) * haze * smoothstep(nearest, nearest * 2.0, d);
#if SHAPE == 0
  vLevel *= mix(0.55 + 0.45 * sin(uTime * (3.0 + aSalt.y * 5.0) + aSalt.z * 40.0), 1.0, vOther);
#elif SHAPE == 2
  vLevel *= 0.5 + 0.5 * sin(uTime * (0.6 + aSalt.y) + aSalt.z * 40.0);
#endif
  gl_Position = projectionMatrix * mv;
}`

const FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uOther;
uniform vec3 uLight;
uniform vec2 uLook; // glow, alpha
varying vec2 vP;
varying float vOther;
varying float vSalt;
varying float vLevel;
varying float vTurn;
void main() {
  float r = length(vP);
  float spot = 1.0 - smoothstep(0.35, 1.0, r);
  float glow = uLook.x;
  vec3 c = mix(uColor, uOther, vOther);
#if SHAPE == 0
  // white-hot in the middle; ash neither shines nor is round
  glow *= 1.0 - vOther;
  spot = mix(spot * spot, 1.0 - smoothstep(0.55, 0.75, abs(vP.x) + abs(vP.y) * (1.0 + vSalt)), vOther);
  c = mix(c + vec3(0.9, 0.55, 0.2) * (1.0 - smoothstep(0.0, 0.45, r)) * (1.0 - vOther), c, vOther);
#elif SHAPE == 1
  float arms = 0.5 + 0.5 * cos(6.0 * atan(vP.y, vP.x));
  spot = mix(1.0 - smoothstep(0.3 + 0.35 * arms, 0.55 + 0.45 * arms, r), (1.0 - smoothstep(0.0, 1.0, r)) * 0.16, vOther);
#elif SHAPE == 2
  spot *= spot;
#elif SHAPE == 3
  // a petal with a notch, or a pointed leaf with its rib
  float petal = length(vec2(vP.x * 1.25, vP.y + 0.25 * vP.x * vP.x)) + 0.35 * smoothstep(0.25, 0.0, abs(vP.x)) * smoothstep(0.3, 1.0, vP.y);
  float leaf = abs(vP.x) * 2.1 + vP.y * vP.y;
  float shape = mix(petal, leaf, vOther);
  spot = 1.0 - smoothstep(0.78, 0.98, shape);
  c *= (0.8 + 0.2 * vTurn) * (1.0 - 0.25 * vOther * (1.0 - smoothstep(0.0, 0.1, abs(vP.x)))) * (0.8 + 0.4 * vSalt);
#endif
  float a = spot * vLevel * uLook.y;
  if (a < 0.004) discard;
  gl_FragColor = vec4(c * mix(uLight, vec3(1.8), glow), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // laid over what is behind it, or added to it as far as it shines
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - glow));
}`

const SHAPE: Readonly<Record<DriftShape, number>> = { ember: 0, snow: 1, dust: 2, petal: 3 }

export type Drift = THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>

export function makeDrift(faction: FactionId, seed: number, most: number, time: THREE.IUniform<number>, air: CityAir): Drift {
  const look = DRIFT[faction]
  const rnd = makeRng(seed + 911)
  const home = new Float32Array(most * 3)
  const salt = new Float32Array(most * 4)
  for (let i = 0; i < most; i++) {
    home.set([rnd(), rnd(), rnd()], i * 3)
    // the first number decides which kind one is: spread evenly, so that the share holds however many are drawn
    salt.set([(0.03 + i * 0.618034) % 1, rnd(), rnd(), rnd()], i * 4)
  }
  const card = new THREE.PlaneGeometry(2, 2)
  const g = new THREE.InstancedBufferGeometry()
  g.index = card.index
  g.setAttribute('position', card.getAttribute('position'))
  g.setAttribute('aHome', new THREE.InstancedBufferAttribute(home, 3))
  g.setAttribute('aSalt', new THREE.InstancedBufferAttribute(salt, 4))
  g.instanceCount = most
  const m = new THREE.ShaderMaterial({
    name: 'city-drift',
    defines: { SHAPE: SHAPE[look.shape] },
    uniforms: {
      ...air.uniforms, uTime: time,
      uGo: { value: new THREE.Vector3(...look.go) },
      uDrift: { value: new THREE.Vector4(look.sway, look.size[0], look.size[1], look.share) },
      uColor: { value: new THREE.Color(look.color) },
      uOther: { value: new THREE.Color(look.other) },
      uLook: { value: new THREE.Vector2(look.glow, look.alpha) },
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  })
  const mesh = new THREE.Mesh(g, m)
  mesh.name = 'city-drift'
  mesh.frustumCulled = false
  mesh.renderOrder = 8
  mesh.onBeforeRender = () => air.read()
  return mesh
}

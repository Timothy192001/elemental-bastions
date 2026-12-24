// The weather in front of the sky. Every layer is one instanced draw call moved entirely on the graphics
// card: the processor only writes a clock and how far the wind has blown. All of them are placed in a box
// of air that follows the camera and wraps round, so a city of any size has the same small cost.
import * as THREE from 'three'
import { SPRITES, STRIP_SEGMENTS, WEATHER_BUDGET, instanceSeeds, type ParticleLook, type ShaftLook, type WeatherLook } from './presets.ts'

/** Uniforms every layer of one city shares. */
export interface SharedUniforms {
  uTime: { value: number }
  /** Metres the wind has blown, x and z. */
  uBlown: { value: THREE.Vector2 }
  /** Where the city is: x, z, radius (0: everywhere). */
  uArea: { value: THREE.Vector3 }
  uFloor: { value: number }
  uSun: { value: THREE.Vector3 }
  uStrength: { value: number }
  uBox: { value: number }
}

export type WeatherLayer = THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>

const COMMON = `
uniform float uTime;
uniform vec2 uBlown;
uniform vec3 uArea;
uniform float uFloor;
uniform vec3 uSun;
uniform float uStrength;
uniform float uBox;
attribute vec4 aSeed;
// the same air again every b metres, always the copy nearest the camera
vec2 wrap(vec2 p, float b) { return cameraPosition.xz + mod(p - cameraPosition.xz + b * 0.5, b) - b * 0.5; }
float inArea(vec2 p) { return uArea.z > 0.0 ? 1.0 - smoothstep(uArea.z * 0.82, uArea.z, distance(p, uArea.xy)) : 1.0; }
float edgeFade(vec2 p, float b) { return 1.0 - smoothstep(b * 0.34, b * 0.5, distance(p, cameraPosition.xz)); }
float rand(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
`

/** Colour and cover come out multiplied together: `solid` 0 only adds light, 1 covers. */
const OUTPUT = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb *= gl_FragColor.a;
  gl_FragColor.a *= solid;
`

function material(name: string, uniforms: Record<string, THREE.IUniform>, vertexShader: string, fragmentShader: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name,
    uniforms,
    vertexShader: COMMON + vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  })
}

function layer(name: string, seed: number, id: number, most: number, segments: number, mat: THREE.ShaderMaterial): WeatherLayer {
  const plane = new THREE.PlaneGeometry(1, 1, segments, 1)
  const g = new THREE.InstancedBufferGeometry()
  g.index = plane.index
  g.setAttribute('position', plane.getAttribute('position'))
  g.setAttribute('uv', plane.getAttribute('uv'))
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(instanceSeeds(seed, id, most), 4))
  g.instanceCount = most
  const m = new THREE.Mesh(g, mat)
  m.name = name
  // placed by the shader round whatever camera draws it
  m.frustumCulled = false
  return m
}

const rgb = (hex: number, k = 1): THREE.Color => new THREE.Color(hex).multiplyScalar(k)

// ---------------------------------------------------------------- snow, dust, embers, seeds

const PARTICLE_VERTEX = `
uniform vec2 uWind;
uniform vec4 uMove;  // rise, sway, streak, alpha
uniform vec2 uSize;
uniform vec4 uKind;  // sprite, other sprite, share of others, heat
uniform vec3 uColorA; uniform vec3 uColorB; uniform vec3 uColorAlt;
uniform vec3 uShine; // gain, scatter, solid
varying vec2 vUv;
varying vec4 vColor;
varying float vSolid;
void main() {
  float id = aSeed.x * 7.0 + aSeed.w * 3.0;
  float pace = 0.7 + 0.6 * rand(id + 1.0);
  float other = step(rand(id + 2.0), uKind.z);
  // ash drifts down past the rising embers
  float rise = uMove.x * pace * mix(1.0, -0.3, other * uKind.w);
  float tall = uBox * 0.6;

  float w1 = 0.5 + 0.9 * rand(id + 3.0);
  float w2 = 0.4 + 0.8 * rand(id + 4.0);
  float a1 = uTime * w1 + aSeed.w * 6.2832;
  float a2 = uTime * w2 + aSeed.y * 6.2832;
  vec2 sway = vec2(sin(a1) + 0.4 * sin(a1 * 2.3), cos(a2) + 0.4 * sin(a2 * 1.9)) * uMove.y;
  vec3 speed = vec3(uWind.x * pace + cos(a1) * w1 * uMove.y, rise, uWind.y * pace - sin(a2) * w2 * uMove.y);

  vec3 p;
  p.xz = wrap(aSeed.xy * uBox + uBlown * pace + sway, uBox);
  float bottom = max(cameraPosition.y - tall * 0.45, uFloor);
  p.y = bottom + mod(aSeed.z * tall + rise * uTime - bottom, tall);

  vec3 toEye = cameraPosition - p;
  float dist = length(toEye);
  toEye /= max(dist, 1e-3);
  float size = mix(uSize.x, uSize.y, pow(rand(id + 5.0), 2.2));
  // never thinner than about a pixel: smaller ones get fainter instead of flickering
  float least = dist * 0.0016;
  float thin = min(1.0, size / least);
  size = max(size, least);

  // turning slowly in the air, or drawn out along the way it flies
  float turn = aSeed.w * 6.2832 + uTime * (rand(id + 6.0) - 0.5) * 1.6;
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 axisX = right * cos(turn) + up * sin(turn);
  vec3 axisY = up * cos(turn) - right * sin(turn);
  float pull = 1.0;
  vec3 seen = speed - toEye * dot(speed, toEye);
  float fast = length(seen);
  if (uMove.z * fast > size * 0.4) {
    axisY = seen / fast;
    axisX = normalize(cross(axisY, toEye));
    pull = 1.0 + uMove.z * fast / size;
  }
  p += (axisX * position.x + axisY * position.y * pull) * size * 2.0;

  float share = (p.y - uFloor) / tall;
  float level = (p.y - bottom) / tall;
  float a = uMove.w * thin * thin;
  a *= edgeFade(p.xz, uBox) * inArea(p.xz);
  a *= smoothstep(0.0, 0.06, level) * (1.0 - smoothstep(0.82, 1.0, level));
  // one right at the lens would fill the picture
  a *= smoothstep(0.5, 1.8, dist);
  a /= sqrt(pull);

  float mixK = rand(id + 7.0);
  vec3 color = mix(uColorA, uColorB, mixK);
  float gain = uShine.x;
  if (uKind.w > 0.0 && other < 0.5) {
    float cooled = clamp(share * 1.5 + mixK * 0.5, 0.0, 1.0);
    color = mix(uColorA, uColorB, cooled);
    float flicker = 0.75 + 0.25 * sin(uTime * (9.0 + 8.0 * mixK) + id * 40.0);
    gain *= flicker * mix(1.0, 0.35, cooled);
  }
  float against = pow(max(dot(-toEye, uSun), 0.0), 4.0);
  gain *= mix(1.0, 0.45 + 2.1 * against, uShine.y);
  color = mix(color * gain, uColorAlt * mix(gain, 1.0, uKind.w), other);

  vColor = vec4(color, a * uStrength);
  vSolid = mix(uShine.z, 1.0, other);
  vUv = vec2((uv.x + mix(uKind.x, uKind.y, other)) * 0.25, uv.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`

const PARTICLE_FRAGMENT = `
uniform sampler2D uSprites;
varying vec2 vUv;
varying vec4 vColor;
varying float vSolid;
void main() {
  float a = vColor.a * texture2D(uSprites, vUv).r;
  if (a < 0.004) discard;
  float solid = vSolid;
  gl_FragColor = vec4(vColor.rgb, a);
  ${OUTPUT}
}`

export function makeParticles(look: WeatherLook, shared: SharedUniforms, sprites: THREE.Texture): WeatherLayer {
  const p: ParticleLook = look.particles
  const mat = material(
    'FactionParticles',
    {
      ...shared,
      uSprites: { value: sprites },
      uWind: { value: new THREE.Vector2(look.wind.x, look.wind.z).multiplyScalar(look.wind.speed) },
      uMove: { value: new THREE.Vector4(p.rise, p.sway, p.streak, p.alpha) },
      uSize: { value: new THREE.Vector2(p.size[0], p.size[1]) },
      uKind: { value: new THREE.Vector4(SPRITES.indexOf(p.sprite), SPRITES.indexOf(p.alt.sprite), p.alt.share, p.heat) },
      uColorA: { value: rgb(p.colorA) },
      uColorB: { value: rgb(p.colorB) },
      uColorAlt: { value: rgb(p.alt.color) },
      uShine: { value: new THREE.Vector3(p.gain, p.scatter, p.solid) },
    },
    PARTICLE_VERTEX,
    PARTICLE_FRAGMENT,
  )
  const m = layer('faction-particles', look.seed, 0, WEATHER_BUDGET.high.particles, 1, mat)
  m.renderOrder = 6
  return m
}

// ---------------------------------------------------------------- sunbeams and veils of hot air

const SHAFT_VERTEX = `
uniform vec3 uAxis;
uniform vec4 uShape;  // width from, to, length, alpha
uniform float uBeam;  // 1 sunbeam, 0 veil
varying vec2 vUv;
varying vec2 vLook;   // this one's own place in the noise, its brightness
void main() {
  float b = uBox * 2.0;
  vec3 foot;
  // beams stand still in the city; hot air wanders a little
  foot.xz = wrap(aSeed.xy * b + (1.0 - uBeam) * uBlown * 0.25, b);
  foot.y = uFloor - 0.3;
  float along = position.y + 0.5;
  vec3 mid = foot + uAxis * uShape.z * 0.5;
  vec3 toEye = cameraPosition - mid;
  vec3 side = cross(uAxis, toEye);
  float away = length(side);
  side /= max(away, 1e-3);
  float width = mix(uShape.x, uShape.y, aSeed.z);
  // light through a gap spreads a little on its way down
  float spread = mix(1.0, 1.25 - along * 0.5, uBeam);
  vec3 p = foot + uAxis * uShape.z * along + side * position.x * width * spread;

  vec3 ray = normalize(p - cameraPosition);
  float a = uShape.w * (0.55 + 0.45 * aSeed.w);
  a *= edgeFade(foot.xz, b) * inArea(foot.xz);
  a *= smoothstep(1.5, 7.0, away);
  // beams come and go as thin cloud passes
  a *= 0.7 + 0.3 * sin(uTime * (0.1 + 0.14 * aSeed.w) + aSeed.z * 6.2832);
  a *= mix(1.0, 0.4 + 1.5 * pow(max(dot(ray, uSun), 0.0), 3.0), uBeam);
  vUv = vec2(position.x + 0.5, along);
  vLook = vec2(aSeed.w * 13.7 + aSeed.x, a * uStrength);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`

const SHAFT_FRAGMENT = `
uniform sampler2D uNoise;
uniform float uTime;
uniform float uBeam;
uniform float uFlow;
uniform vec3 uColor;
varying vec2 vUv;
varying vec2 vLook;
void main() {
  float x = vUv.x * 2.0 - 1.0;
  float edge = 1.0 - x * x;
  edge *= edge;
  float a;
  if (uBeam > 0.5) {
    // finer rays inside the beam, dust sinking through it
    float rays = texture2D(uNoise, vec2(vUv.x * 0.22 + vLook.x, vLook.x * 0.37 + uTime * 0.004)).r;
    float dust = texture2D(uNoise, vec2(vUv.x * 0.4 + vLook.x, vUv.y * 1.6 + uTime * uFlow)).a;
    a = edge * smoothstep(0.2, 0.75, rays) * (0.65 + 0.7 * dust);
    a *= smoothstep(0.0, 0.16, vUv.y) * (1.0 - smoothstep(0.4, 1.0, vUv.y));
  } else {
    float bent = texture2D(uNoise, vec2(vUv.x * 0.5 + vLook.x, vUv.y * 0.3 - uTime * uFlow * 0.35)).a - 0.5;
    float warm = texture2D(uNoise, vec2(vUv.x * 0.8 + bent * 0.12 + vLook.x, vUv.y * 0.22 - uTime * uFlow * 0.5)).g;
    a = edge * smoothstep(0.45, 0.95, warm) * smoothstep(0.0, 0.2, vUv.y) * pow(1.0 - vUv.y, 1.5) * 2.0;
  }
  a = clamp(a * vLook.y, 0.0, 1.0);
  if (a < 0.002) discard;
  float solid = 0.0;
  gl_FragColor = vec4(uColor, a);
  ${OUTPUT}
}`

export function makeShafts(look: WeatherLook, s: ShaftLook, shared: SharedUniforms, noise: THREE.Texture): WeatherLayer {
  const beam = s.kind === 'beam'
  const mat = material(
    'FactionShafts',
    {
      ...shared,
      uNoise: { value: noise },
      uAxis: { value: beam ? new THREE.Vector3(...look.light.sunDirection) : new THREE.Vector3(0, 1, 0) },
      uShape: { value: new THREE.Vector4(s.width[0], s.width[1], s.length, s.alpha) },
      uBeam: { value: beam ? 1 : 0 },
      uFlow: { value: s.flow },
      uColor: { value: rgb(s.color, 1.4) },
    },
    SHAFT_VERTEX,
    SHAFT_FRAGMENT,
  )
  const m = layer('faction-shafts', look.seed, 1, WEATHER_BUDGET.high.shafts, 1, mat)
  m.renderOrder = 4
  return m
}

// ---------------------------------------------------------------- the aurora

const AURORA_VERTEX = `
uniform float uAlpha;
varying vec2 vUv;
varying vec3 vLook; // place in the noise, brightness, how slanted it is seen
void main() {
  // a curtain hung high over the land, seen from underneath: its folds come from real perspective
  float s = position.x * 2.0;
  float t = uTime * 0.05;
  float k = aSeed.x * 6.2832;
  vec2 way = vec2(sin(aSeed.y * 0.9 - 0.45), cos(aSeed.y * 0.9 - 0.45));
  vec2 foot = way * (2.1 + aSeed.z * 1.7) + vec2(way.y, -way.x) * s * 4.6;
  foot += way * (sin(s * 2.6 + k + t) * 0.55 + sin(s * 6.1 - k + t * 1.7) * 0.2);
  foot += vec2(way.y, -way.x) * sin(s * 5.0 + k * 2.0 - t * 1.3) * 0.22;
  float tall = 1.9 + 0.7 * sin(s * 3.1 + k * 3.0 + t * 0.8);
  // it hangs away from the twilight, where the sky is darkest
  vec2 dark = -normalize(uSun.xz);
  vec2 at = vec2(foot.x * dark.y + foot.y * dark.x, foot.y * dark.y - foot.x * dark.x);
  vec3 p = vec3(at.x, 0.95 + (position.y + 0.5) * tall, at.y);
  vUv = vec2(s, position.y + 0.5);
  float ends = 1.0 - smoothstep(0.55, 1.0, abs(s));
  vLook = vec3(aSeed.w * 7.3, uAlpha * uStrength * ends * (0.6 + 0.4 * aSeed.w), normalize(p).y);
  vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * p * 10.0, 1.0);
  // as far off as the sky itself
  gl_Position = clip.xyww;
}`

const AURORA_FRAGMENT = `
uniform sampler2D uNoise;
uniform float uTime;
uniform vec3 uLow;
uniform vec3 uHigh;
varying vec2 vUv;
varying vec3 vLook;
void main() {
  float x = vUv.x + vLook.x;
  float broad = texture2D(uNoise, vec2(x * 0.16 + uTime * 0.004, vLook.x * 0.3 + uTime * 0.006)).r;
  float rays = texture2D(uNoise, vec2(x * 1.15 - uTime * 0.006, vUv.y * 0.05 + uTime * 0.01)).r;
  float fine = texture2D(uNoise, vec2(x * 3.1 + uTime * 0.011, vUv.y * 0.04)).a;
  // each ray reaches its own height
  float reach = 0.25 + 0.75 * rays;
  float y = vUv.y / reach;
  float body = smoothstep(0.0, 0.1, vUv.y) * exp(-y * 2.6) * (1.0 - smoothstep(0.6, 1.0, vUv.y));
  float a = body * smoothstep(0.28, 0.75, broad) * (0.45 + 0.8 * rays * (0.6 + 0.8 * fine));
  a *= vLook.y * smoothstep(0.04, 0.24, vLook.z);
  if (a < 0.002) discard;
  vec3 col = mix(uLow, uHigh, smoothstep(0.12, 0.6, vUv.y + (1.0 - rays) * 0.12));
  // takes a little of the blue behind it away, or green light over a blue sky turns cyan
  float solid = 0.6;
  gl_FragColor = vec4(col * 1.7, clamp(a, 0.0, 1.0));
  ${OUTPUT}
}`

export function makeAurora(look: WeatherLook, a: NonNullable<WeatherLook['aurora']>, shared: SharedUniforms, noise: THREE.Texture): WeatherLayer {
  const mat = material(
    'FactionAurora',
    { ...shared, uNoise: { value: noise }, uAlpha: { value: a.alpha }, uLow: { value: rgb(a.low) }, uHigh: { value: rgb(a.high) } },
    AURORA_VERTEX,
    AURORA_FRAGMENT,
  )
  const m = layer('faction-aurora', look.seed, 2, WEATHER_BUDGET.high.curtains, STRIP_SEGMENTS, mat)
  // behind every other see-through thing
  m.renderOrder = -10
  return m
}

// ---------------------------------------------------------------- ribbons of wind

const WIND_VERTEX = `
uniform vec2 uWind;
uniform float uAlpha;
varying vec2 vUv;
varying float vA;
vec3 pathAt(float s, vec3 head, vec2 way, float k, float size) {
  vec2 across = vec2(-way.y, way.x);
  // a long lazy corkscrew that opens toward its tail
  float turn = s * (2.4 + 2.2 * aSeed.w) + k;
  float open = size * (0.25 + 0.75 * s);
  vec3 p = head;
  p.xz -= way * s * (11.0 + 9.0 * aSeed.z);
  p.xz += across * (sin(turn) * open + sin(s * 9.0 + k * 2.0 + uTime) * 0.1);
  p.y += cos(turn) * open * 0.55 + sin(s * 6.0 - uTime * 0.8 + k) * 0.12;
  return p;
}
void main() {
  vec2 way = normalize(uWind);
  float b = uBox * 2.2;
  float pace = 1.25 + 0.6 * aSeed.w;
  float k = aSeed.z * 6.2832;
  vec3 head;
  head.xz = wrap(aSeed.xy * b + uBlown * pace, b);
  float bottom = max(cameraPosition.y - 5.0, uFloor + 1.2);
  head.y = bottom + aSeed.w * 10.0;
  float s = position.x + 0.5;
  float size = 0.5 + 1.1 * aSeed.z;
  vec3 p = pathAt(s, head, way, k, size);
  vec3 on = pathAt(s + 0.02, head, way, k, size) - p;
  vec3 toEye = cameraPosition - p;
  float dist = length(toEye);
  vec3 side = cross(normalize(on), toEye);
  side /= max(length(side), 1e-3);
  float width = (0.05 + 0.11 * aSeed.x) * sin(3.1416 * pow(clamp(s, 0.0, 1.0), 0.6)) + 0.004;
  float least = dist * 0.0014;
  float thin = min(1.0, width / least);
  p += side * position.y * 2.0 * max(width, least);
  // each one shows for a while, then the air is clear again
  float show = smoothstep(-0.3, 0.5, sin(uTime * (0.35 + 0.3 * aSeed.y) + k * 3.0));
  vA = uAlpha * thin * show * edgeFade(head.xz, b) * edgeFade(p.xz, b * 1.4) * inArea(p.xz);
  vA *= smoothstep(1.5, 5.0, dist) * uStrength;
  vUv = vec2(s, uv.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`

const WIND_FRAGMENT = `
uniform vec3 uColor;
varying vec2 vUv;
varying float vA;
void main() {
  float y = vUv.y * 2.0 - 1.0;
  float a = vA * (1.0 - y * y) * smoothstep(0.0, 0.12, vUv.x) * pow(1.0 - vUv.x, 1.3);
  if (a < 0.003) discard;
  float solid = 0.55;
  gl_FragColor = vec4(uColor, a);
  ${OUTPUT}
}`

export function makeStreamers(look: WeatherLook, s: NonNullable<WeatherLook['streamers']>, shared: SharedUniforms): WeatherLayer {
  const mat = material(
    'FactionWind',
    {
      ...shared,
      uWind: { value: new THREE.Vector2(look.wind.x, look.wind.z) },
      uAlpha: { value: s.alpha },
      uColor: { value: rgb(s.color) },
    },
    WIND_VERTEX,
    WIND_FRAGMENT,
  )
  const m = layer('faction-wind', look.seed, 3, WEATHER_BUDGET.high.streamers, STRIP_SEGMENTS, mat)
  m.renderOrder = 5
  return m
}

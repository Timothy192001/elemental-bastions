// The sky over the city: one dome, one draw, moved by uniforms alone. Sun, clouds, moon and stars for everybody;
// Tide's aurora and Flame's smoke lit from below by how much of each the hour's look asks for.
import * as THREE from 'three'
import { LOOK_COLORS, type CityLight, type DayVariation } from './phases.ts'

/** Steps through the aurora's curtains, and cloud layers, per quality. */
export const SKY_DETAIL = { low: { steps: 7, clouds: 2 }, medium: { steps: 12, clouds: 3 }, high: { steps: 20, clouds: 4 } } as const

const VERT = `varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  // on the far plane, whatever the camera's reach
  gl_Position = p.xyww;
}`

const FRAG = `uniform sampler2D uNoise;
uniform vec3 uZenith; uniform vec3 uMid; uniform vec3 uHorizon; uniform vec3 uGlow; uniform vec3 uFog;
uniform vec3 uCloudLit; uniform vec3 uCloudShade; uniform vec3 uSun; uniform vec3 uMoon;
uniform vec3 uSunDir; uniform vec3 uMoonDir; uniform vec3 uKeyDir;
uniform float uCover; uniform float uStars; uniform float uAurora; uniform float uEmber; uniform float uHalo;
uniform float uSunPower; uniform float uMoonPower;
uniform float uTime; uniform float uTurn; uniform float uSteps; uniform float uLayers;
uniform vec2 uShift;
varying vec3 vDir;

float hash(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}

// Stars sit in the cells of a grid through which the sky's sphere cuts; most cells are empty.
vec3 starField(vec3 d, float n, float few) {
  vec3 q = d * n;
  vec3 c = floor(q);
  float h = hash(c);
  if (h < few) return vec3(0.0);
  vec3 at = normalize(c + 0.3 + 0.4 * vec3(hash(c + 7.1), hash(c + 13.7), hash(c + 21.3))) * n;
  float off = length(at - q);
  float size = 0.05 + 0.09 * pow(hash(c + 3.3), 6.0);
  float soft = max(size, length(fwidth(q)) * 0.55);
  float mag = pow(hash(c + 5.5), 3.0) * 1.6 + 0.16;
  float blink = 0.8 + 0.2 * sin(uTime * (1.5 + 3.0 * hash(c + 9.9)) + h * 90.0);
  vec3 tint = mix(vec3(0.72, 0.84, 1.0), vec3(1.0, 0.86, 0.7), hash(c + 17.7));
  return tint * mag * blink * smoothstep(soft, 0.0, off) * (size * size) / (soft * soft) * 2.2;
}

float cloudAt(vec2 p) {
  float v = texture2D(uNoise, p).r * 0.62 + texture2D(uNoise, p * 2.7 + 0.31).g * 0.26;
  if (uLayers > 2.5) v += (texture2D(uNoise, p * 6.1 + 0.7).a - 0.5) * 0.13;
  if (uLayers > 3.5) v += (texture2D(uNoise, p * 13.0).b - 0.5) * 0.06;
  return v;
}

void main() {
  vec3 d = normalize(vDir);
  float up = d.y;
  float high = max(up, 0.0);
  vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.24, high));
  col = mix(col, uZenith, smoothstep(0.14, 0.8, high));

  float toSun = max(dot(d, uSunDir), 0.0);
  float toMoon = max(dot(d, uMoonDir), 0.0);
  float sunUp = smoothstep(-0.18, 0.06, uSunDir.y);
  float moonUp = smoothstep(-0.02, 0.14, uMoonDir.y);
  // the horizon burns where the sun is about to rise or has just gone
  float low = exp(-high * 5.0);
  col += uGlow * sunUp * (pow(toSun, 5.0) * 0.26 * low + pow(toSun, 60.0) * 0.35);

  if (uStars > 0.01 && up > -0.02) {
    float c = cos(uTurn);
    float s = sin(uTurn);
    vec3 r = vec3(c * d.x - s * d.y, s * d.x + c * d.y, d.z);
    float clear = uStars * smoothstep(0.0, 0.22, up) * (1.0 - 0.7 * pow(toMoon, 24.0));
    vec3 far = starField(r, 62.0, 0.8) + starField(r.zxy, 118.0, 0.86) * 0.55;
    // a faint band of far stars, with dust lanes across it
    float band = exp(-pow(dot(r, normalize(vec3(0.35, 0.5, 0.79))) * 3.4, 2.0));
    vec2 bp = r.xy * 0.55 + r.z * 0.21;
    float dust = texture2D(uNoise, bp).r * 0.7 + texture2D(uNoise, bp * 3.1).g * 0.3;
    far += vec3(0.075, 0.082, 0.12) * band * smoothstep(0.25, 0.85, dust);
    col += far * clear;
  }

  if (uAurora > 0.01 && up > 0.02) {
    vec3 light = vec3(0.0);
    float shade = texture2D(uNoise, gl_FragCoord.xy / 128.0 * 7.3).b;
    // each step is a thin sheet of air, higher than the last; folded bands of light run through all of them
    for (float i = 0.0; i < 20.0; i += 1.0) {
      if (i >= uSteps) break;
      float h = (i + shade) / uSteps;
      vec2 p = d.xz / (up + 0.11) * (0.8 + h * 0.62) * 0.11 + uShift * 0.1;
      float bend = texture2D(uNoise, p * 0.7 + vec2(uTime * 0.0016, 0.0)).r;
      float fold = abs(fract(p.x * 1.15 + bend * 1.9 + uTime * 0.002) - 0.5) * 2.0;
      float curtain = pow(max(0.0, 1.0 - fold * 1.7), 3.4);
      float rays = 0.45 + 0.9 * texture2D(uNoise, vec2(p.x * 2.6 + bend * 3.0, p.y * 0.5 + uTime * 0.012)).a;
      float here = smoothstep(0.34, 0.66, texture2D(uNoise, p * 0.45 + vec2(0.4, uTime * 0.0012)).g);
      vec3 hue = mix(vec3(0.06, 1.0, 0.5), vec3(0.08, 0.55, 0.85), smoothstep(0.12, 0.55, h));
      hue = mix(hue, vec3(0.5, 0.14, 0.72), smoothstep(0.5, 1.0, h));
      light += hue * curtain * rays * here * exp(-h * 2.1) * smoothstep(0.0, 0.08, h);
    }
    col += light * uAurora * 2.5 / uSteps * smoothstep(0.02, 0.26, up);
  }

  // the sun's disc, a little wider than life, and the haze round it
  col += uSun * uSunPower * sunUp * (smoothstep(0.99972, 0.99986, toSun) * 5.0 + pow(toSun, 900.0) * 0.5 + pow(toSun, 90.0) * 0.07);
  if (moonUp > 0.0 && uMoonPower > 0.0) {
    vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), uMoonDir));
    vec2 on = vec2(dot(d, side), dot(d, cross(uMoonDir, side))) / 0.03;
    float r = length(on);
    if (toMoon > 0.9 && r < 1.1) {
      float edge = max(fwidth(r), 0.01);
      float disc = 1.0 - smoothstep(1.0 - edge, 1.0 + edge, r);
      vec3 n = vec3(on, sqrt(max(0.0, 1.0 - r * r)));
      float seas = smoothstep(0.42, 0.66, texture2D(uNoise, on * 0.16 + 0.27).r);
      float pits = texture2D(uNoise, on * 0.55 + 0.1).a;
      float day = smoothstep(-0.05, 0.4, dot(n, normalize(vec3(0.62, 0.2, 0.75))));
      vec3 face = uMoon * mix(1.0, 0.5, seas) * (0.8 + 0.35 * pits) * mix(0.05, 1.9, day);
      col = mix(col, face, disc * moonUp);
    }
    col += uGlow * moonUp * (pow(toMoon, 380.0) * 0.55 + pow(toMoon, 26.0) * 0.2) * uHalo;
  }

  if (up > 0.0) {
    vec2 p = d.xz / (up + 0.16) * 0.085 + uShift + vec2(uTime * 0.0009, uTime * 0.0004);
    float v = cloudAt(p);
    float edge = 0.86 - uCover * 0.62;
    float thick = smoothstep(edge, edge + 0.3, v);
    // the side toward the light is thinner that way
    float toward = cloudAt(p + uKeyDir.xz * 0.02);
    float lit = clamp(0.5 + (v - toward) * 4.5 + 0.25 * (1.0 - thick), 0.0, 1.0);
    vec3 cloud = mix(uCloudShade, uCloudLit, lit);
    float rim = thick * (1.0 - thick) * 4.0;
    cloud += uGlow * rim * (sunUp * pow(toSun, 7.0) * 0.5 + moonUp * uHalo * pow(toMoon, 12.0) * 0.75);
    // smoke over fire is brightest underneath and near the ground
    cloud += vec3(1.0, 0.16, 0.025) * uEmber * low * lit * 0.55;
    col = mix(col, cloud, thick * 0.86 * smoothstep(0.015, 0.2, up));
  }

  if (uEmber > 0.01) {
    float roll = texture2D(uNoise, vec2(atan(d.x, d.z) * 0.3183, up * 0.5 - uTime * 0.004)).r;
    float breathe = 0.85 + 0.15 * sin(uTime * 0.7 + roll * 9.0);
    col += vec3(0.85, 0.12, 0.02) * uEmber * exp(-high * 9.0) * smoothstep(0.2, 0.9, roll) * breathe * 0.5;
  }

  // the sky meets the land in the land's own haze
  col = mix(col, uFog, smoothstep(0.075, -0.02, up) * 0.85);
  // a grain too fine to see, against bands in the dark
  col *= 0.985 + 0.03 * texture2D(uNoise, gl_FragCoord.xy / 128.0).b;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

export type CitySky = THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>

export function makeCitySky(noise: THREE.Texture, uTime: { value: number }, vary: DayVariation): CitySky {
  const v = (): { value: THREE.Vector3 } => ({ value: new THREE.Vector3() })
  const n = (value = 0): { value: number } => ({ value })
  const material = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uNoise: { value: noise }, uTime, uShift: { value: new THREE.Vector2(vary.skyX, vary.skyY) },
      uZenith: v(), uMid: v(), uHorizon: v(), uGlow: v(), uFog: v(), uCloudLit: v(), uCloudShade: v(), uSun: v(), uMoon: v(),
      uSunDir: v(), uMoonDir: v(), uKeyDir: v(),
      uCover: n(), uStars: n(), uAurora: n(), uEmber: n(), uHalo: n(), uSunPower: n(), uMoonPower: n(), uTurn: n(), uSteps: n(12), uLayers: n(3),
    },
  })
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), material)
  mesh.name = 'city-sky'
  mesh.frustumCulled = false
  mesh.renderOrder = -100
  mesh.raycast = () => {}
  return mesh
}

const COLOR_UNIFORM = { zenith: 'uZenith', mid: 'uMid', horizon: 'uHorizon', glow: 'uGlow', fog: 'uFog', cloudLit: 'uCloudLit', cloudShade: 'uCloudShade', sun: 'uSun', moon: 'uMoon' } as const

export function dressSky(sky: CitySky, l: CityLight): void {
  const u = sky.material.uniforms
  for (const c of LOOK_COLORS) if (c in COLOR_UNIFORM) u[COLOR_UNIFORM[c as keyof typeof COLOR_UNIFORM]].value.set(...l[c])
  u.uSunDir.value.set(...l.sunDir)
  u.uMoonDir.value.set(...l.moonDir)
  u.uKeyDir.value.set(...l.keyDir)
  u.uCover.value = l.cloudCover
  u.uStars.value = l.stars
  u.uAurora.value = l.aurora
  u.uEmber.value = l.ember
  u.uHalo.value = l.moonHalo
  u.uSunPower.value = l.sunPower
  u.uMoonPower.value = l.moonPower
  u.uTurn.value = (l.hour / 24) * Math.PI * 2
}

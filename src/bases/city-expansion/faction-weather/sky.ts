// The sky: one full-screen pair of triangles behind everything, so it needs no size, no camera and never
// meets the far plane. Drawn after the solid things, so a wall in front of it costs nothing.
import * as THREE from 'three'
import type { WeatherLook } from './presets.ts'

const VERTEX = `
varying vec3 vRay;
void main() {
  // the ray through this corner of the picture, in world space
  vec4 eye = inverse(projectionMatrix) * vec4(position.xy, 1.0, 1.0);
  vRay = transpose(mat3(viewMatrix)) * (eye.xyz / eye.w);
  gl_Position = vec4(position.xy, 1.0, 1.0);
}`

const FRAGMENT = `
uniform sampler2D uNoise;
uniform float uTime;
uniform vec3 uSun;
uniform vec3 uZenith; uniform vec3 uMid; uniform vec3 uHorizon; uniform vec3 uGround;
uniform vec3 uGlow; uniform vec3 uSunColor; uniform float uDisc; uniform float uStars;
uniform vec3 uCloudLit; uniform vec3 uCloudShade;
uniform vec4 uCloud;   // cover, puff, alpha, underlight
uniform vec4 uDrift;   // cloud offset (x, z) of this city, distance blown (x, z)
uniform float uShimmer;
uniform float uDetail; // 1..3
varying vec3 vRay;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float cloudShape(vec2 p) {
  vec4 a = texture2D(uNoise, p * 0.11);
  float heaps = a.r * 0.62 + a.b * 0.38;
  // cirrus: the ridges, drawn out along one side
  float thin = texture2D(uNoise, vec2(p.x * 0.05, p.y * 0.17)).g * 0.6 + a.r * 0.4;
  return mix(thin, heaps, uCloud.y);
}

float cloudAt(vec2 p) {
  float n = cloudShape(p);
  if (uDetail > 1.5) {
    vec4 b = texture2D(uNoise, p * 0.43 + uTime * 0.0016);
    n += (mix(b.g, b.b, uCloud.y) - 0.5) * 0.2;
  }
  if (uDetail > 2.5) n += (texture2D(uNoise, p * 1.37 - uTime * 0.003).b - 0.5) * 0.08;
  float edge = 0.86 - uCloud.x * 0.62;
  return smoothstep(edge, edge + mix(0.42, 0.24, uCloud.y), n);
}

// the direction as a place on one of six faces, so stars are the same size all over
float starField(vec3 d) {
  vec3 a = abs(d);
  vec2 p = a.y > a.x && a.y > a.z ? d.xz / a.y : (a.x > a.z ? d.yz / a.x + 7.0 : d.xy / a.z + 13.0);
  p *= 62.0;
  vec2 cell = floor(p);
  float h = hash(cell);
  if (h < 0.72) return 0.0;
  vec2 at = vec2(hash(cell + 17.3), hash(cell + 41.9)) * 0.7 + 0.15;
  float size = 0.045 + 0.05 * pow(fract(h * 91.7), 6.0);
  float d2 = length(fract(p) - at);
  float bright = 0.25 + 1.5 * pow(fract(h * 53.1), 5.0);
  float twinkle = 0.8 + 0.2 * sin(uTime * (1.5 + 3.0 * fract(h * 17.0)) + h * 40.0);
  return bright * twinkle * exp(-d2 * d2 / (size * size));
}

void main() {
  vec3 dir = normalize(vRay);
  float h = dir.y;
  if (uShimmer > 0.0) {
    // hot air: the horizon wavers, less and less further up
    float wob = texture2D(uNoise, vec2(dot(dir.xz, vec2(1.7, 2.3)), h * 5.0 - uTime * 0.05)).a - 0.5;
    h += wob * 0.03 * uShimmer * exp(-abs(h) * 14.0);
  }
  float up = max(h, 0.0);
  float mu = dot(dir, uSun);
  vec2 flatDir = dir.xz / max(length(dir.xz), 1e-4);
  float side = 0.5 + 0.5 * dot(flatDir, normalize(uSun.xz));

  vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.3, up));
  col = mix(col, uZenith, smoothstep(0.08, 0.85, up));
  // away from the sun the low sky is cooler and darker
  col = mix(col, mix(uMid, uZenith, 0.35), (1.0 - side) * 0.55 * exp(-up * 3.5));
  col += uGlow * (pow(side, 5.0) * exp(-up * 6.5) * 0.7 + pow(max(mu, 0.0), 7.0) * 0.4);

  if (uStars > 0.0) {
    float dark = uStars * smoothstep(0.1, 0.55, up + (1.0 - side) * 0.12);
    col += vec3(0.86, 0.92, 1.0) * starField(dir) * dark;
  }

  float cloud = 0.0;
  if (h > 0.01) {
    // a flat deck of cloud overhead, curved down a little toward the horizon
    vec2 p = dir.xz / (h + 0.13) * 1.6 + uDrift.xy;
    vec2 low = p + uDrift.zw;
    cloud = cloudAt(low);
    float deep = cloud;
    // how much cloud the light comes through on its way here
    vec2 lean = normalize(uSun.xz) * 0.42;
    float through = smoothstep(0.35, 0.95, cloudShape(low + lean));
    if (uDetail > 1.5) through = through * 0.6 + 0.4 * smoothstep(0.35, 0.95, cloudShape(low + lean * 0.45));
    if (uDetail > 2.5) {
      // a second, higher and slower deck
      float far = cloudAt(p * 0.55 + uDrift.zw * 0.35 + 3.7) * 0.5;
      cloud = max(cloud, far * (1.0 - cloud));
    }
    float lit = exp(-through * 1.5) * mix(1.0, 0.62, deep * uCloud.y);
    vec3 c = mix(uCloudShade, uCloudLit, lit);
    // thin edges glow with the sun behind them
    c += uSunColor * pow(max(mu, 0.0), 10.0) * (1.0 - deep) * 0.7;
    c += uGlow * uCloud.w * (0.12 + 0.88 * pow(side, 3.0)) * exp(-up * 4.6) * (1.0 - through * 0.75);
    float a = cloud * uCloud.z * smoothstep(0.015, 0.16, h);
    // far cloud takes on the colour of the air
    c = mix(col, c, smoothstep(0.0, 0.3, h) * 0.75 + 0.25);
    col = mix(col, c, a);
    cloud = a;
  }

  float bare = 1.0 - cloud * 0.92;
  if (uDisc > 0.0) {
    float disc = smoothstep(0.99985, 0.99992, mu);
    float halo = pow(max(mu, 0.0), 900.0) * 0.5 + pow(max(mu, 0.0), 90.0) * 0.12;
    col += uSunColor * (disc * uDisc + halo * min(uDisc, 6.0) * 0.4) * bare * smoothstep(-0.012, 0.004, h);
  }

  // the haze of the horizon, then the land under it
  col = mix(col, uHorizon + uGlow * pow(side, 5.0) * 0.5, exp(-abs(h) * 26.0) * 0.55);
  if (h < 0.0) col = mix(col, uGround, smoothstep(0.0, 0.2, -h));

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // half a step of noise hides the bands of a smooth sky
  gl_FragColor.rgb += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
}`

export function makeSky(look: WeatherLook, noise: THREE.Texture, time: { value: number }): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const s = look.sky
  const mat = new THREE.ShaderMaterial({
    name: 'FactionSky',
    uniforms: {
      uNoise: { value: noise },
      uTime: time,
      uSun: { value: new THREE.Vector3(...look.skySun) },
      uZenith: { value: new THREE.Color(s.zenith) },
      uMid: { value: new THREE.Color(s.mid) },
      uHorizon: { value: new THREE.Color(s.horizon) },
      uGround: { value: new THREE.Color(s.ground) },
      uGlow: { value: new THREE.Color(s.glow).multiplyScalar(s.glowPower) },
      uSunColor: { value: new THREE.Color(s.sunColor) },
      uDisc: { value: s.disc },
      uStars: { value: s.stars },
      uCloudLit: { value: new THREE.Color(s.cloudLit) },
      uCloudShade: { value: new THREE.Color(s.cloudShade) },
      uCloud: { value: new THREE.Vector4(s.cover, s.puff, s.cloudAlpha, s.underlight) },
      uDrift: { value: new THREE.Vector4() },
      uShimmer: { value: s.shimmer },
      uDetail: { value: 2 },
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat)
  mesh.name = 'faction-sky'
  mesh.frustumCulled = false
  mesh.renderOrder = 900
  return mesh
}

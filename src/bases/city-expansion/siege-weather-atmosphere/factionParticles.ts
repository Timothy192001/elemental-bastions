// The weather's four draws: particles, banks, ribbons of wind, and the veil over the sky. Each is one draw call and
// moves on the graphics card; the processor only writes a few numbers a frame. The first three fill a box of air that goes with the camera
// and repeats, so a giant city costs what a small one does.
//
// Distances the wind has blown are summed on the processor and wrapped where the picture repeats: the wind can change
// speed without anything jumping, and hours of play lose no precision.
import * as THREE from 'three'
import { FLOW_GLSL, OVER_AND_GLOW, noiseUniform } from '../../../game/element-glsl.ts'
import { WIND } from '../../../game/wind.ts'
import { makeRng } from '../../core/index.ts'
import { AIR, SIEGE_WEATHER_BUDGET, SPRITES, ramp, type Mote, type Rgb, type WeatherPreset } from './weatherPresets.ts'

/** Uniforms all of one city's layers share. */
export interface SharedAir {
  /** The city: x, z, radius (0: everywhere). */
  uCity: { value: THREE.Vector3 }
  uFloor: { value: number }
  uWall: { value: number }
  /** Towards the sun. */
  uSun: { value: THREE.Vector3 }
  /** The hour's light on what does not shine by itself. */
  uDay: { value: THREE.Color }
}

/** What a layer is told each frame. */
export interface AirNow {
  dt: number
  intensity: number
  /** m/s, gust included. */
  wind: number
  gust: number
  /** How many to draw; the last few fade in. */
  shown: number
}

export interface AirLayer {
  mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  update: (now: AirNow) => void
}

const TAU = Math.PI * 2
/** Paces are whole tenths, so ten boxes on every one of them is back where it was. */
const REPEAT = 10

const COMMON = /* glsl */ `
uniform vec3 uCity;
uniform float uFloor;
uniform float uWall;
uniform vec3 uSun;
uniform vec3 uDay;
uniform float uShown;
attribute vec4 aSeed;
const vec2 WIND = vec2(${WIND.dirX.toFixed(3)}, ${WIND.dirZ.toFixed(3)});
float rand(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
float pace(float r) { return 0.7 + 0.1 * floor(r * 6.999); }
// the copy of a repeating place that is nearest the camera
vec2 near(vec2 p, float b) { return cameraPosition.xz + mod(p - cameraPosition.xz + b * 0.5, b) - b * 0.5; }
float inCity(vec2 p) { return uCity.z > 0.0 ? 1.0 - smoothstep(uCity.z * 0.8, uCity.z, distance(p, uCity.xy)) : 1.0; }
// the last ones drawn come and go softly as the weather thickens
float order(float soft) { return clamp((uShown - float(gl_InstanceID)) / soft, 0.0, 1.0); }
`

/** `col` and its cover `a`; `solid` 0 only adds light. */
const OUTPUT = /* glsl */ `
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * solid);
`

function seeds(seed: number, salt: number, n: number): Float32Array {
  const rng = makeRng(Math.imul(seed | 0, 7919) + salt)
  return Float32Array.from({ length: n * 4 }, rng)
}

function layer(name: string, order: number, most: number, segments: number, seed: number, material: THREE.ShaderMaterial): AirLayer['mesh'] {
  const plane = new THREE.PlaneGeometry(1, 1, segments, 1)
  const g = new THREE.InstancedBufferGeometry()
  g.index = plane.index
  g.setAttribute('position', plane.getAttribute('position'))
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds(seed, order, most), 4))
  g.instanceCount = 0
  const mesh = new THREE.Mesh(g, material)
  mesh.name = name
  mesh.renderOrder = order
  // the shader places it round whichever camera draws it
  mesh.frustumCulled = false
  return mesh
}

function shaderMaterial(name: string, uniforms: Record<string, THREE.IUniform>, vertexShader: string, fragmentShader: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({ ...OVER_AND_GLOW, name, uniforms, vertexShader: COMMON + vertexShader, fragmentShader, side: THREE.DoubleSide })
}

function show(mesh: AirLayer['mesh'], shown: number): void {
  mesh.geometry.instanceCount = Math.ceil(shown)
  mesh.visible = shown > 0
  mesh.material.uniforms.uShown.value = shown
}

const wrapTo = (v: number, size: number): number => ((v % size) + size) % size
const vec3 = (c: Rgb): THREE.Vector3 => new THREE.Vector3(...c)

// ------------------------------------------------------------------ snow, dust, grit, embers, ash, leaves

const MOTE_VERTEX = /* glsl */ `
uniform float uSecond;
uniform vec4 uAir[2];    // height of the air, stays low, sway, streak
uniform vec4 uWhirl[2];  // share in whirls, their size, tumbles, alpha
uniform vec4 uBody[2];   // size from, to, gain, solid
uniform vec4 uSkin[2];   // sprite, glows, unused, unused
uniform vec4 uBlown[2];  // wind x, z, risen (m), turned (radians)
uniform vec3 uSpeed[2];
uniform vec3 uColorA[2];
uniform vec3 uColorB[2];
varying vec2 vP;
varying vec4 vColor;
varying vec3 vKind;      // sprite, solid, its own number
void main() {
  float id = aSeed.x * 7.0 + aSeed.w * 3.0;
  int k = rand(id + 1.0) < uSecond ? 1 : 0;
  vec4 air = uAir[k];
  vec4 whirl = uWhirl[k];
  vec4 body = uBody[k];
  float turned = uBlown[k].w;

  // some go round together in a small whirl that the wind carries along
  float herd = floor(aSeed.x * 40.0);
  float whirled = step(rand(id + 2.0), whirl.x);
  vec2 home = whirled > 0.5 ? vec2(rand(herd + 0.31), rand(herd + 0.77)) : aSeed.xy;
  float run = pace(whirled > 0.5 ? rand(herd + 0.5) : rand(id + 3.0));
  float climb = pace(rand(id + 4.0));

  float high = air.x;
  float bottom = air.y > 0.5 ? uFloor : max(cameraPosition.y - high * 0.45, uFloor);
  float y = bottom + mod(aSeed.z * high * ${REPEAT.toFixed(1)} + uBlown[k].z * climb - bottom, high);
  float level = (y - bottom) / high;

  vec2 centre = near(home * ${AIR.motes.toFixed(1)} + uBlown[k].xy * run, ${AIR.motes.toFixed(1)});
  float a1 = turned * (0.5 + 0.9 * rand(id + 5.0)) + aSeed.w * ${TAU.toFixed(4)};
  float a2 = turned * (0.4 + 0.8 * rand(id + 6.0)) + aSeed.y * ${TAU.toFixed(4)};
  vec2 sway = vec2(sin(a1) + 0.4 * sin(a1 * 2.3), cos(a2) + 0.4 * sin(a2 * 1.9)) * air.z;
  float round_ = turned * (1.6 + 0.8 * rand(herd + 0.9)) + aSeed.w * ${TAU.toFixed(4)};
  float wide = whirl.y * (0.35 + 0.65 * aSeed.y) * (0.6 + 0.7 * level);
  vec3 p = vec3(centre.x, y, centre.y);
  p.xz += sway * (1.0 - 0.7 * whirled) + vec2(cos(round_), sin(round_)) * wide * whirled;

  vec3 toEye = cameraPosition - p;
  float dist = length(toEye);
  toEye /= max(dist, 1e-3);
  float size = mix(body.x, body.y, pow(rand(id + 7.0), 1.6));
  // never thinner than about a pixel: small ones get fainter instead of flickering
  float least = dist * 0.0024;
  float thin = min(1.0, size / least);
  size = max(size, least);

  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  float spin = aSeed.w * ${TAU.toFixed(4)} + turned * (rand(id + 9.0) - 0.5) * 2.2;
  vec3 axisX = right * cos(spin) + up * sin(spin);
  vec3 axisY = up * cos(spin) - right * sin(spin);
  float lit = 1.0;
  if (whirl.z > 0.5) {
    // turning over in the air, lighter on the side to the sun
    float roll = turned * (1.5 + 2.0 * rand(id + 10.0)) + aSeed.z * ${TAU.toFixed(4)};
    vec3 flat_ = vec3(cos(spin), 0.35 * sin(roll * 0.7), sin(spin));
    axisX = normalize(flat_);
    vec3 b = normalize(cross(axisX, vec3(0.0, 1.0, 0.0)));
    axisY = b * cos(roll) + cross(b, axisX) * sin(roll);
    lit = 0.62 + 0.38 * abs(dot(cross(axisX, axisY), uSun));
  }
  float pull = 1.0;
  vec3 speed = uSpeed[k] * vec3(run, climb, run);
  vec3 seen = speed - toEye * dot(speed, toEye);
  float fast = length(seen);
  if (air.w * fast > size * 0.4) {
    axisY = seen / fast;
    axisX = normalize(cross(axisY, toEye));
    pull = 1.0 + air.w * fast / size;
  }
  vP = position.xy * 2.0;
  p += (axisX * vP.x + axisY * vP.y * pull) * size;

  float a = whirl.w * sqrt(thin) * order(40.0);
  a *= (1.0 - smoothstep(${(AIR.motes * 0.3).toFixed(1)}, ${(AIR.motes * 0.45).toFixed(1)}, distance(p.xz, cameraPosition.xz))) * inCity(p.xz);
  a *= smoothstep(0.0, 0.05, level) * (1.0 - smoothstep(0.8, 1.0, level));
  // one right at the lens would fill the picture
  a *= smoothstep(0.8, 2.6, dist);
  a /= sqrt(pull);

  float mixK = rand(id + 11.0);
  vec3 color = mix(uColorA[k], uColorB[k], mixK) * body.z * lit;
  if (uSkin[k].y > 0.5) {
    // an ember dims as it climbs, and wavers
    color *= mix(1.0, 0.3, clamp(level * 1.2, 0.0, 1.0)) * (0.75 + 0.25 * sin(turned * (7.0 + 6.0 * mixK) + id * 40.0));
  } else {
    // what lets light through is brightest against the sun
    float against = pow(max(dot(-toEye, uSun), 0.0), 4.0);
    color *= uDay * (1.0 + (1.0 - body.w) * 1.6 * against);
  }
  vColor = vec4(color, a);
  vKind = vec3(uSkin[k].x, body.w, rand(id + 12.0));
  // nothing to draw: out of the picture, so no pixel is worked out for it
  gl_Position = a < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0);
}`

const MOTE_FRAGMENT = /* glsl */ `
varying vec2 vP;
varying vec4 vColor;
varying vec3 vKind;
void main() {
  int kind = int(vKind.x + 0.5);
  vec2 p = vP;
  float r = length(p);
  float shape;
  vec3 col = vColor.rgb;
  if (kind == ${SPRITES.indexOf('leaf')}) {
    // a spray of cedar: a stem with scale-like leaves up both sides, shorter toward the tip
    float x = abs(p.x);
    float y = p.y;
    float teeth = 0.55 + 0.45 * abs(sin((y - x * 0.9) * 13.0));
    float wide = 0.46 * sqrt(max(0.0, 1.0 - y * y)) * (1.0 - 0.35 * y) * teeth;
    float soft = max(fwidth(x) * 1.2, 0.03);
    shape = max(1.0 - smoothstep(wide - soft, wide + soft, x), (1.0 - smoothstep(0.03, 0.03 + soft * 2.0, x)) * step(abs(y), 0.96));
    col *= 0.72 + 0.5 * x + 0.22 * teeth;
  } else if (kind == ${SPRITES.indexOf('ash')}) {
    // a torn flake
    float ang = atan(p.y, p.x) + vKind.z * 6.2832;
    float edge = 0.62 + 0.18 * sin(ang * 3.0 + vKind.z * 9.0) + 0.12 * sin(ang * 5.0);
    shape = 1.0 - smoothstep(edge - 0.18, edge + 0.08, r);
  } else if (kind == ${SPRITES.indexOf('grit')}) {
    shape = 1.0 - smoothstep(0.5, 0.95, r);
  } else if (kind == ${SPRITES.indexOf('ember')}) {
    // a hot heart in a thin glow
    float heart = 1.0 - smoothstep(0.12, 0.45, r);
    shape = heart + 0.28 * pow(max(0.0, 1.0 - r), 2.0);
    col = mix(col, col * vec3(1.3, 1.7, 1.6), heart * 0.5);
  } else {
    shape = 1.0 - smoothstep(0.15, 1.0, r);
  }
  float a = vColor.a * clamp(shape, 0.0, 1.0);
  if (a < 0.004) discard;
  float solid = vKind.y;
  ${OUTPUT}
}`

export function makeMotes(preset: Readonly<WeatherPreset>, shared: SharedAir, seed: number): AirLayer {
  const two = <T>(make: (m: Mote) => T): [T, T] => [make(preset.motes[0]), make(preset.motes[1])]
  const v4 = (): [THREE.Vector4, THREE.Vector4] => [new THREE.Vector4(), new THREE.Vector4()]
  const air = two((m) => new THREE.Vector4(m.band, m.low ? 1 : 0, m.sway, 0))
  const whirl = two((m) => new THREE.Vector4(m.swirl, m.swirlSize, m.tumbles ? 1 : 0, 0))
  const blown = v4()
  const speed = [new THREE.Vector3(), new THREE.Vector3()]
  const mesh = layer('siege-weather-motes', 8, SIEGE_WEATHER_BUDGET.high.motes, 1, seed, shaderMaterial('SiegeWeatherMotes', {
    ...shared,
    uShown: { value: 0 },
    uSecond: { value: preset.second },
    uAir: { value: air },
    uWhirl: { value: whirl },
    uBody: { value: two((m) => new THREE.Vector4(m.size[0], m.size[1], m.gain, m.solid)) },
    uSkin: { value: two((m) => new THREE.Vector4(SPRITES.indexOf(m.sprite), m.glows ? 1 : 0, 0, 0)) },
    uBlown: { value: blown },
    uSpeed: { value: speed },
    uColorA: { value: two((m) => vec3(m.colors[0])) },
    uColorB: { value: two((m) => vec3(m.colors[1])) },
  }, MOTE_VERTEX, MOTE_FRAGMENT))
  return {
    mesh,
    update(now) {
      const k = now.intensity
      for (let i = 0; i < 2; i++) {
        const m = preset.motes[i]
        const v = now.wind * m.carried
        const rise = ramp(m.rise, k)
        const b = blown[i]
        const box = AIR.motes * REPEAT
        b.x = wrapTo(b.x + WIND.dirX * v * now.dt, box)
        b.y = wrapTo(b.y + WIND.dirZ * v * now.dt, box)
        b.z = wrapTo(b.z + rise * now.dt, m.band * REPEAT)
        b.w += now.dt * (0.8 + 1.1 * k + 0.6 * now.gust)
        speed[i].set(WIND.dirX * v, rise, WIND.dirZ * v)
        air[i].w = ramp(m.streak, k)
        whirl[i].w = ramp(m.alpha, k)
      }
      show(mesh, now.shown)
    },
  }
}

// ------------------------------------------------------------------ banks of mist, haze, smoke, low cloud

const BANK_VERTEX = /* glsl */ `
uniform vec2 uBlown;
uniform vec4 uSize;    // width from, to, tall from, to
uniform vec4 uPlace;   // height from, to, along the wind, alpha
varying vec2 vP;
varying vec3 vOwn;     // place in the noise, cover
void main() {
  float b = ${AIR.banks.toFixed(1)};
  vec2 at = near(aSeed.xy * b + uBlown * pace(aSeed.w), b);
  vec3 mid = vec3(at.x, uFloor + mix(uPlace.x, uPlace.y, aSeed.z), at.y);
  float wide = mix(uSize.x, uSize.y, rand(aSeed.w + 0.3));
  float tall = mix(uSize.z, uSize.w, rand(aSeed.w + 0.6));

  vec3 toEye = cameraPosition - mid;
  float dist = length(toEye);
  vec3 upright = normalize(vec3(toEye.z, 0.0, -toEye.x) + vec3(1e-4, 0.0, 0.0));
  vec3 axisX = upright;
  vec3 axisY = vec3(0.0, 1.0, 0.0);
  float side = 1.0;
  if (uPlace.z > 0.5) {
    axisX = vec3(WIND.x, 0.0, WIND.y);
    vec3 c = cross(axisX, toEye / dist);
    side = length(c);
    axisY = c / max(side, 1e-3);
    side = smoothstep(0.15, 0.5, side);
  }
  vec3 p = mid + axisX * position.x * wide + axisY * position.y * tall;
  vP = position.xy * 2.0;

  float a = uPlace.w * side * order(2.0) * (0.6 + 0.4 * aSeed.w);
  // it thins to nothing before anyone walks into it, and where the air repeats
  a *= smoothstep(5.0, 17.0, dist) * (1.0 - smoothstep(b * 0.34, b * 0.48, distance(at, cameraPosition.xz))) * inCity(at);
  vOwn = vec3(aSeed.x * 7.0, aSeed.y * 5.0, a);
  gl_Position = a < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0);
}`

const BANK_FRAGMENT = /* glsl */ `
${FLOW_GLSL}
uniform vec3 uColor;
uniform vec3 uDay;
uniform float uRoll;
varying vec2 vP;
varying vec3 vOwn;
void main() {
  float a = 1.0 - dot(vP, vP);
  if (a <= 0.0) discard;
  vec2 q = vP * vec2(0.2, 0.09) + vOwn.xy;
  float n = ebNoise(q - vec2(uRoll, 0.0)).r * 0.65 + ebNoise(q * 2.3 + vec2(uRoll, 0.37)).g * 0.45;
  a = a * a * smoothstep(0.28, 0.9, n) * vOwn.z * 1.7;
  if (a < 0.004) discard;
  vec3 col = uColor * uDay * (0.82 + 0.3 * n + 0.12 * vP.y);
  float solid = 1.0;
  ${OUTPUT}
}`

export function makeBanks(preset: Readonly<WeatherPreset>, shared: SharedAir, seed: number): AirLayer {
  const look = preset.bank
  const blown = new THREE.Vector2()
  const place = new THREE.Vector4(look.height[0], look.height[1], look.alongWind ? 1 : 0, 0)
  const roll = { value: 0 }
  const mesh = layer('siege-weather-banks', 6, SIEGE_WEATHER_BUDGET.high.banks, 1, seed, shaderMaterial('SiegeWeatherBanks', {
    ...shared,
    uNoise: noiseUniform(),
    uShown: { value: 0 },
    uBlown: { value: blown },
    uSize: { value: new THREE.Vector4(...look.width, ...look.tall) },
    uPlace: { value: place },
    uColor: { value: vec3(look.color) },
    uRoll: roll,
  }, BANK_VERTEX, BANK_FRAGMENT))
  return {
    mesh,
    update(now) {
      const v = now.wind * look.carried * now.dt
      const box = AIR.banks * REPEAT
      blown.set(wrapTo(blown.x + WIND.dirX * v, box), wrapTo(blown.y + WIND.dirZ * v, box))
      roll.value = wrapTo(roll.value + v * 0.004 + now.dt * 0.004, 1)
      place.w = ramp(look.alpha, now.intensity)
      show(mesh, now.shown)
    },
  }
}

// ------------------------------------------------------------------ ribbons of wind

const STREAK_VERTEX = /* glsl */ `
uniform vec4 uPlace;   // height from, to, over the wall, lifted in the middle
uniform vec4 uSize;    // length from, to, width from, to
uniform vec4 uGo;      // turns so far, metres a turn, alpha, -
varying vec2 vP;
varying vec3 vOwn;     // place in the noise, cover, turn
void main() {
  float turn = aSeed.z + uGo.x * pace(aSeed.w);
  float cycle = floor(turn);
  float t = turn - cycle;
  // every turn it starts somewhere else
  float id = aSeed.x * 13.0 + mod(cycle, 512.0) * 0.731;
  float b = ${AIR.streaks.toFixed(1)};
  vec2 at = near(vec2(rand(id), rand(id + 0.4)) * b, b);
  float swing = (rand(id + 0.7) - 0.5) * 0.5;
  vec2 dir = vec2(WIND.x * cos(swing) - WIND.y * sin(swing), WIND.x * sin(swing) + WIND.y * cos(swing));
  vec2 across = vec2(-dir.y, dir.x);
  float len = mix(uSize.x, uSize.y, rand(id + 1.1));
  float wide = mix(uSize.z, uSize.w, rand(id + 1.4));
  float along = position.x + 0.5;
  float bend = 0.5 + 0.7 * rand(id + 1.7);
  float wave = along * 4.2 + t * 2.0 + id;

  vec3 p;
  p.xz = at + dir * ((t - 0.5) * uGo.y + (along - 0.5) * len) + across * sin(wave) * bend;
  float high = mix(uPlace.x, uPlace.y, rand(id + 2.0));
  p.y = uFloor + (uPlace.z > 0.5 ? high * uWall : high) + uPlace.w * sin(along * 3.1416) * (0.4 + 0.6 * rand(id + 2.3));
  vec3 way = vec3(dir * len + across * cos(wave) * 4.2 * bend, uPlace.w * cos(along * 3.1416) * 2.2).xzy;
  vec3 toEye = cameraPosition - p;
  float dist = length(toEye);
  vec3 side = cross(normalize(way), toEye / dist);
  float open = length(side);
  p += side / max(open, 1e-3) * position.y * wide;

  float a = uGo.z * order(2.0) * sin(t * 3.1416);
  a *= smoothstep(0.1, 0.4, open) * smoothstep(2.0, 6.0, dist) * inCity(p.xz);
  a *= 1.0 - smoothstep(b * 0.32, b * 0.46, distance(at, cameraPosition.xz));
  vP = vec2(along, position.y * 2.0);
  vOwn = vec3(rand(id + 2.6) * 9.0, a, t);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`

const STREAK_FRAGMENT = /* glsl */ `
${FLOW_GLSL}
uniform vec3 uColor;
uniform vec3 uDay;
uniform vec2 uKind;    // grain, solid
varying vec2 vP;
varying vec3 vOwn;
void main() {
  if (vOwn.y < 0.004) discard;
  float ends = smoothstep(0.0, 0.3, vP.x) * (1.0 - smoothstep(0.7, 1.0, vP.x));
  float edge = 1.0 - vP.y * vP.y;
  float lines = ebNoise(vec2(vP.x * 0.16 - vOwn.z * 0.3 + vOwn.x, vP.y * 0.24 + vOwn.x)).r;
  float fine = ebNoise(vec2(vP.x * 0.7 - vOwn.z * 1.6 + vOwn.x, vP.y * 0.55 - vOwn.x)).a;
  float drawn = smoothstep(0.42, 0.85, lines);
  float blown = smoothstep(0.4, 0.95, fine) * (0.45 + 0.55 * lines);
  float a = vOwn.y * ends * edge * edge * mix(drawn, blown, uKind.x) * 1.5;
  if (a < 0.004) discard;
  a = min(a, 1.0);
  vec3 col = uColor * uDay;
  float solid = uKind.y;
  ${OUTPUT}
}`

export function makeStreaks(preset: Readonly<WeatherPreset>, shared: SharedAir, seed: number): AirLayer {
  const look = preset.streak
  const go = new THREE.Vector4(0, look.run, 0, 0)
  const mesh = layer('siege-weather-wind', 7, SIEGE_WEATHER_BUDGET.high.streaks, AIR.ribbon, seed, shaderMaterial('SiegeWeatherWind', {
    ...shared,
    uNoise: noiseUniform(),
    uShown: { value: 0 },
    uPlace: { value: new THREE.Vector4(look.height[0], look.height[1], look.overWall ? 1 : 0, look.arch) },
    uSize: { value: new THREE.Vector4(...look.length, ...look.width) },
    uGo: { value: go },
    uKind: { value: new THREE.Vector2(look.grain, look.solid) },
    uColor: { value: vec3(look.color).multiplyScalar(look.gain) },
  }, STREAK_VERTEX, STREAK_FRAGMENT))
  return {
    mesh,
    update(now) {
      // (the picture only starts over after 5120 turns: hours)
      go.x = (go.x + now.dt / ramp(look.life, now.intensity)) % (512 * REPEAT)
      go.z = ramp(look.alpha, now.intensity) * (0.55 + 0.75 * now.gust)
      show(mesh, now.shown)
    },
  }
}

// ------------------------------------------------------------------ the veil: over any sky, behind everything else

const VEIL_VERTEX = /* glsl */ `
varying vec3 vWay;
void main() {
  vec4 v = inverse(projectionMatrix) * vec4(position.xy, 1.0, 1.0);
  vWay = transpose(mat3(viewMatrix)) * (v.xyz / v.w);
  // as far away as can be: only the sky, which leaves no depth, is behind it
  gl_Position = vec4(position.xy, 1.0, 1.0);
}`

const VEIL_FRAGMENT = /* glsl */ `
${FLOW_GLSL}
uniform vec3 uGlowColor;
uniform vec3 uCloudColor;
uniform vec4 uVeil;    // dark, glow, how low it lies, cloud
uniform vec2 uDrift;
uniform vec3 uSun;
varying vec3 vWay;
void main() {
  vec3 d = normalize(vWay);
  float h = d.y;
  // the sky is a flat ceiling the wind runs under, cut in the wind's own direction
  vec2 q = vec2(d.x * ${WIND.dirX.toFixed(3)} + d.z * ${WIND.dirZ.toFixed(3)}, d.z * ${WIND.dirX.toFixed(3)} - d.x * ${WIND.dirZ.toFixed(3)}) / (max(h, 0.0) + 0.16);
  float big = ebNoise(vec2(q.x * 0.045 - uDrift.x, q.y * 0.13)).r;
  float fine = ebNoise(vec2(q.x * 0.12 - uDrift.y, q.y * 0.42 + big * 0.12)).g;
  float bank = smoothstep(0.42, 0.95, big * 0.62 + fine * 0.5);
  float cloud = uVeil.w * bank * smoothstep(0.015, 0.22, h);

  float round_ = 0.72 + 0.28 * dot(normalize(d.xz + 1e-4), normalize(uSun.xz + 1e-4));
  float glow = uVeil.y * exp(-max(h, 0.0) * uVeil.z) * smoothstep(-0.12, 0.0, h) * round_ * (0.75 + 0.5 * big);
  float dark = uVeil.x * (0.55 + 0.45 * smoothstep(0.0, 0.5, h)) * smoothstep(-0.2, 0.0, h);

  float a = cloud + glow;
  vec3 col = (uCloudColor * (0.8 + 0.35 * fine) * cloud + uGlowColor * glow) / max(a, 1e-3);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, 1.0 - (1.0 - dark) * (1.0 - min(cloud, 1.0)) * (1.0 - min(glow * 0.7, 1.0)));
}`

export interface VeilLayer {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  update: (now: AirNow) => void
}

export function makeVeil(preset: Readonly<WeatherPreset>, shared: SharedAir): VeilLayer {
  const look = preset.veil
  const drift = new THREE.Vector2()
  const veil = new THREE.Vector4(0, 0, look.glowFall, 0)
  const glowColor = vec3(look.glowColor)
  const cloudColor = vec3(look.cloudColor)
  const day = new THREE.Vector3()
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    ...OVER_AND_GLOW,
    name: 'SiegeWeatherVeil',
    uniforms: { uNoise: noiseUniform(), uSun: shared.uSun, uGlowColor: { value: glowColor }, uCloudColor: { value: cloudColor }, uVeil: { value: veil }, uDrift: { value: drift } },
    vertexShader: VEIL_VERTEX,
    fragmentShader: VEIL_FRAGMENT,
  }))
  mesh.name = 'siege-weather-veil'
  mesh.frustumCulled = false
  // before everything else that is see-through, after a sky drawn at -100
  mesh.renderOrder = -50
  return {
    mesh,
    update(now) {
      const k = now.intensity
      const s = ramp(look.cloudSpeed, k) * now.dt
      drift.set(wrapTo(drift.x + s, 1), wrapTo(drift.y + s * 1.7, 1))
      veil.x = ramp(look.dark, k)
      // forge light swells and sinks
      veil.y = ramp(look.glow, k) * (look.glowBurns ? 0.88 + 0.24 * now.gust : 1)
      veil.w = ramp(look.cloud, k)
      const c = shared.uDay.value
      day.set(c.r, c.g, c.b)
      cloudColor.set(...look.cloudColor).multiply(day)
      glowColor.set(...look.glowColor)
      if (!look.glowBurns) glowColor.multiply(day)
    },
  }
}

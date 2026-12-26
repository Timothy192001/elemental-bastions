// Flames, chimney smoke, drifting motes and the plaza's light beams. Each is one instanced draw call whose
// motion is worked out on the graphics card; nothing is uploaded after it is built but a few numbers a frame.
//
// All four blend premultiplied (`paint` below): the same program can cover (smoke), glow (flame) or do some
// of both, and by day a flame still reads against a bright wall. They fade into the fog by themselves, so
// they work whatever kind of fog the scene has.
import * as THREE from 'three'
import { makeRng } from '../../core/index.ts'
import { FIRE_LIGHT } from './fires.ts'
import { firePoint, type CityPlaces } from './places.ts'
import { sunDirection, type AtmosphereLook } from './presets.ts'

/** The numbers every effect reads. One object, shared by all their materials. */
export interface AirUniforms {
  [name: string]: THREE.IUniform
  uTime: THREE.IUniform<number>
  uNoise: THREE.IUniform<THREE.Texture>
  uFog: THREE.IUniform<THREE.Color>
  uFogK: THREE.IUniform<number>
  uSun: THREE.IUniform<THREE.Vector3>
  uSunCol: THREE.IUniform<THREE.Color>
  uSky: THREE.IUniform<THREE.Color>
  uFire: THREE.IUniform<THREE.Color>
  uFireK: THREE.IUniform<number>
  uLamp: THREE.IUniform<THREE.Color>
  uLampK: THREE.IUniform<number>
  uWind: THREE.IUniform<number>
  /** Unit, along the ground. */
  uWindDir: THREE.IUniform<THREE.Vector2>
  uSmoke: THREE.IUniform<THREE.Color>
  uSmokeK: THREE.IUniform<number>
  uCam: THREE.IUniform<THREE.Vector3>
  uDrift: THREE.IUniform<THREE.Vector3>
  uClimate: THREE.IUniform<THREE.Vector3>
  uFloor: THREE.IUniform<number>
  uMote: THREE.IUniform<THREE.Color>
  /** amount, glow, size, mist share. */
  uMoteK: THREE.IUniform<THREE.Vector4>
  uBeam: THREE.IUniform<THREE.Vector3>
  uBeamK: THREE.IUniform<number>
}

/** The box of air round the camera that motes live in (metres). */
export const MOTE_BOX = { x: 34, y: 9, z: 34 } as const

export function airUniforms(noise: THREE.Texture, windYaw: number): AirUniforms {
  const color = (): THREE.IUniform<THREE.Color> => ({ value: new THREE.Color() })
  return {
    uTime: { value: 0 },
    uNoise: { value: noise },
    uFog: color(),
    uFogK: { value: 0 },
    uSun: { value: new THREE.Vector3(0, 1, 0) },
    uSunCol: color(),
    uSky: color(),
    uFire: color(),
    uFireK: { value: 1 },
    uLamp: color(),
    uLampK: { value: 0 },
    uWind: { value: 0 },
    uWindDir: { value: new THREE.Vector2(Math.sin(windYaw), Math.cos(windYaw)) },
    uSmoke: color(),
    uSmokeK: { value: 1 },
    uCam: { value: new THREE.Vector3() },
    uDrift: { value: new THREE.Vector3() },
    uClimate: { value: new THREE.Vector3() },
    uFloor: { value: 0 },
    uMote: color(),
    uMoteK: { value: new THREE.Vector4() },
    uBeam: { value: new THREE.Vector3(0, 1, 0) },
    uBeamK: { value: 0 },
  }
}

/** Beams never lie flatter than this (degrees), however low the sun: a beam along the ground lights nothing. */
const BEAM_LOWEST = 34

/** Carries a look into the uniforms. */
export function setAir(u: AirUniforms, look: Readonly<AtmosphereLook>): void {
  const sun = sunDirection(look.sunAzimuth, look.sunElevation)
  u.uFog.value.setRGB(...look.fogColor)
  u.uFogK.value = look.fogDensity
  u.uSun.value.set(...sun)
  u.uSunCol.value.setRGB(...look.sunColor).multiplyScalar(look.sunIntensity)
  u.uSky.value.setRGB(...look.hemiSky).multiplyScalar(look.hemiIntensity)
  u.uFire.value.setRGB(...look.fireColor)
  u.uFireK.value = look.fire
  u.uLamp.value.setRGB(...look.lampColor)
  u.uLampK.value = look.lamps
  u.uWind.value = look.wind
  u.uSmoke.value.setRGB(...look.smokeColor)
  u.uSmokeK.value = look.smoke
  u.uMote.value.setRGB(...look.moteColor)
  u.uMoteK.value.set(look.motes, look.moteGlow, look.moteSize, look.mist)
  u.uBeam.value.set(...sunDirection(look.sunAzimuth, Math.max(BEAM_LOWEST, look.sunElevation)))
  u.uBeamK.value = look.shafts
}

const PARS = /* glsl */ `
  uniform float uTime;
  uniform sampler2D uNoise;
  uniform float uFogK;
  varying float vClear;
  float clearOf(float d) { return exp(-uFogK * uFogK * d * d); }
`

const FRAG = /* glsl */ `
  ${PARS}
  uniform vec3 uFog;
  // colour, cover and glow (0 covers, 1 only adds): out through the renderer's own tone curve, then premultiplied
  void paint(vec3 c, float a, float glow) {
    if (a < 0.003) discard;
    c = mix(uFog, c, mix(vClear, 1.0, glow));
    a *= mix(1.0, vClear, glow);
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - glow));
  }
`

function material(name: string, uniforms: AirUniforms, vertex: string, fragment: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name,
    uniforms,
    vertexShader: PARS + vertex,
    fragmentShader: FRAG + fragment,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  })
}

function cards(count: number, attributes: Readonly<Record<string, [data: number[], size: number]>>): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
  g.setIndex([0, 1, 2, 0, 2, 3])
  for (const [name, [data, size]] of Object.entries(attributes)) {
    g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(data), size))
  }
  g.instanceCount = count
  return g
}

function drawn(name: string, g: THREE.BufferGeometry, m: THREE.Material, order: number): THREE.Mesh {
  const mesh = new THREE.Mesh(g, m)
  mesh.name = name
  // the card moves its corners, so the box three.js would cull by is not where they are drawn
  mesh.frustumCulled = false
  mesh.renderOrder = order
  return mesh
}

/** Tongues of flame over coals (three crossed sheets a fire) and a soft halo round every fire and lamp. */
export function makeFlames(places: CityPlaces, u: AirUniforms): THREE.Mesh {
  const spot: number[] = []
  const kind: number[] = []
  let n = 0
  const add = (x: number, y: number, z: number, size: number, phase: number, look: number, part: number, depth: number): void => {
    spot.push(x, y, z, size)
    kind.push(phase, look, part, depth)
    n++
  }
  for (const f of places.fires) {
    const p = firePoint(f)
    const depth = FIRE_LIGHT[f.kind].flicker
    if (f.kind === 'lantern') {
      add(p.x, p.y, p.z, 0.95 * f.scale, f.phase, 2, 0, depth)
      continue
    }
    const wide = f.kind === 'hearth'
    for (let i = 0; i < 3; i++) {
      const off = (i - 1) * (wide ? 0.36 : 0.12) * f.scale
      const size = (wide ? 0.4 : 0.46) * f.scale * (i === 1 ? 1.15 : 0.85)
      add(p.x + Math.cos(f.yaw) * off, p.y - 0.12, p.z - Math.sin(f.yaw) * off, size, f.phase + i * 3.1, 0, i, depth)
    }
    add(p.x, p.y + 0.25, p.z, (wide ? 1.5 : 1.7) * f.scale, f.phase, 1, 0, depth)
  }
  const m = material(
    'city-flames',
    u,
    /* glsl */ `
    attribute vec4 aSpot;
    attribute vec4 aKind; // phase, 0 flame / 1 fire halo / 2 lamp halo, part, flicker depth
    uniform float uWind;
    uniform vec2 uWindDir;
    varying vec2 vP;
    varying vec3 vKind;
    varying float vFlick;
    void main() {
      vP = position.xy;
      vKind = aKind.xyz;
      float t = uTime + aKind.x * 7.3;
      vFlick = 1.0 + ((sin(t * 2.7) * 0.4 + sin(t * 6.1 + 1.7) * 0.35) + sin(t * 13.7 + aKind.x) * 0.25) * aKind.w;
      vec4 mv = modelViewMatrix * vec4(aSpot.xyz, 1.0);
      if (aKind.y < 0.5) {
        // upright cards that only turn about the vertical, leaning a little with the wind
        vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
        vec3 side = normalize(cross(up, normalize(-mv.xyz)));
        float h = position.y * 0.5 + 0.5;
        float tall = aSpot.w * (1.9 + 0.5 * (vFlick - 1.0) / max(aKind.w, 0.01));
        vec3 lean = (viewMatrix * vec4(uWindDir.x, 0.0, uWindDir.y, 0.0)).xyz * uWind * 0.13 * h * h * aSpot.w;
        mv.xyz += side * position.x * aSpot.w * 0.62 + up * h * tall + lean;
      } else {
        mv.xyz += vec3(position.xy * aSpot.w, 0.0);
        // clear in front of the bowl or roof it belongs to, which would cut a hard edge into it
        mv.xyz += normalize(-mv.xyz) * 0.62;
      }
      vClear = clearOf(length(mv.xyz));
      gl_Position = projectionMatrix * mv;
    }`,
    /* glsl */ `
    uniform vec3 uFire;
    uniform float uFireK;
    uniform vec3 uLamp;
    uniform float uLampK;
    varying vec2 vP;
    varying vec3 vKind;
    varying float vFlick;
    void main() {
      if (vKind.y > 0.5) {
        float r = length(vP);
        float g = pow(max(0.0, 1.0 - r), 2.6);
        bool lamp = vKind.y > 1.5;
        paint(lamp ? uLamp : uFire, g * vFlick * (lamp ? uLampK * 0.55 : 0.05 + uFireK * 0.42), 1.0);
        return;
      }
      float h = vP.y * 0.5 + 0.5;
      float t = uTime * 0.85 + vKind.x * 3.7;
      float a = texture2D(uNoise, vec2(vP.x * 0.16 + vKind.x * 0.37, h * 0.26 - t * 0.62)).r;
      float b = texture2D(uNoise, vec2(vP.x * 0.3 - vKind.x * 0.21, h * 0.4 - t * 1.05)).g;
      float x = vP.x + (a - 0.5) * 1.5 * h;
      // a body that is widest low down and tears into tongues above
      float wide = mix(0.78, 0.06, pow(h, 0.8)) * smoothstep(-0.02, 0.16, h);
      float body = 1.0 - abs(x) / max(wide, 0.02);
      float heat = body * 0.9 + (a * 0.9 + b * 0.75 - 0.85) * (0.35 + h * 1.25) - h * 0.28;
      float cover = smoothstep(0.02, 0.32, heat) * smoothstep(1.0, 0.78, h) * smoothstep(1.0, 0.8, abs(vP.x));
      // from the fire's own colour at the edge to a pale heart, and clear blue air right at the coals
      vec3 c = uFire * mix(0.55, 2.1, smoothstep(0.05, 0.5, heat));
      c = mix(c, (uFire * 0.55 + vec3(0.5, 0.42, 0.26)) * 2.2, smoothstep(0.42, 1.0, heat) * (1.0 - h * 0.65));
      paint(c * vFlick, cover * (0.5 + 0.35 * smoothstep(0.0, 0.2, h)), 0.72);
    }`,
  )
  return drawn('city-flames', cards(n, { aSpot: [spot, 4], aKind: [kind, 4] }), m, 6)
}

/** Smoke from the chimneys: puffs that swell, slow, lean over in the wind and thin out. */
export function makeSmoke(places: CityPlaces, u: AirUniforms, puffs: number, seed: number): THREE.Mesh {
  const rnd = makeRng(seed + 101)
  const vent: number[] = []
  const salt: number[] = []
  for (const v of places.vents) {
    for (let i = 0; i < puffs; i++) {
      vent.push(v.x, v.y, v.z, v.scale)
      salt.push((i + rnd() * 0.5) / puffs, rnd(), rnd())
    }
  }
  const m = material(
    'city-smoke',
    u,
    /* glsl */ `
    attribute vec4 aVent;
    attribute vec3 aSalt;
    uniform float uWind;
    uniform vec2 uWindDir;
    varying vec2 vP;
    varying vec2 vSpin;
    varying vec3 vSalt;
    varying float vLife;
    void main() {
      float life = fract(uTime * 0.085 + aSalt.x);
      float s = aVent.w;
      vec3 p = aVent.xyz;
      p.y += (life * 9.5 - life * life * 3.0) * s;
      float bend = pow(life, 1.5) * (1.6 + uWind * 5.2) * s;
      p.xz += uWindDir * bend;
      float way = uTime * 0.5 + aSalt.y * 6.28;
      p.xz += vec2(sin(way + life * 5.0), cos(way * 0.83 + life * 4.0)) * (0.06 + life * 0.55) * s;
      float size = mix(0.26, 2.1, pow(life, 0.75)) * (0.8 + aSalt.z * 0.45) * s;
      float turn = aSalt.y * 6.28 + (aSalt.z - 0.5) * life * 3.2;
      vSpin = vec2(cos(turn), sin(turn));
      vP = position.xy;
      vSalt = aSalt;
      vLife = life;
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      mv.xy += position.xy * size;
      float d = length(mv.xyz);
      vClear = clearOf(d);
      gl_Position = projectionMatrix * mv;
    }`,
    /* glsl */ `
    uniform vec3 uSmoke;
    uniform float uSmokeK;
    uniform vec3 uSun;
    uniform vec3 uSunCol;
    uniform vec3 uSky;
    uniform vec3 uFire;
    uniform float uFireK;
    varying vec2 vP;
    varying vec2 vSpin;
    varying vec3 vSalt;
    varying float vLife;
    void main() {
      float r = dot(vP, vP);
      vec2 q = vec2(vP.x * vSpin.x - vP.y * vSpin.y, vP.x * vSpin.y + vP.y * vSpin.x);
      vec2 uv = q * 0.2 + vSalt.yz;
      float n = texture2D(uNoise, uv - vec2(0.0, vLife * 0.25)).r;
      float f = texture2D(uNoise, uv * 1.9 + vLife * 0.2).g;
      float body = (1.0 - r) * 1.15 + (n - 0.5) * 1.9 + (f - 0.5) * 0.7;
      // it wears away from the edges in as it ages
      float cover = smoothstep(0.32 + vLife * 0.35, 1.25 + vLife * 0.2, body) * smoothstep(1.0, 0.7, r);
      cover *= smoothstep(0.0, 0.06, vLife) * pow(1.0 - vLife, 1.3) * 0.62 * uSmokeK;
      // round, lumpy, lit from the sun's side; the sky fills the rest
      vec3 face = normalize(vec3(vP + (vec2(n, f) - 0.5) * 1.3, sqrt(max(0.05, 1.0 - r))));
      vec3 sun = normalize((viewMatrix * vec4(uSun, 0.0)).xyz);
      float lit = max(0.0, dot(face, sun) * 0.6 + 0.4);
      float through = pow(max(0.0, -sun.z), 3.0) * 0.5;
      vec3 c = uSmoke * (uSunCol * (lit * 0.3 + through) + uSky * (0.55 + face.y * 0.25));
      // the forge under it colours the first metre
      c += uFire * uSmoke * pow(1.0 - vLife, 14.0) * (0.4 + uFireK) * 1.6;
      paint(c, cover, 0.0);
    }`,
  )
  return drawn('city-smoke', cards(salt.length / 3, { aVent: [vent, 4], aSalt: [salt, 3] }), m, 4)
}

/** Dust, embers, fluff or spray in a box of air that goes along with the camera, and a few wide cards of low mist. */
export function makeMotes(u: AirUniforms, count: number, seed: number): THREE.Mesh {
  const rnd = makeRng(seed + 211)
  const home: number[] = []
  const salt: number[] = []
  for (let i = 0; i < count; i++) {
    home.push(rnd() * MOTE_BOX.x, rnd() * MOTE_BOX.y, rnd() * MOTE_BOX.z)
    // the first number decides who is mist: spread evenly, so the share holds at any count
    salt.push((0.5 + i * 0.618034) % 1, rnd(), rnd(), rnd())
  }
  const m = material(
    'city-motes',
    u,
    /* glsl */ `
    attribute vec3 aHome;
    attribute vec4 aSalt;
    uniform vec3 uCam;
    uniform vec3 uDrift;
    uniform vec3 uClimate; // flame, tide, gale
    uniform float uFloor;
    uniform vec4 uMoteK;
    varying vec2 vP;
    varying float vMist;
    varying float vLevel;
    varying float vHigh;
    varying vec3 vSalt;
    void main() {
      const vec3 box = vec3(${MOTE_BOX.x.toFixed(1)}, ${MOTE_BOX.y.toFixed(1)}, ${MOTE_BOX.z.toFixed(1)});
      vP = position.xy;
      vSalt = aSalt.yzw;
      vMist = step(aSalt.x, uMoteK.w);
      float w = uTime * (0.35 + aSalt.y * 0.5) + aSalt.z * 6.28;
      vec3 sway = vec3(sin(w), sin(w * 0.7 + 2.0) * 0.6, cos(w * 0.9)) * (0.25 + aSalt.w * 0.5);
      vec3 p = aHome + uDrift + sway;
      p.y -= uClimate.y * uTime * (0.52 + aSalt.w * 0.53);
      p.x += uClimate.z * uTime * aSalt.y;
      p.xz = mod(p.xz - uCam.xz + box.xz * 0.5, box.xz) - box.xz * 0.5;
      p.y = mod(p.y, box.y);
      // out before the box's edge, so nothing appears or vanishes in view
      float edge = 1.0 - smoothstep(0.34, 0.49, max(abs(p.x) / box.x, abs(p.z) / box.z));
      float high = p.y / box.y;
      edge *= smoothstep(0.0, 0.08, high) * (1.0 - smoothstep(0.6, 0.98, high));
      // whoever is about to change from mote to mist (as the share blends) does it unseen
      edge *= smoothstep(0.0, 0.012, abs(aSalt.x - uMoteK.w));
      p.xz += uCam.xz;
      // mist keeps to the ground, and does not climb
      p.y = mix(p.y, 0.35 + aSalt.y * 0.7, vMist) + uFloor;
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      float d = length(mv.xyz);
      float size = mix(uMoteK.z * (0.55 + aSalt.w * 0.9), 3.4 + aSalt.w * 2.6, vMist);
      float ribbon = uClimate.z * step(0.86, aSalt.y) * (1.0 - vMist);
      // how far over the ground this corner of a bank of mist is (it reaches further down than it hangs high)
      vHigh = mix(9.0, p.y - uFloor + position.y * size * 0.34 * viewMatrix[1][1], vMist);
      mv.xy += position.xy * mix(vec2(size, size * mix(1.0, 0.34, vMist)), vec2(2.7, 0.32), ribbon);
      float twinkle = 0.55 + 0.45 * sin(uTime * (1.4 + aSalt.y * 2.6) + aSalt.z * 40.0);
      vLevel = edge * mix(twinkle * smoothstep(0.7 + 2.3 * ribbon, 1.8 + 5.2 * ribbon, d), 0.15 * smoothstep(3.0, 9.0, d), vMist);
      vClear = clearOf(d);
      gl_Position = projectionMatrix * mv;
    }`,
    /* glsl */ `
    uniform vec4 uMoteK;
    uniform vec3 uMote;
    uniform vec3 uClimate;
    uniform vec3 uSunCol;
    uniform vec3 uSky;
    varying vec2 vP;
    varying float vMist;
    varying float vLevel;
    varying float vHigh;
    varying vec3 vSalt;
    void main() {
      float r = length(vP);
      vec3 light = uSunCol * 0.3 + uSky * 0.6;
      if (vMist > 0.5) {
        float n = texture2D(uNoise, vP * vec2(0.22, 0.12) + vSalt.xy + uTime * 0.012).r;
        float a = (1.0 - smoothstep(0.1, 1.0, r)) * smoothstep(0.25, 0.75, n);
        // gone before the ground cuts it: else a straight line lies across the field
        a *= smoothstep(0.05, 0.95, vHigh);
        paint(mix(uFog, uMote * light, 0.35), a * vLevel * min(1.0, uMoteK.x * 1.6), 0.0);
        return;
      }
      if (uClimate.z > 0.5 && vSalt.x >= 0.86) {
        float curl = vP.y - 0.36 * sin(4.0 * vP.x + vSalt.y * 25.0 - uTime);
        float line = 1.0 - smoothstep(0.0, 0.115, abs(curl));
        float wake = 1.0 - smoothstep(0.0, 0.24, abs(curl - 0.32 * vP.x));
        paint(uMote, (line + 0.35 * wake) * (1.0 - vP.x * vP.x) * vLevel * 0.29, 0.54);
        return;
      }
      float spot = 1.0 - smoothstep(0.0, 1.0, r);
      if (uClimate.y > 0.5) {
        float crystal = 1.0 - smoothstep(0.02, 0.13, min(abs(vP.x), abs(vP.y)));
        paint(uMote, spot * vLevel * (0.75 + crystal * 0.45), 0.27);
        return;
      }
      spot = mix(spot, 1.0 - smoothstep(0.0, 1.0, length(vP * vec2(1.7, 1.0))), uClimate.x);
      vec3 c = uMote * mix(light, vec3(3.2), uMoteK.y);
      paint(c, spot * spot * vLevel * min(1.0, uMoteK.x * 1.5), uMoteK.y);
    }`,
  )
  return drawn('city-motes', cards(count, { aHome: [home, 3], aSalt: [salt, 4] }), m, 7)
}

/** Slanting beams that fall on the plaza from the sun's (or moon's) side. */
export function makeShafts(places: CityPlaces, u: AirUniforms, count: number, seed: number): THREE.Mesh {
  const rnd = makeRng(seed + 307)
  const foot: number[] = []
  const salt: number[] = []
  const { x, y, z, radius } = places.plaza
  for (let i = 0; i < count; i++) {
    const a = i * 2.399 + rnd() * 0.5
    const r = Math.sqrt((i + 0.4) / count) * radius * 0.85
    foot.push(x + Math.cos(a) * r, y, z + Math.sin(a) * r, 0.75 + rnd() * 1.15)
    salt.push(rnd(), 13 + rnd() * 6)
  }
  const m = material(
    'city-shafts',
    u,
    /* glsl */ `
    attribute vec4 aFoot;
    attribute vec2 aSalt;
    uniform vec3 uBeam;
    varying vec2 vP;
    varying float vSalt;
    varying float vLevel;
    varying float vNear;
    void main() {
      vP = position.xy;
      vSalt = aSalt.x;
      float h = position.y * 0.5 + 0.5;
      vec4 mv = modelViewMatrix * vec4(aFoot.xyz + uBeam * (h * aSalt.y - 0.6), 1.0);
      vec3 along = normalize((viewMatrix * vec4(uBeam, 0.0)).xyz);
      vec3 toEye = normalize(-mv.xyz);
      vec3 side = cross(along, toEye);
      float turned = length(side);
      mv.xyz += side / max(turned, 1e-3) * position.x * aFoot.w * (0.85 + h * 0.3);
      // a beam seen end-on is a disc, not a card: let it go
      vLevel = smoothstep(0.12, 0.45, turned);
      vNear = length(mv.xyz);
      vClear = clearOf(vNear);
      gl_Position = projectionMatrix * mv;
    }`,
    /* glsl */ `
    uniform vec3 uSunCol;
    uniform float uBeamK;
    varying vec2 vP;
    varying float vSalt;
    varying float vLevel;
    varying float vNear;
    void main() {
      float h = vP.y * 0.5 + 0.5;
      float across = 1.0 - vP.x * vP.x;
      float ray = texture2D(uNoise, vec2(vP.x * 0.17 + vSalt + uTime * 0.004, vSalt)).b;
      float dust = texture2D(uNoise, vec2(vP.x * 0.12 + vSalt, h * 0.7 - uTime * 0.012)).r;
      float a = across * across * mix(0.45, 1.25, ray) * mix(0.55, 1.2, dust);
      a *= smoothstep(0.0, 0.14, h) * pow(1.0 - h, 1.25);
      a *= 0.8 + 0.2 * sin(uTime * 0.23 + vSalt * 20.0);
      a *= vLevel * smoothstep(1.0, 5.0, vNear) * uBeamK * 0.24;
      vec3 c = uSunCol / max(0.6, max(uSunCol.r, max(uSunCol.g, uSunCol.b)));
      paint(c, a, 1.0);
    }`,
  )
  return drawn('city-shafts', cards(count, { aFoot: [foot, 4], aSalt: [salt, 2] }), m, 5)
}

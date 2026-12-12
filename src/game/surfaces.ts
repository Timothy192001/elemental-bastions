// Water, lava and ice surfaces (MASTER_PLAN 3.6). Each is a three.js standard material with extra
// shader code, so it keeps the game's lighting, shadows, sky reflections and fog:
//  - Water (the lagoon): reflects the sky with a fresnel edge (clear looking down, mirror-like at a
//    low angle), shallow turquoise to deep blue with distance from the shore, two layers of moving
//    waves, lacy foam along the shore and round the Water base's pad, moving caustic light on the
//    shallow bed, and rings of ripples from wading fighters, hits and shots (ripples.ts).
//  - Lava pools: a dark crust of plates that drift and crack open over a glowing core (bright enough
//    to bloom), hotter in the middle, with embers rising off them and a heat shimmer above them
//    (HeatHazeShader, a post pass on Medium / High).
//  - Ice pools: translucent blue with plates of slightly different tilt (sharp glints), white cracks
//    on top, fainter cracks deep inside that shift with the view, and frost round the rim.
// The surfaces keep their own clock that never jumps more than 1/20 s a frame.
import * as THREE from 'three'
import { RIPPLES, addRipple, inWater, makeRipples, type Circle } from './ripples.ts'
import { heightAt, surfaceAt } from './terrain.ts'
import { risers } from './bases.ts'
import { WET } from './weather.ts'
import { CITY_NIGHT } from './city-look.ts'

/** Look plan Step 76: the glow round each lava pool (size x radius, opacity by day / at dusk) and the ice's cold mist. */
/**
 * Look plan Step 87: the caldera lake's look. `calm` scales the drifting waves (1 = the lagoon's, the lake is
 * mirror-still), `shallow` / `deep` its teal-silver colours, `mist` the morning mist cards (layers, heights over the
 * surface, opacity at the start; `LAKE_MIST` (0..1, set by the game from `caldera.ts` `lakeMist`) thins it).
 * Reflections (87.2, picked): the sky-made environment map and the fresnel on every tier, no planar reflection pass
 * (a second scene render would roughly double the calls); landmarks get mirrored cards where they stand (Step 88).
 */
export const LAKE_LOOK = {
  calm: 0.22,
  // the sky reflection: a pale dawn sky mirrored over the whole crater lake read as ice from above
  sky: 0.4,
  // how much the water hides its bed (0 = the lagoon's clear water): the pale crater bed showed through
  body: 0.75,
  // the shore line the foam and depth read from, m past the waterline (the mesh still reaches 3 m past it); the
  // gentle beach made a 3 m line show as a wide white ring
  shore: 0.3,
  // foam band width (m; the lagoon's is 2.6) and how far past the waterline the water mesh reaches (past the shore
  // line the shader fades the water out, Step 81)
  foam: 1.1,
  edge: 1.2,
  // linear colours (they go into the shader as they are): a dark mountain lake, teal at the edges
  shallow: [0.06, 0.17, 0.18] as [number, number, number],
  deep: [0.015, 0.06, 0.085] as [number, number, number],
  // heights stay under the causeway decks (surface + 0.5) so the mist never washes a deck out; `fade` m: a camera
  // this close above a sheet sees it at a grazing angle, so it fades out there (opacity only). Step 82: 0.13 and
  // [1.5, 9] laid a lavender wash over the whole lake from the shore (it read as ice)
  // what the lake mirrors below the crater's rim: seen from the shore the water reflects the crater wall, not the sky
  // (it read as ice: the pale dawn sky was mirrored edge to edge). `sin`: the rim's height as the sine of its angle
  // from the lake (rim ~47 m up ~270 m out, ~10 deg), `soft` the blend band, `k` how much of the reflection it takes;
  // `color` linear, the lit slope
  rim: { color: [0.11, 0.085, 0.065] as [number, number, number], sin: 0.22, soft: 0.07, k: 0.9 },
  mist: { layers: 3, heights: [0.12, 0.26, 0.4], opacity: 0.08, color: 0xe8e4ea, spin: [0.004, -0.003, 0.002], fade: [3, 16] as [number, number], high: [25, 60] as [number, number] },
}

/** Look plan Step 87.4: how much of the morning mist is left on the lake (1 at the start of a match). */
export const LAKE_MIST = { value: 1 }

export const HAZARD_LOOK = {
  lavaGlow: { size: 2.0, color: 0xff6a22, day: 0.12, night: 0.42 },
  mist: { count: 60, color: 0x2c3a44, look: { life: 7, rise: 1.0, spread: 3.5, size: 4.5, drift: 1.6 } },
}

let glowTex: THREE.CanvasTexture | null = null
function glowDisc(): THREE.CanvasTexture {
  if (glowTex) return glowTex
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d') as CanvasRenderingContext2D
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  grd.addColorStop(0, 'rgba(255,255,255,1)')
  grd.addColorStop(0.45, 'rgba(255,255,255,0.6)')
  grd.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grd
  g.fillRect(0, 0, 64, 64)
  glowTex = new THREE.CanvasTexture(c)
  return glowTex
}

/** Tileable noise: normal in RGB, height in A (a data texture, so alpha does not darken the rest). */
let waterNoise: THREE.DataTexture | null = null
function noiseTexture(size = 128): THREE.DataTexture {
  const cells = [8, 16, 32]
  const grids = cells.map((n) => {
    const g = new Float32Array(n * n)
    for (let i = 0; i < g.length; i++) g[i] = Math.random()
    return g
  })
  const h = new Float32Array(size * size)
  const smooth = (t: number) => t * t * (3 - 2 * t)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let v = 0
      let amp = 0.55
      cells.forEach((n, k) => {
        const fx = (x / size) * n
        const fy = (y / size) * n
        const x0 = Math.floor(fx)
        const y0 = Math.floor(fy)
        const tx = smooth(fx - x0)
        const ty = smooth(fy - y0)
        const g = grids[k]
        const at = (i: number, j: number) => g[((j + n) % n) * n + ((i + n) % n)]
        const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * tx
        const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * tx
        v += (a + (b - a) * ty) * amp
        amp *= 0.5
      })
      h[y * size + x] = v / 0.9625
    }
  }
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const hh = (i: number, j: number) => h[((j + size) % size) * size + ((i + size) % size)]
      const dx = (hh(x + 1, y) - hh(x - 1, y)) * 6
      const dy = (hh(x, y + 1) - hh(x, y - 1)) * 6
      const len = Math.hypot(dx, dy, 1)
      const i = (y * size + x) * 4
      data[i] = ((-dx / len) * 0.5 + 0.5) * 255
      data[i + 1] = ((-dy / len) * 0.5 + 0.5) * 255
      data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255
      data[i + 3] = Math.min(1, Math.max(0, h[y * size + x])) * 255
    }
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.needsUpdate = true
  return t
}

// cellular noise: x = distance to the nearest cell centre, y = to the second nearest, z = cell id
const VORONOI_GLSL = `
vec2 ebHash2(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(p) * 43758.5453);
}
vec3 ebVoronoi(vec2 p) {
  vec2 n = floor(p);
  vec2 f = fract(p);
  float d1 = 8.0;
  float d2 = 8.0;
  float id = 0.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 r = g + ebHash2(n + g) - f;
      float d = dot(r, r);
      if (d < d1) { d2 = d1; d1 = d; id = dot(n + g, vec2(7.0, 113.0)); }
      else if (d < d2) d2 = d;
    }
  }
  return vec3(sqrt(d1), sqrt(d2), fract(sin(id) * 43758.5453));
}
`

/** Adds a world-position varying to a standard material's vertex shader. */
function withWorldPos(vs: string): string {
  return vs
    .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
    .replace('#include <project_vertex>', '#include <project_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;')
}

// ---------- water ----------

function waterMaterial(
  noise: THREE.Texture,
  clock: { value: number },
  ripples: { value: THREE.Vector4[] },
  lagoon: Circle,
  pad: Circle,
  look: { calm: number; shallow: [number, number, number]; deep: [number, number, number]; body?: number; foam?: number; rim?: { color: [number, number, number]; sin: number; soft: number; k: number } } = { calm: 1, shallow: [0.16, 0.5, 0.52], deep: [0.02, 0.13, 0.22] },
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.05,
    metalness: 0,
    transparent: true,
    depthWrite: false,
  })
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = clock
    sh.uniforms.uNoise = { value: noise }
    sh.uniforms.uRip = ripples
    sh.uniforms.uWet = WET
    sh.uniforms.uLagoon = { value: new THREE.Vector3(lagoon.x, lagoon.z, lagoon.r) }
    sh.uniforms.uPad = { value: new THREE.Vector3(pad.x, pad.z, pad.r) }
    // look plan Step 87: per-surface calm and colours (uniforms, so the lagoon and the lake share one program)
    sh.uniforms.uCalm = { value: look.calm }
    sh.uniforms.uShallow = { value: new THREE.Vector3(...look.shallow) }
    sh.uniforms.uDeep = { value: new THREE.Vector3(...look.deep) }
    sh.uniforms.uBody = { value: look.body ?? 0 }
    sh.uniforms.uFoamW = { value: look.foam ?? 2.6 }
    // Step 87 / 82: the crater wall in the reflection below the rim (k 0 = off: the lagoon has no crater round it)
    const rim = look.rim
    sh.uniforms.uRimCol = { value: new THREE.Vector3(...(rim?.color ?? [0, 0, 0])) }
    sh.uniforms.uRim = { value: new THREE.Vector3(rim?.sin ?? 0, rim?.soft ?? 0.1, rim?.k ?? 0) }
    sh.vertexShader = withWorldPos(sh.vertexShader)
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWPos;
        uniform float uTime;
        uniform sampler2D uNoise;
        uniform vec4 uRip[${RIPPLES.max}];
        uniform vec3 uLagoon;
        uniform vec3 uPad;
        uniform float uWet;
        uniform float uCalm;
        uniform vec3 uShallow;
        uniform vec3 uDeep;
        uniform float uBody;
        uniform float uFoamW;
        uniform vec3 uRimCol;
        uniform vec3 uRim;
        vec2 wHash(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float wDist = length(vWPos.xz - uLagoon.xy);
        // a moat round the city: deepest midway between the shore and the city's footing (uPad)
        float wDepth = clamp(min(uLagoon.z - wDist, length(vWPos.xz - uPad.xy) - uPad.z) / 7.0, 0.0, 1.0);
        // two layers of waves drifting different ways
        vec4 wA = texture2D(uNoise, vWPos.xz * 0.075 + uTime * vec2(0.018, 0.011));
        vec4 wB = texture2D(uNoise, vWPos.xz * 0.19 + uTime * vec2(-0.014, 0.023));
        vec2 wSlope = ((wA.xy - 0.5) + (wB.xy - 0.5) * 0.8) * 0.55 * uCalm;
        // ripple rings
        float wCrest = 0.0;
        for (int i = 0; i < ${RIPPLES.max}; i++) {
          vec4 r = uRip[i];
          float age = uTime - r.z;
          if (age <= 0.0 || age > ${RIPPLES.life.toFixed(2)}) continue;
          vec2 d = vWPos.xz - r.xy;
          float L = length(d) + 0.001;
          float dd = L - (${RIPPLES.start.toFixed(2)} + age * ${RIPPLES.speed.toFixed(2)});
          float env = exp(-dd * dd * 2.6) * (1.0 - age / ${RIPPLES.life.toFixed(2)}) * r.w;
          wSlope += (d / L) * cos(dd * 9.0) * env * 0.75;
          wCrest += max(0.0, sin(dd * 9.0)) * env;
        }
        // raindrops: a small ring opening in each cell of a 0.75 m grid, each on its own beat
        if (uWet > 0.0) {
          for (int k = 0; k < 2; k++) {
            vec2 rc = vWPos.xz * (1.3 + float(k) * 0.55) + float(k) * 7.31;
            vec2 rh = wHash(floor(rc));
            float ph = fract(uTime * (1.2 + rh.y * 0.6) + rh.x);
            vec2 dd = fract(rc) - 0.5 - (rh - 0.5) * 0.45;
            float L = length(dd) + 0.001;
            float ring = L - ph * 0.42;
            float env = exp(-ring * ring * 700.0) * (1.0 - ph) * uWet;
            wSlope += (dd / L) * env * 0.9;
          }
        }
        // foam: the shore and round the pad, lacy and breathing
        float shore = 1.0 - smoothstep(0.0, uFoamW, uLagoon.z - wDist);
        float padD = length(vWPos.xz - uPad.xy) - uPad.z;
        float padBand = 1.0 - smoothstep(0.0, 1.6, abs(padD));
        float band = max(shore, padBand * 0.8);
        float lace = texture2D(uNoise, vWPos.xz * 0.32 + vec2(uTime * 0.03, -uTime * 0.02)).a;
        float foam = band * smoothstep(0.45, 0.7, lace + band * 0.45 + 0.12 * sin(uTime * 1.4 - wDist * 1.6));
        // Step 81: past the shore line (only the lake's mesh reaches onto the beach) the water and its foam fade out, or
        // the flat sheet over the sand read as a solid white rim
        float wPast = smoothstep(0.0, 0.5, wDist - uLagoon.z);
        foam *= 1.0 - wPast;
        foam = clamp(foam + wCrest * 0.35, 0.0, 1.0);
        diffuseColor.rgb = mix(mix(uShallow, uDeep, wDepth), vec3(0.92, 0.96, 0.97), foam);
        float wAlpha = mix(mix(0.3, 0.86, wDepth), 0.97, uBody);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.75, foam);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        vec3 wN = normalize(vec3(-wSlope.x, 1.0, -wSlope.y));
        normal = normalize((viewMatrix * vec4(wN, 0.0)).xyz);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        // light dancing on the shallow bed (seen through the water)
        float cA = texture2D(uNoise, vWPos.xz * 0.21 + uTime * vec2(0.03, 0.02) + wSlope * 0.3).a;
        float cB = texture2D(uNoise, vWPos.xz * 0.27 - uTime * vec2(0.025, -0.02)).a;
        float caustic = pow(1.0 - abs(cA - cB) * 2.0, 8.0);
        totalEmissiveRadiance += vec3(0.55, 0.62, 0.5) * caustic * (1.0 - wDepth) * (1.0 - foam) * 0.22 * (1.0 - uBody);`,
      )
      .replace(
        '#include <opaque_fragment>',
        `// fresnel: looking across the water it turns to a mirror of the sky
        float fres = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 4.0);
        diffuseColor.a = clamp(max(mix(wAlpha, 1.0, fres * 0.85), foam * 0.95), 0.0, 1.0) * (1.0 - wPast);
        // a reflection that would hit the crater wall (below the rim) shows the wall's colour, not the sky
        vec3 wR = reflect(normalize(vWPos - cameraPosition), normalize(vec3(-wSlope.x, 1.0, -wSlope.y)));
        float wWall = (1.0 - smoothstep(uRim.x - uRim.y, uRim.x + uRim.y, wR.y)) * uRim.z * (1.0 - foam);
        outgoingLight = mix(outgoingLight, uRimCol, wWall);
        #include <opaque_fragment>`,
      )
  }
  mat.customProgramCacheKey = () => 'eb-water'
  return mat
}

/** Step 87.4: soft drifts of mist inside a round fade (a canvas drawn once). */
function mistTexture(): THREE.Texture {
  const size = 256
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d') as CanvasRenderingContext2D
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (let k = 0; k < 70; k++) {
    const a = rnd() * Math.PI * 2
    const r = Math.sqrt(rnd()) * size * 0.36
    const x = size / 2 + Math.cos(a) * r
    const y = size / 2 + Math.sin(a) * r
    const rad = size * (0.06 + rnd() * 0.12)
    const grad = g.createRadialGradient(x, y, 0, x, y, rad)
    grad.addColorStop(0, `rgba(255,255,255,${(0.12 + rnd() * 0.2).toFixed(3)})`)
    grad.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grad
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2)
  }
  // fade out toward the shore
  g.globalCompositeOperation = 'destination-in'
  const fade = g.createRadialGradient(size / 2, size / 2, size * 0.2, size / 2, size / 2, size / 2)
  fade.addColorStop(0, 'rgba(0,0,0,1)')
  fade.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = fade
  g.fillRect(0, 0, size, size)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

// ---------- lava ----------

function lavaMaterial(noise: THREE.Texture, clock: { value: number }, centre: THREE.Vector2, r: number, seed: number): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0, emissive: 0x000000 })
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = clock
    sh.uniforms.uNoise = { value: noise }
    sh.uniforms.uPool = { value: new THREE.Vector4(centre.x, centre.y, r, seed) }
    sh.vertexShader = withWorldPos(sh.vertexShader)
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWPos;
        uniform float uTime;
        uniform sampler2D uNoise;
        uniform vec4 uPool;
        ${VORONOI_GLSL}
        // crust height: high on the plates, falling into the cracks; the cracks open and close per plate
        float lavaCrack(vec2 p, out float id) {
          vec3 v = ebVoronoi(p);
          id = v.z;
          float open = 0.5 + 0.5 * sin(uTime * 0.55 + v.z * 6.283);
          return 1.0 - smoothstep(0.02, 0.1 + 0.16 * open, v.y - v.x);
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 lq = vWPos.xz - uPool.xy;
        float lr = length(lq) / uPool.z;
        // the crust drifts slowly out from the middle and turns
        float ang = uTime * 0.02;
        vec2 lp = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * lq * (1.25 - lr * 0.2) + uPool.w;
        float lid;
        float crack = lavaCrack(lp, lid);
        float lwob = texture2D(uNoise, lq * 0.18 + uPool.w + uTime * 0.01).a;
        float molten = 1.0 - smoothstep(0.12, 0.5, lr + (lwob - 0.5) * 0.35);
        float rimCrust = smoothstep(0.75, 1.0, lr);
        float glow = clamp(max(crack * (1.0 - rimCrust * 0.7), molten), 0.0, 1.0);
        float pulse = 0.85 + 0.15 * sin(uTime * 2.3 + lid * 6.283) * sin(uTime * 0.9 + lr * 4.0);
        vec3 crust = mix(vec3(0.07, 0.055, 0.05), vec3(0.16, 0.11, 0.09), lid * 0.6 + lwob * 0.4);
        diffuseColor.rgb = mix(crust, vec3(0.02), glow);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(0.9, 0.45, glow);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        // plates tilt a little each way and bevel down into the cracks
        float e = 0.06;
        float i1;
        float hx = lavaCrack(lp + vec2(e, 0.0), i1) - crack;
        float hz = lavaCrack(lp + vec2(0.0, e), i1) - crack;
        vec2 tilt = (ebHash2(vec2(lid * 91.0, lid * 17.0)) - 0.5) * 0.35;
        vec3 lN = normalize(vec3(hx * 2.5 + tilt.x, 1.0, hz * 2.5 + tilt.y));
        normal = normalize((viewMatrix * vec4(lN, 0.0)).xyz);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        vec3 hot = mix(vec3(1.0, 0.28, 0.04), vec3(1.0, 0.75, 0.3), glow * glow);
        totalEmissiveRadiance += hot * glow * pulse * 2.4 + vec3(0.25, 0.05, 0.0) * (1.0 - glow) * (1.0 - rimCrust) * 0.6;`,
      )
  }
  mat.customProgramCacheKey = () => 'eb-lava'
  return mat
}

// ---------- ice ----------

function iceMaterial(noise: THREE.Texture, centre: THREE.Vector2, r: number, seed: number): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.05, metalness: 0, transparent: true, depthWrite: false })
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uNoise = { value: noise }
    sh.uniforms.uPool = { value: new THREE.Vector4(centre.x, centre.y, r, seed) }
    sh.vertexShader = withWorldPos(sh.vertexShader)
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWPos;
        uniform sampler2D uNoise;
        uniform vec4 uPool;
        ${VORONOI_GLSL}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 iq = vWPos.xz - uPool.xy;
        float ir = length(iq) / uPool.z;
        vec3 plates = ebVoronoi(iq * 0.95 + uPool.w);
        float crack = 1.0 - smoothstep(0.012, 0.045, plates.y - plates.x);
        // cracks deep inside the ice, seen at an angle through the surface
        vec3 V = normalize(cameraPosition - vWPos);
        vec2 deepOff = -V.xz / max(V.y, 0.25) * 0.35;
        vec3 deepV = ebVoronoi((iq + deepOff) * 1.6 + uPool.w * 1.7);
        float deepCrack = 1.0 - smoothstep(0.015, 0.06, deepV.y - deepV.x);
        float fn = texture2D(uNoise, iq * 0.35 + uPool.w).a;
        float frost = smoothstep(0.74, 1.0, ir + (fn - 0.5) * 0.35);
        vec3 iceCol = mix(vec3(0.1, 0.32, 0.5), vec3(0.32, 0.6, 0.78), ir * 0.7 + plates.z * 0.3);
        iceCol = mix(iceCol, vec3(0.6, 0.82, 0.95), deepCrack * 0.5);
        iceCol = mix(iceCol, vec3(0.92, 0.97, 1.0), max(crack * 0.8, frost));
        diffuseColor.rgb = iceCol;
        float iAlpha = mix(0.5, 0.95, max(max(frost, crack * 0.8), deepCrack * 0.3));`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(0.12, 0.75, max(frost, crack * 0.5));`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        // each plate is tilted a little differently, so the sun glints off some and not others
        vec2 itilt = (ebHash2(vec2(plates.z * 53.0, plates.z * 29.0)) - 0.5) * 0.16;
        vec3 iN = normalize(vec3(itilt.x, 1.0, itilt.y));
        normal = normalize((viewMatrix * vec4(iN, 0.0)).xyz);`,
      )
      .replace(
        '#include <opaque_fragment>',
        `diffuseColor.a = iAlpha;
        #include <opaque_fragment>`,
      )
  }
  mat.customProgramCacheKey = () => 'eb-ice'
  return mat
}

// ---------- heat haze (post pass) ----------

// `pools` lava pools plus `fires` moving heat sources (fireballs, flame rings: MASTER_PLAN 6.1).
export const HEAT = { pools: 3, fires: 3, height: 3.2, far: 70 }
const HEAT_SLOTS = HEAT.pools + HEAT.fires
export const RIP_SLOTS = 4

/** Screen-space shimmer above the lava pools: wobbles the picture in a column over each pool. */
export const HeatHazeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    // per pool: screen x, ground y, top y (0..1), half width
    uHeat: { value: Array.from({ length: HEAT_SLOTS }, () => new THREE.Vector4()) },
    uOn: { value: Array.from({ length: HEAT_SLOTS }, () => 0) },
    // air ripples (MASTER_PLAN 6.4): screen x, y (0..1), radius (in screen heights), strength
    uRip: { value: Array.from({ length: RIP_SLOTS }, () => new THREE.Vector4()) },
    uAspect: { value: 1 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform vec4 uHeat[${HEAT_SLOTS}];
    uniform float uOn[${HEAT_SLOTS}];
    uniform vec4 uRip[${RIP_SLOTS}];
    uniform float uAspect;
    varying vec2 vUv;
    void main() {
      vec2 off = vec2(0.0);
      for (int i = 0; i < ${HEAT_SLOTS}; i++) {
        if (uOn[i] <= 0.0) continue;
        vec4 h = uHeat[i];
        float dx = (vUv.x - h.x) / max(h.w, 1e-4);
        if (abs(dx) > 1.0) continue;
        float span = max(h.z - h.y, 1e-4);
        float t = (vUv.y - h.y) / span;
        if (t < -0.08 || t > 1.0) continue;
        float w = (1.0 - dx * dx) * smoothstep(-0.08, 0.15, t) * (1.0 - smoothstep(0.4, 1.0, t)) * uOn[i];
        float k = 1.0 / span;
        off.x += sin(vUv.y * 38.0 * k - uTime * 7.0 + vUv.x * 60.0) * 0.004 * w * h.w * 6.0;
        off.y += sin(vUv.x * 30.0 / h.w + uTime * 5.3) * 0.0025 * w * span;
      }
      // air ripples: the picture bends in a band round each growing ring, like air pushed outward
      for (int i = 0; i < ${RIP_SLOTS}; i++) {
        vec4 r = uRip[i];
        if (r.w <= 0.0) continue;
        vec2 d = (vUv - r.xy) * vec2(uAspect, 1.0);
        float l = length(d);
        float w = max(r.z * 0.4, 0.006);
        float x = (l - r.z) / w;
        if (abs(x) > 2.5) continue;
        vec2 dir = l > 1e-4 ? d / l : vec2(0.0);
        off += dir * vec2(1.0 / uAspect, 1.0) * exp(-x * x) * sin(x * 2.4 + 1.0) * r.w * 0.012;
      }
      gl_FragColor = texture2D(tDiffuse, vUv + off);
    }`,
}

// ---------- building it ----------

/** A disc in world space lying on the drawn ground: flat at `y`, but never under the ground
 *  triangles (2 m apart, they can rise across the edge of a flat pool and cut a notch in it). */
function poolDisc(x: number, z: number, r: number, y: number, lift: number): THREE.BufferGeometry {
  const g = new THREE.RingGeometry(0.001, r, 48, 8)
  g.rotateX(-Math.PI / 2)
  const p = g.getAttribute('position') as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) {
    const wx = x + p.getX(i)
    const wz = z + p.getZ(i)
    p.setXYZ(i, wx, Math.max(y, surfaceAt(wx, wz)) + lift, wz)
  }
  g.computeVertexNormals()
  g.computeBoundingSphere()
  return g
}

export interface Surfaces {
  update(time: number): void
  /** Something touched the lagoon at (x, z): start a ring if that is open water. */
  ripple(x: number, z: number, strength: number): void
  /** True when (x, z) is open lagoon water. */
  wet(x: number, z: number): boolean
  /** The lava pools, for the heat shimmer (world position of each pool's middle and its radius). */
  heat: { x: number; y: number; z: number; r: number }[]
  /** The surfaces' own clock (seconds). */
  clock(): number
}

export function buildSurfaces(
  scene: THREE.Scene,
  lagoon: Circle,
  pad: Circle,
  hazards: (Circle & { kind: 'lava' | 'ice' })[],
  lake: { r: number; surface: number; island: number } | null = null,
): Surfaces {
  // one per page (Step 97: one per world build was never freed: it sits in shader uniforms)
  const noise = (waterNoise ??= noiseTexture())
  const clock = { value: 0 }
  const rippleList = makeRipples()
  const rippleU = { value: rippleList.map(() => new THREE.Vector4(0, 0, -1e9, 0)) }
  // dry places inside the lagoon: the Water base's pad and any ice sheet
  const pads = [pad, ...hazards.filter((h) => h.kind === 'ice').map((h) => ({ x: h.x, z: h.z, r: h.r + 0.3 }))]

  const water = new THREE.Mesh(new THREE.RingGeometry(Math.max(0.1, pad.r - 0.6), lagoon.r, 96, 3), waterMaterial(noise, clock, rippleU, lagoon, pad))
  water.rotation.x = -Math.PI / 2
  water.position.set(lagoon.x, heightAt(lagoon.x, lagoon.z) + 0.05, lagoon.z)
  water.receiveShadow = true
  water.renderOrder = 1
  water.userData.onTerrain = true
  water.userData.noAO = true
  scene.add(water)
  // look plan Step 86: a lake in the middle (Kagami Caldera) with the same water look, flat at its surface; the island
  // is its dry pad (the causeways stand out of it as ground)
  const lakeC = lake ? { x: 0, z: 0, r: lake.r } : null
  const islandC = lake ? { x: 0, z: 0, r: lake.island } : null
  if (lake && lakeC && islandC) {
    const lakeMat = waterMaterial(noise, clock, rippleU, { ...lakeC, r: lake.r + LAKE_LOOK.shore }, islandC, LAKE_LOOK)
    lakeMat.envMapIntensity = LAKE_LOOK.sky
    const lw = new THREE.Mesh(new THREE.RingGeometry(Math.max(0.1, lake.island - 2), lake.r + LAKE_LOOK.edge, 128, 4), lakeMat)
    lw.rotation.x = -Math.PI / 2
    lw.position.set(0, lake.surface, 0)
    lw.receiveShadow = true
    lw.renderOrder = 1
    lw.userData.noAO = true
    lw.name = 'lake'
    scene.add(lw)
    // Step 87.4: morning mist lying on the lake, thinning as the match goes on (LAKE_MIST, opacity only)
    const mistTex = mistTexture()
    LAKE_LOOK.mist.heights.forEach((dy, i) => {
      const m = new THREE.MeshBasicMaterial({ map: mistTex, color: LAKE_LOOK.mist.color, transparent: true, depthWrite: false, opacity: LAKE_LOOK.mist.opacity })
      const sheet = new THREE.Mesh(new THREE.PlaneGeometry(lake.r * 2.3, lake.r * 2.3), m)
      sheet.rotation.x = -Math.PI / 2
      sheet.rotation.z = i * 2.1
      sheet.position.set(0, lake.surface + dy, 0)
      sheet.renderOrder = 3
      sheet.userData.noAO = true
      const spin = LAKE_LOOK.mist.spin[i % LAKE_LOOK.mist.spin.length]
      const [f0, f1] = LAKE_LOOK.mist.fade
      sheet.onBeforeRender = (_r, _s, cam) => {
        sheet.rotation.z = i * 2.1 + clock.value * spin
        const above = Math.min(1, Math.max(0, (cam.position.y - sheet.position.y - f0) / (f1 - f0)))
        // from high up the sheets cover the whole lake like frosted glass: they thin out there too
        const [h0, h1] = LAKE_LOOK.mist.high
        const high = 1 - Math.min(1, Math.max(0, (cam.position.y - sheet.position.y - h0) / (h1 - h0))) * 0.8
        m.opacity = LAKE_LOOK.mist.opacity * LAKE_MIST.value * (1 - i * 0.22) * above * high
      }
      sheet.name = 'lake-mist'
      scene.add(sheet)
    })
  }
  // the lake counts only where its water covers the ground (not on the raised causeways)
  const inAny = (x: number, z: number) => inWater(x, z, lagoon, pads) || (!!lake && !!lakeC && !!islandC && inWater(x, z, lakeC, [islandC]) && heightAt(x, z) < lake.surface - 0.05)

  const heat: Surfaces['heat'] = []
  const emberSrc: THREE.Vector3[] = []
  const mistSrc: THREE.Vector3[] = []
  let seed = 3.1
  for (const h of hazards) {
    seed += 7.3
    const y = heightAt(h.x, h.z)
    if (h.kind === 'lava') {
      const pool = new THREE.Mesh(poolDisc(h.x, h.z, h.r + 0.25, y, 0.06), lavaMaterial(noise, clock, new THREE.Vector2(h.x, h.z), h.r + 0.25, seed))
      pool.receiveShadow = true
      pool.userData.onTerrain = true
      scene.add(pool)
      heat.push({ x: h.x, y: y + 0.06, z: h.z, r: h.r })
      // Step 76.1: the glow round the pool, stronger as the light goes (city-look.ts CITY_NIGHT)
      const glow = new THREE.Mesh(
        poolDisc(h.x, h.z, h.r * HAZARD_LOOK.lavaGlow.size, y, 0.1),
        new THREE.MeshBasicMaterial({ map: glowDisc(), color: HAZARD_LOOK.lavaGlow.color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: HAZARD_LOOK.lavaGlow.day }),
      )
      glow.onBeforeRender = () => {
        ;(glow.material as THREE.MeshBasicMaterial).opacity = HAZARD_LOOK.lavaGlow.day + (HAZARD_LOOK.lavaGlow.night - HAZARD_LOOK.lavaGlow.day) * CITY_NIGHT.value
      }
      glow.renderOrder = 2
      glow.userData.onTerrain = true
      glow.userData.noAO = true
      scene.add(glow)
      for (let k = 0; k < 6; k++) {
        const a = k * 2.4
        const rr = h.r * 0.6 * ((k % 3) / 3 + 0.2)
        emberSrc.push(new THREE.Vector3(h.x + Math.sin(a) * rr, y + 0.15, h.z + Math.cos(a) * rr))
      }
    } else {
      const sheet = new THREE.Mesh(poolDisc(h.x, h.z, h.r + 0.15, y, 0.09), iceMaterial(noise, new THREE.Vector2(h.x, h.z), h.r + 0.15, seed))
      sheet.receiveShadow = true
      sheet.renderOrder = 2
      sheet.userData.onTerrain = true
      scene.add(sheet)
      for (let k = 0; k < 8; k++) {
        const a = k * 0.785
        mistSrc.push(new THREE.Vector3(h.x + Math.sin(a) * h.r * 0.55, y + 0.25, h.z + Math.cos(a) * h.r * 0.55))
      }
    }
  }
  if (emberSrc.length) scene.add(risers('lava-embers', emberSrc, 120, 0xff8a33, { life: 2.8, rise: 3.6, spread: 1.6, size: 0.08, drift: 1.4 }, clock))
  // Step 76.2: cold mist low over the ice
  if (mistSrc.length) scene.add(risers('ice-mist', mistSrc, HAZARD_LOOK.mist.count, HAZARD_LOOK.mist.color, HAZARD_LOOK.mist.look, clock))

  let last = -1
  return {
    heat,
    update(time: number) {
      // never jump more than 1/20 s a frame (a slow frame or a stalled tab)
      if (last >= 0) clock.value += Math.min(0.05, Math.max(0, time - last))
      last = time
    },
    ripple(x: number, z: number, strength: number) {
      if (!inAny(x, z)) return
      addRipple(rippleList, x, z, clock.value, strength)
      rippleList.forEach((r, i) => rippleU.value[i].set(r.x, r.z, r.t0, r.s))
    },
    wet(x: number, z: number) {
      return inAny(x, z)
    },
    clock() {
      return clock.value
    },
  }
}

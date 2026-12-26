// Realistic ground and vegetation: a detailed ground material (grass, dirt and rock blended by slope
// and noise over the painted base colours), Japanese black pines and autumn maples, wind-swept grass,
// bushes and scattered rocks. Everything is instanced (a handful of draw calls) and placed with a
// fixed seed, so the map looks the same every match. Phones get fewer plants.
import { ruinAt } from './ruins.ts'
import { currentMap } from './maps.ts'
import { fortressFeatures } from './fortress.ts'
import { plantBlocker } from './fortress-visuals.ts'
import { ROAD, outsideValley, roadHalf, roadX } from './outposts.ts'
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { BASE_POS, FIELD_LIMIT, LAYOUTS, ORDER, WORLD_HALF, landIndex } from './elements.ts'
import { usesLevels } from './ground-lod.ts'
import { simplifyTo } from './lod.ts'
import { CITY } from './base-plan.ts'
import { BOWL, HAZARDS, LAGOON, RIDGES, TERRAIN, heightAt, slopeAt, surfaceAt, valueNoise } from './terrain.ts'
import { stepAt } from './caldera.ts'
import { PLANT_SHARE, STORM, WIND_GLSL } from './wind.ts'
import { COURT_COLOR, COURT_PARS, COURT_ROUGH, courtGround } from './court-ground.ts'
import { courtAt, courtDiscs } from './arena-set.ts'
import { AIR } from './air-fx.ts'
import { WET } from './weather.ts'
import type { ConcreteTier } from './perf.ts'
import { FIELD_COLORS, fieldAt, isFlower, lookFor, sideTrees, spotHash } from './map-look.ts'

/** Light through the grass blades (a share of their colour, added as glow). Set by the time of day (sky.ts
 * `bladeGlow`): sunlight shines through thin blades, moonlight hardly does. */
export const BLADE_GLOW = { value: 0.16 }

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
// Plant counts: desktop / phone.
// Grass, bushes and rocks are built at the most a device ever shows; the quality tier shows a share
// of them (`PLANT_SHARE` in wind.ts, `setDetail`). Trees stay (they are things you bump into).
// (Tim, after step 3: fewer trees. About half the old 320 / 210, and the field itself more open:
// most stand on the rim hills now.)
const COUNT = coarse
  ? { pines: 80, maples: 45, grass: 8000, bushes: 160, rocks: 150 }
  : { pines: 150, maples: 90, grass: 11000, bushes: 260, rocks: 220 }
// Leafy crowns (Step 67): clusters of leaf cards, see TREE_LOOK.

// ---------------- tileable detail textures ----------------

// Periodic value noise so the texture tiles seamlessly.
function tileNoise(x: number, y: number, period: number, seed: number): number {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const h = (a: number, b: number) => {
    const aa = ((a % period) + period) % period
    const bb = ((b % period) + period) % period
    let k = (aa * 374761393 + bb * 668265263 + seed * 2246822519) | 0
    k = Math.imul(k ^ (k >>> 13), 1274126177)
    return ((k ^ (k >>> 16)) >>> 0) / 4294967295
  }
  const sx = fx * fx * (3 - 2 * fx)
  const sy = fy * fy * (3 - 2 * fy)
  const a = h(ix, iy)
  const b = h(ix + 1, iy)
  const c = h(ix, iy + 1)
  const d = h(ix + 1, iy + 1)
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy
}

function detailTexture(size: number, seed: number, paint: (n: number, fine: number, x: number, y: number) => [number, number, number]): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D
  const img = ctx.createImageData(size, size)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size
      const v = y / size
      const n = 0.5 * tileNoise(u * 4, v * 4, 4, seed) + 0.3 * tileNoise(u * 12, v * 12, 12, seed + 1) + 0.2 * tileNoise(u * 40, v * 40, 40, seed + 2)
      const fine = tileNoise(u * 128, v * 128, 128, seed + 3)
      const [r, g, b] = paint(n, fine, u, v)
      const i = (y * size + x) * 4
      img.data[i] = Math.max(0, Math.min(255, r))
      img.data[i + 1] = Math.max(0, Math.min(255, g))
      img.data[i + 2] = Math.max(0, Math.min(255, b))
      img.data[i + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

// Photo-scanned ground (Poly Haven, CC0; public/textures/LICENSE.txt): colour + surface-bump (normal)
// maps for grass, dirt and rock. The procedural textures above stand in until the photos load (and
// if they ever fail to), so the ground is never blank.
const PHOTO = {
  grass: 'sparse_grass',
  dirt: 'forest_ground_04',
  rock: 'rock_face',
  // How strongly the bump maps tilt the lighting (0 = flat).
  bump: 0.9,
}

function flatNormal(): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1)
  t.needsUpdate = true
  return t
}

/**
 * Turn the painted ground material into a detailed one. The painted map stays as the big colour
 * pattern (base zones, paths, lava cracks); grass, dirt and rock detail is laid over it by world
 * position: rock on steep slopes and ridges, dirt in worn patches, grass elsewhere.
 */
/** Look plan Step 65: shared ground-shader switches. `bomb` breaks up the tiling (a second, turned copy of the
 *  grass and dirt blended in by a large noise; 0 on Low, the map's `look.bomb` on Medium / High: a uniform, never a
 *  new program); `tri` turns on triplanar rock on steep ground. Set by `game.ts` with the quality tier. */
export const GROUND_DETAIL = {
  bomb: { value: 1 },
  tri: { value: 1 },
  /** Step 94.3: cloud shadows drifting over the ground (the map's `look.cloudShadow` on Medium / High, 0 on Low) and
   *  their clock (seconds; `nature.update`) */
  cloud: { value: 0 },
  cloudT: { value: 0 },
  /** Tim 13 Dec: contact shading where walls, trunks, rocks and houses meet the ground (`contact-ao.ts`; one byte a
   *  texel over the whole field, set by `world.ts` once its colliders are known; a black texel until then), the
   *  field's half-size it covers, and how dark full shading makes the ground */
  ao: { value: blackTexel() as THREE.Texture },
  aoHalf: { value: 1 },
  aoK: { value: 0.6 },
}

export function blackTexel(): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array([0]), 1, 1, THREE.RedFormat)
  t.needsUpdate = true
  return t
}

/** Step 94.3: the cloud shadows' size (noise scale per metre), drift (m/s along x and z) and how much sky they cover */
export const CLOUD_SHADOW = { scale: 0.0042, drift: [2.4, 1.1], cover: [0.5, 0.72] }

/** The ground detail textures, made once per page and shared by every ground material (look plan Step 97: they
 *  were painted again and the photos loaded again on every world build, and never freed, so each map switch left
 *  eleven textures on the GPU). The procedural ones stand in until each photo arrives. */
let detailTex: Record<'tGrass' | 'tDirt' | 'tRock' | 'tPatch' | 'nGrass' | 'nDirt' | 'nRock', { value: THREE.Texture }> | null = null
function groundDetailTextures(): NonNullable<typeof detailTex> {
  if (detailTex) return detailTex
  const size = coarse ? 256 : 512
  const grass = detailTexture(size, 11, (n, f) => [70 + 60 * n + 40 * f, 96 + 70 * n + 30 * f, 38 + 30 * n])
  const dirt = detailTexture(size, 23, (n, f) => [112 + 50 * n + 40 * f, 88 + 40 * n + 30 * f, 62 + 30 * n + 20 * f])
  const rock = detailTexture(size, 37, (n, f) => {
    const c = 92 + 70 * n + 50 * f * f
    return [c, c * 0.96, c * 0.9]
  })
  // Large soft patches (where dirt shows through the grass): a low-frequency noise of its own.
  const patches = detailTexture(128, 53, (n) => [255 * n, 255 * n, 255 * n])
  patches.colorSpace = THREE.NoColorSpace
  const flat = flatNormal()
  const t = {
    tGrass: { value: grass as THREE.Texture },
    tDirt: { value: dirt as THREE.Texture },
    tRock: { value: rock as THREE.Texture },
    tPatch: { value: patches as THREE.Texture },
    nGrass: { value: flat as THREE.Texture },
    nDirt: { value: flat as THREE.Texture },
    nRock: { value: flat as THREE.Texture },
  }
  // Load the photos; each swaps in when ready (in every ground material at once: they share these uniforms).
  const loader = new THREE.TextureLoader()
  const load = (file: string, color: boolean, slot: { value: THREE.Texture }) => {
    loader.load(`./textures/${file}.jpg`, (tex) => {
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping
      tex.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace
      tex.anisotropy = coarse ? 4 : 8
      slot.value = tex
    })
  }
  load(`${PHOTO.grass}_col`, true, t.tGrass)
  load(`${PHOTO.dirt}_col`, true, t.tDirt)
  load(`${PHOTO.rock}_col`, true, t.tRock)
  load(`${PHOTO.grass}_nor`, false, t.nGrass)
  load(`${PHOTO.dirt}_nor`, false, t.nDirt)
  load(`${PHOTO.rock}_nor`, false, t.nRock)
  detailTex = t
  return t
}

/** Trodden earth in the painted map (world.ts): how much alpha it takes away. */
export const SOIL_ALPHA = 0.4
/** The painted map holds half a metre a pixel, so a path's edge and a land's border smeared: what is read from it is moved
 *  about by this much (m), in patches this often (per m), and the border frays. */
const FRAY = { by: 0.42, often: 0.115 }

export function detailGround(mat: THREE.MeshStandardMaterial): { dispose(): void } {
  const court = courtGround(currentMap(), coarse)
  const u = {
    ...groundDetailTextures(),
    ...(court?.uniforms ?? {}),
    uBump: { value: PHOTO.bump },
    // a dry grassland map (MASTER_PLAN 8.8): bleached grass, few mud patches; 0 on the first map
    uDry: { value: currentMap().ground?.dry ?? 0 },
    uLush: { value: currentMap().ground?.lush ?? 0 },
  }
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u)
    shader.uniforms.uWet = WET
    shader.uniforms.uBomb = GROUND_DETAIL.bomb
    shader.uniforms.uTri = GROUND_DETAIL.tri
    shader.uniforms.uCloud = GROUND_DETAIL.cloud
    shader.uniforms.uCloudT = GROUND_DETAIL.cloudT
    shader.uniforms.tAo = GROUND_DETAIL.ao
    shader.uniforms.uAoHalf = GROUND_DETAIL.aoHalf
    shader.uniforms.uAoK = GROUND_DETAIL.aoK
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorldPos;\nvarying vec3 vWorldNormal;')
      .replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWorldNormal = normalize(mat3(modelMatrix) * objectNormal);',
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        uniform sampler2D tGrass;
        uniform sampler2D tDirt;
        uniform sampler2D tRock;
        uniform sampler2D tPatch;
        uniform sampler2D nGrass;
        uniform sampler2D nDirt;
        uniform sampler2D nRock;
        uniform float uBump;
        uniform float uWet;
        uniform float uDry;
        uniform float uLush;
        uniform float uBomb;
        uniform float uTri;
        uniform float uCloud;
        uniform float uCloudT;
        uniform sampler2D tAo;
        uniform float uAoHalf;
        uniform float uAoK;
        float gPuddle;
        float gDirtW;
        float gRockW;
        float gWetW;
        float gNear;
        float gGrain;
        ${court ? COURT_PARS : ''}`,
      )
      .replace(
        '#include <map_fragment>',
        `float gFray = texture2D(tPatch, vWorldPos.xz * ${FRAY.often.toFixed(3)} + 0.43).r * 18.0;
        diffuseColor *= texture2D(map, vMapUv + vec2(cos(gFray), sin(gFray)) * ${FRAY.by.toFixed(2)} / (2.0 * uAoHalf));
        // trodden earth, painted into the alpha (world.ts)
        float gSoil = clamp((1.0 - diffuseColor.a) * ${(1 / SOIL_ALPHA).toFixed(2)}, 0.0, 1.0);
        diffuseColor.a = 1.0;
        {
          vec2 w = vWorldPos.xz;
          // Two scales of each texture hide the tiling; within a few metres of the camera a third,
          // finer one (about 1 m across) keeps the ground sharp instead of soft (MASTER_PLAN 3.4).
          gNear = 1.0 - smoothstep(5.0, 16.0, distance(vWorldPos, cameraPosition));
          vec3 g = mix(texture2D(tGrass, w * 0.31).rgb, texture2D(tGrass, w * 0.053).rgb, 0.28);
          vec3 d = mix(texture2D(tDirt, w * 0.27).rgb, texture2D(tDirt, w * 0.047).rgb, 0.28);
          vec3 r = mix(texture2D(tRock, w * 0.17).rgb, texture2D(tRock, w * 0.035).rgb, 0.4);
          // Step 65.1: a second copy turned 45 degrees and shifted, blended in by a large noise: no tile repeats
          if (uBomb > 0.0) {
            float bm = smoothstep(0.36, 0.64, texture2D(tPatch, w * 0.061 + 0.33).r) * uBomb;
            vec2 rw = mat2(0.7071, -0.7071, 0.7071, 0.7071) * w;
            g = mix(g, mix(texture2D(tGrass, rw * 0.29 + 0.41).rgb, g, 0.3), bm);
            d = mix(d, mix(texture2D(tDirt, rw * 0.25 + 0.17).rgb, d, 0.3), bm);
          }
          if (gNear > 0.0) {
            g = mix(g, g * (texture2D(tGrass, w * 0.93 + 0.37).rgb * 1.6 + 0.2), 0.45 * gNear);
            d = mix(d, d * (texture2D(tDirt, w * 0.87 + 0.21).rgb * 1.6 + 0.2), 0.45 * gNear);
          }
          float slope = 1.0 - clamp(vWorldNormal.y, 0.0, 1.0);
          float patchy = texture2D(tPatch, w * 0.011).r;
          float patch2 = texture2D(tPatch, w * 0.023 + 0.5).r;
          // dirt in worn patches and where the ground starts to tilt (soil slips, grass thins)
          gDirtW = max(smoothstep(0.5, 0.66, patchy), smoothstep(0.07, 0.16, slope) * 0.75);
          // and along the roads, whatever land they cross
          gDirtW = max(gDirtW, gSoil * 0.9);
          gRockW = smoothstep(0.12, 0.28, slope);
          // soil and grass meet along their own grain (whichever stands higher shows), not in a soft smear
          float gl0 = dot(g, vec3(0.3, 0.59, 0.11));
          float dl0 = dot(d, vec3(0.3, 0.59, 0.11));
          gDirtW = smoothstep(0.32, 0.68, gDirtW + (dl0 * 0.8 - gl0) * 3.2 * gDirtW * (1.0 - gDirtW));
          // mud: wet ground in the low dips and on flat soggy patches; water runs off slopes
          float low = smoothstep(-1.4, -3.8, vWorldPos.y);
          gWetW = clamp(low * smoothstep(0.38, 0.62, patch2) * 1.25 + smoothstep(0.78, 0.9, patch2) * 0.5, 0.0, 1.0) * (1.0 - smoothstep(0.04, 0.12, slope));
          // rain (MASTER_PLAN 3.7): the dips turn to mud, standing puddles in the flattest low spots
          gWetW = max(gWetW, uWet * clamp(low * 1.4 + smoothstep(0.62, 0.8, patch2) * 0.8, 0.0, 1.0) * (1.0 - smoothstep(0.03, 0.09, slope)));
          gPuddle = uWet * smoothstep(0.72, 0.86, patch2 + low * 0.45) * (1.0 - smoothstep(0.012, 0.045, slope));
          // Step 65.2: rock on steep ground projected from the side it faces, so cliffs do not stretch
          if (uTri > 0.0 && gRockW > 0.01) {
            vec3 an = pow(abs(normalize(vWorldNormal)), vec3(4.0));
            an /= (an.x + an.y + an.z);
            vec3 rx = mix(texture2D(tRock, vWorldPos.zy * 0.17).rgb, texture2D(tRock, vWorldPos.zy * 0.035).rgb, 0.4);
            vec3 rz = mix(texture2D(tRock, vWorldPos.xy * 0.17).rgb, texture2D(tRock, vWorldPos.xy * 0.035).rgb, 0.4);
            r = r * an.y + rx * an.x + rz * an.z;
          }
          // Tim 13 Dec: the rock breaks up too (a slope's rock read as big even tiles); after the triplanar pick, a
          // turned copy along the face's own plane, blended in by a noise
          if (uBomb > 0.0 && gRockW > 0.01) {
            vec3 an2 = abs(vWorldNormal);
            vec2 pw = an2.y > max(an2.x, an2.z) ? w : (an2.x > an2.z ? vWorldPos.zy : vWorldPos.xy);
            float bm2 = smoothstep(0.3, 0.7, texture2D(tPatch, pw * 0.037 + 0.71).r) * uBomb;
            vec2 rp = mat2(0.8, -0.6, 0.6, 0.8) * pw;
            r = mix(r, texture2D(tRock, rp * 0.11 + 0.53).rgb * 0.65 + r * 0.35, bm2);
            r *= mix(0.88, 1.08, texture2D(tPatch, pw * 0.083 + 0.19).r);
          }
          // a lush map (MapDef.ground.lush): the brown-olive grass photo turned a sunlit yellow-green
          g = mix(g, dot(g, vec3(0.3, 0.59, 0.11)) * vec3(1.6, 1.82, 0.72), uLush * 0.72);
          if (uDry > 0.0) {
            // sun-bleached grass (not on a lush map), the soil pale and dusty, mud only in the deepest dips
            float gl = dot(g, vec3(0.3, 0.59, 0.11));
            g = mix(g, gl * vec3(1.42, 1.18, 0.66) + vec3(0.03, 0.02, 0.0), uDry * 0.7 * (1.0 - uLush));
            d = mix(d, d * vec3(1.18, 1.1, 0.98), uDry * 0.6);
            gWetW *= 1.0 - uDry * 0.9;
            gDirtW *= 1.0 - uDry * 0.3 * (1.0 - gSoil);
          }
          vec3 mud = d * vec3(0.52, 0.44, 0.36);
          vec3 detail = mix(mix(mix(g, d, gDirtW), mud, gWetW), r, gRockW);
          // big, slow changes across the field (tens of metres), so it never reads as one even
          // paint: lusher and drier stretches, lighter and darker ground
          float macro = texture2D(tPatch, w * 0.0047 + 0.17).r;
          float macro2 = texture2D(tPatch, w * 0.0023 + 0.61).r;
          detail *= mix(0.84, 1.1, macro);
          detail = mix(detail, detail * vec3(1.1, 1.02, 0.8), smoothstep(0.45, 0.85, macro2) * (1.0 - gRockW) * (1.0 - gWetW));
          detail = mix(detail, detail * vec3(0.86, 1.02, 0.9), smoothstep(0.55, 0.15, macro2) * (1.0 - gDirtW) * (1.0 - gRockW));
          // The painted map keeps the big colours (base zones, lava, ice); detail adds the texture.
          float paintLum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
          vec3 gPaint = diffuseColor.rgb;
          vec3 tinted = detail * (diffuseColor.rgb / max(paintLum, 0.05)) * 0.55 + detail * 0.45;
          diffuseColor.rgb = mix(diffuseColor.rgb, tinted, 0.88);
          gGrain = dot(detail, vec3(0.3, 0.59, 0.11));
          vec3 paintHue = pow(gPaint / max(paintLum, 0.05), vec3(0.8));
          ${court ? COURT_COLOR : ''}
          // soaked ground is darker; a puddle is darker still (it shows the sky instead)
          diffuseColor.rgb *= mix(1.0, 0.68, uWet * (1.0 - gRockW * 0.3)) * mix(1.0, 0.4, gPuddle);
          // Step 94.3: slow cloud shadows drifting across the land
          if (uCloud > 0.0) {
            vec2 cw = (w - vec2(${CLOUD_SHADOW.drift[0].toFixed(2)}, ${CLOUD_SHADOW.drift[1].toFixed(2)}) * uCloudT) * ${CLOUD_SHADOW.scale.toFixed(4)};
            float cs = smoothstep(${CLOUD_SHADOW.cover[0].toFixed(2)}, ${CLOUD_SHADOW.cover[1].toFixed(2)}, texture2D(tPatch, cw + 0.29).r * 0.65 + texture2D(tPatch, cw * 2.3 + 0.71).r * 0.35);
            diffuseColor.rgb *= 1.0 - uCloud * cs;
          }
          // Tim 13 Dec: soft contact shading at the foot of walls, trunks, rocks and houses
          diffuseColor.rgb *= 1.0 - uAoK * texture2D(tAo, w / (2.0 * uAoHalf) + 0.5).r;
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        // bright grains and trodden soil are a little smoother than the shade between them
        roughnessFactor = clamp(roughnessFactor + 0.03 - gGrain * 0.42 - gDirtW * (1.0 - gRockW) * 0.07, 0.68, 1.0);
        ${court ? COURT_ROUGH : ''}` +
          '\nroughnessFactor = mix(roughnessFactor, 0.52, gWetW * (1.0 - gRockW));\nroughnessFactor = mix(roughnessFactor, roughnessFactor * 0.62, uWet);\nroughnessFactor = mix(roughnessFactor, 0.12, gPuddle);',
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          // Bump from the photo normal maps, laid flat on the ground (x -> u, z -> v), then tilted
          // onto the terrain's own surface.
          vec2 w = vWorldPos.xz;
          vec3 ng = texture2D(nGrass, w * 0.31).xyz * 2.0 - 1.0;
          vec3 nd = texture2D(nDirt, w * 0.27).xyz * 2.0 - 1.0;
          vec3 nr = texture2D(nRock, w * 0.17).xyz * 2.0 - 1.0;
          if (gNear > 0.0) {
            vec3 nf = mix(texture2D(nGrass, w * 0.93 + 0.37).xyz, texture2D(nDirt, w * 0.87 + 0.21).xyz, gDirtW) * 2.0 - 1.0;
            ng = normalize(ng + vec3(nf.xy * 0.6 * gNear, 0.0));
            nd = normalize(nd + vec3(nf.xy * 0.6 * gNear, 0.0));
          }
          vec3 tn = mix(mix(mix(mix(ng, nd, gDirtW), vec3(0.0, 0.0, 1.0), gWetW * 0.7), nr, gRockW), vec3(0.0, 0.0, 1.0), gPuddle);
          ${court ? 'tn = mix(tn, gCourtN * vec3(1.25 - 0.8 * gFill, 1.25 - 0.8 * gFill, 1.0), gCourt);\n          tn = mix(tn, vec3(0.0, 0.0, 1.0), gDamp * 0.55);' : ''}
          tn.xy *= uBump;
          vec3 N = normalize(vWorldNormal);
          vec3 T = normalize(vec3(1.0, 0.0, 0.0) - N * N.x);
          vec3 B = normalize(cross(N, T));
          vec3 nw = normalize(T * tn.x - B * tn.y + N * tn.z);
          normal = normalize((viewMatrix * vec4(nw, 0.0)).xyz);
        }`,
      )
  }
  mat.customProgramCacheKey = () => (court ? 'eb-ground-court' : 'eb-ground')
  mat.needsUpdate = true
  return { dispose: () => court?.dispose() }
}

/** The scanned rock and the soft noise, for other weathered stone (arena-set-visuals.ts, skyline.ts); shared, never freed. */
export function rockDetail(): { tRock: { value: THREE.Texture }; tPatch: { value: THREE.Texture } } {
  const t = groundDetailTextures()
  return { tRock: t.tRock, tPatch: t.tPatch }
}

// ---------------- scanned rocks ----------------

// Photo-scanned rocks (Poly Haven, CC0), simplified to ~1,000 triangles by tools/rigging/rock_lod.py.
// Each file is 1 m across, resting on y = 0. The faceted stand-in shows until the file loads.
const rockCache = new Map<string, Promise<{ geo: THREE.BufferGeometry; mat: THREE.MeshStandardMaterial } | null>>()
function loadRock(file: string): Promise<{ geo: THREE.BufferGeometry; mat: THREE.MeshStandardMaterial } | null> {
  let p = rockCache.get(file)
  if (!p) {
    p = new GLTFLoader()
      .loadAsync(`./models/nature/${file}.glb`)
      .then((g) => {
        let mesh: THREE.Mesh | null = null
        g.scene.traverse((o) => {
          if ((o as THREE.Mesh).isMesh && !mesh) mesh = o as THREE.Mesh
        })
        if (!mesh) return null
        const m = mesh as THREE.Mesh
        return { geo: m.geometry, mat: m.material as THREE.MeshStandardMaterial }
      })
      .catch(() => null)
    rockCache.set(file, p)
  }
  return p
}

/**
 * Swap an instanced stand-in rock (a radius-1 dodecahedron) for a scanned one once it loads, sized to
 * cover the same space: 2 m across, sunk a little into the ground. `tall` stretches it upward.
 */
/** Scanned rock swaps asked for, done and failed (test hook `lookInfo().rocks`). */
export const ROCK_SWAPS = { asked: 0, done: 0, failed: 0 }

export function useScannedRock(target: THREE.InstancedMesh | THREE.InstancedMesh[], file: string, tall = 1, tint = 0xffffff, weather = false, maxTris = 0): void {
  const meshes = Array.isArray(target) ? target : [target]
  if (meshes.length === 0) return
  ROCK_SWAPS.asked++
  void loadRock(file).then((r) => {
    if (!r) {
      ROCK_SWAPS.failed++
      return
    }
    ROCK_SWAPS.done++
    const geo = r.geo.clone()
    // smoothness pass (Tim, 12 Dec, Duel "laggy"): small rocks drawn hundreds of times (the ruins' rubble) take a
    // simplified copy: the full scan is ~700 triangles a rock, drawn again for the shadow
    if (maxTris > 0 && geo.index && geo.index.count / 3 > maxTris) {
      const pos = geo.attributes.position
      const nor = geo.attributes.normal
      const uv = geo.attributes.uv
      const s = simplifyTo({ positions: pos.array, index: geo.index.array, normals: nor?.array, uvs: uv?.array }, maxTris, 0.6)
      geo.setIndex(new THREE.BufferAttribute(s.index, 1))
    }
    geo.scale(2, 2 * tall, 2)
    geo.computeBoundingBox()
    const h = geo.boundingBox ? geo.boundingBox.max.y : 1
    geo.translate(0, -h * 0.42, 0)
    geo.computeBoundingSphere()
    const mat = r.mat.clone()
    mat.color.setHex(tint)
    // Stone, not metal; keep the scanned crevice shading but softer.
    mat.metalnessMap = null
    mat.metalness = 0
    mat.aoMapIntensity = 0.6
    if (weather) weatherRock(mat)
    // one geometry and material for every mesh (a big map's rock cells share them, 10.13)
    const oldGeo = new Set(meshes.map((m) => m.geometry))
    const oldMat = new Set(meshes.map((m) => m.material as THREE.Material))
    for (const mesh of meshes) {
      mesh.geometry = geo
      mesh.material = mat
      // Instanced meshes need a fresh bound after the geometry changes, or they cull wrongly.
      mesh.computeBoundingSphere()
    }
    for (const g of oldGeo) g.dispose()
    for (const m of oldMat) m.dispose()
  })
}

/** Look plan Step 69.2: moss on the tops of rocks in Earth's land and soot in Fire's. Each rock's amount rides on
 *  its instance colour above 1 (green: moss, red: soot), which is then dropped so the rock keeps its own colour. */
export const ROCK_WEATHER = { moss: 0x4f6a2c, mossTop: [0.3, 0.8], soot: 0.55 }

function weatherRock(mat: THREE.MeshStandardMaterial): void {
  const moss = new THREE.Color(ROCK_WEATHER.moss)
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uMoss = { value: moss }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vEbRock;')
      .replace(
        '#include <color_vertex>',
        `#include <color_vertex>
        #ifdef USE_INSTANCING_COLOR
          vEbRock = vec2(max(0.0, instanceColor.g - 1.0), max(0.0, instanceColor.r - 1.0));
          vColor = vec3(1.0);
        #else
          vEbRock = vec2(0.0);
        #endif`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vEbRock;\nuniform vec3 uMoss;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          float ebTop = smoothstep(${ROCK_WEATHER.mossTop[0].toFixed(2)}, ${ROCK_WEATHER.mossTop[1].toFixed(2)}, dot(normalize(vNormal), normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)));
          diffuseColor.rgb = mix(diffuseColor.rgb, uMoss * (0.7 + 0.5 * diffuseColor.g), clamp(vEbRock.x * ebTop, 0.0, 1.0));
          diffuseColor.rgb *= 1.0 - vEbRock.y * ${ROCK_WEATHER.soot.toFixed(2)} * (0.5 + 0.5 * (1.0 - ebTop));
        }`,
      )
  }
  mat.customProgramCacheKey = () => 'eb-rock-weather'
}

// ---------------- placement ----------------

// a fortress map (10.4): no plants in the castle, on its works or in the trenches; made once per map
let fortBlock: { id: string; at: (x: number, z: number, pad: number) => boolean } | null = null
function fortBlocked(x: number, z: number, pad: number): boolean {
  const map = currentMap()
  if (!map.fortress) return false
  if (fortBlock?.id !== map.id) fortBlock = { id: map.id, at: plantBlocker(fortressFeatures(map.fortress)) }
  return fortBlock.at(x, z, pad)
}

function blocked(x: number, z: number, pad: number): boolean {
  if (ruinAt(x, z, pad * 0.5 + 1)) return true
  if (fortBlocked(x, z, pad)) return true
  // no meadow on a court: grass comes back where the paving is gone (arena-set.ts)
  const court = currentMap().court
  if (court && !court.cities && courtAt(court, courtDiscs(currentMap()), x, z) > 0.3) return true
  for (const id of ORDER) {
    const p = BASE_POS[id]
    if (Math.hypot(x - p.x, z - p.z) < TERRAIN.plateauRadius + pad) return true
  }
  if (Math.hypot(x - LAGOON.x, z - LAGOON.z) < LAGOON.r + 2) return true
  for (const h of HAZARDS) if (Math.hypot(x - h.x, z - h.z) < h.r + 3) return true
  // look plan Step 88 / 91: nothing grows in a lake (or on its island: the shrine's cedar stands alone) or the paddies
  if (BOWL.lake && Math.hypot(x, z) < BOWL.lake.r + 2 + pad * 0.5) return true
  for (const t of BOWL.steps) if (stepAt(t, x, z)) return true
  return false
}

// The Long Road (Fortress Siege 10.16): a 1.6 km map whose playable ground is a winding valley. Plants are put in
// the valley and along its rims, not over the whole square, so they are as thick there as on today's maps.
// Two rand() calls a spot, x then z, as before, so other maps keep every plant where it was.
function plantSpot(rand: () => number, pad: number): [number, number] {
  if (!currentMap().fortress?.road) return [(rand() * 2 - 1) * (FIELD_LIMIT + pad), (rand() * 2 - 1) * (FIELD_LIMIT + pad)]
  const u = rand()
  const z = ROAD.path[0].z + rand() * (ROAD.path[ROAD.path.length - 1].z - ROAD.path[0].z)
  return [roadX(z) + (u * 2 - 1) * (roadHalf(z) + pad), z]
}

/** On the road map: the packed road bed and the ford's stream have no plants. */
function onRoadBed(x: number, z: number): boolean {
  if (!currentMap().fortress?.road) return false
  if (Math.abs(z - ROAD.ford.streamZ) < ROAD.ford.streamW / 2 + ROAD.ford.wobble + 1) return true
  return z < ROAD.road.end && Math.abs(x - roadX(z)) < ROAD.road.w / 2 + 1.5
}

function onRidge(x: number, z: number): boolean {
  for (const r of RIDGES) {
    const abx = r.bx - r.ax
    const abz = r.bz - r.az
    const t = Math.max(0, Math.min(1, ((x - r.ax) * abx + (z - r.az) * abz) / (abx * abx + abz * abz)))
    if (Math.hypot(x - (r.ax + abx * t), z - (r.az + abz * t)) < r.width * 0.8) return true
  }
  return false
}

/**
 * Leaf look for crowns and bushes (fragment only): clusters of leaves lighter and darker in a noise
 * fixed in the world, and shade inside and under the crown (each clump's own space: low = darker).
 */
function leafLook(shader: { vertexShader: string; fragmentShader: string }): void {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vLeafL;\nvarying vec3 vLeafW;')
    .replace(
      '#include <worldpos_vertex>',
      `#include <worldpos_vertex>
      vLeafL = position;
      vec4 lw = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        lw = instanceMatrix * lw;
      #endif
      vLeafW = (modelMatrix * lw).xyz;`,
    )
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
      varying vec3 vLeafL;
      varying vec3 vLeafW;
      float ebLeafHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      float ebLeafNoise(vec3 p) {
        vec3 i = floor(p);
        vec3 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(ebLeafHash(i), ebLeafHash(i + vec3(1, 0, 0)), f.x), mix(ebLeafHash(i + vec3(0, 1, 0)), ebLeafHash(i + vec3(1, 1, 0)), f.x), f.y),
          mix(mix(ebLeafHash(i + vec3(0, 0, 1)), ebLeafHash(i + vec3(1, 0, 1)), f.x), mix(ebLeafHash(i + vec3(0, 1, 1)), ebLeafHash(i + vec3(1, 1, 1)), f.x), f.y),
          f.z);
      }`,
    )
    .replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      {
        // leaf clusters (about 30 cm) on top of bigger light / shade patches
        float big = ebLeafNoise(vLeafW * 0.9);
        float fine = ebLeafNoise(vLeafW * 3.3);
        float leaf = big * 0.45 + fine * 0.55;
        // inside and under the crown is in its own shade
        float ao = mix(0.5, 1.0, smoothstep(-0.95, 0.55, vLeafL.y));
        diffuseColor.rgb *= ao * (0.72 + 0.5 * leaf);
        // the sunlit top clusters a touch yellower
        diffuseColor.rgb *= mix(vec3(1.0), vec3(1.08, 1.06, 0.9), smoothstep(0.6, 0.95, fine) * smoothstep(0.0, 0.8, vLeafL.y));
      }`,
    )
}

/** Look plan Step 67: trees made of a branching trunk and crowns of alpha-cut leaf cards. Numbers here. */
/** Step 69.1: ferns in the shade of trees: how many (computer / touch phone), how far from a trunk (m), size, colours */
export const FERNS = { count: 160, phone: 90, near: [1.4, 4.5], size: [0.5, 0.95], colors: [0x5d8a3a, 0x4f7a32, 0x6a9640] }

export const TREE_LOOK = {
  /** leaf cards in one crown piece, and their size (a crown piece is about 2 m across before its scale) */
  cards: coarse ? 14 : 20,
  card: 1.05,
  /** branches off the trunk (in the trunk's unit space: the trunk is scaled by the tree's height) */
  branches: 4,
  /** light through the leaves when the sun is behind them */
  backLight: 0.32,
  /** a little light of their own, so the shade side is not black */
  fill: 0.1,
  /** Step 67.1 (maps with their own look, not the old meadows): the share of maples that are gold ginkgos and of
   *  pines that are tall cedars (picked by the tree's spot, so no plant moves); the cedar's height over a pine's,
   *  its crown layers and their widest */
  ginkgo: 0.22,
  ginkgoColors: [0xe8b830, 0xf0c845, 0xd9a520, 0xc8961e],
  cedar: 0.25,
  cedarTall: 1.4,
  cedarLayers: 6,
  cedarWide: 2.6,
  cedarColors: [0x24391f, 0x2b4223, 0x30482a],
  /** bamboo clumps round the field: how many, stalks a clump, its spread (m), stalk height / thickness (in the
   *  trunk's unit space), the leaf crown size, colours */
  bamboo: { clumps: 26, stalks: 9, spread: 1.3, tall: 7.5, thin: 0.14, leaf: 0.9, stalk: 0x7d9446, leaves: [0x5f8a34, 0x6e9a3c, 0x557d30] },
}

/** A trunk 1 m tall (scaled per tree) with branches reaching out into the crown. */
function branchTrunk(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const main = new THREE.CylinderGeometry(0.16, 0.32, 1, 7, 3)
  main.translate(0, 0.5, 0)
  // a gentle bend up the trunk
  const mp = main.getAttribute('position') as THREE.BufferAttribute
  for (let i = 0; i < mp.count; i++) mp.setX(i, mp.getX(i) + Math.sin(mp.getY(i) * 2.2) * 0.12)
  main.computeVertexNormals()
  parts.push(main)
  for (let k = 0; k < TREE_LOOK.branches; k++) {
    const a = k * 2.4 + 0.6
    const y0 = 0.5 + k * 0.1
    const len = 1.15 - k * 0.12
    const b = new THREE.CylinderGeometry(0.05, 0.11, 1, 5, 1, true)
    b.translate(0, 0.5, 0)
    // lay it out along (cos a, rise, sin a): mostly sideways in unit space (the trunk's scale stretches up)
    const dir = new THREE.Vector3(Math.cos(a), 0.09, Math.sin(a)).normalize()
    b.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir))
    b.scale(len, len, len)
    b.translate(Math.sin(y0 * 2.2) * 0.12, y0, 0)
    parts.push(b)
  }
  const g = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)))
  return g as THREE.BufferGeometry
}

/** One crown piece: `n` leaf cards round a unit ball, each facing out a little, normals pointing out from the
 *  middle (so the piece lights like a soft ball, not like flat cards). */
function leafCards(n: number, seed: number): THREE.BufferGeometry {
  const r = mulberry32(seed)
  const pos: number[] = []
  const nrm: number[] = []
  const uv: number[] = []
  const v = new THREE.Vector3()
  const t1 = new THREE.Vector3()
  const t2 = new THREE.Vector3()
  const c = new THREE.Vector3()
  const up = new THREE.Vector3(0, 1, 0)
  for (let i = 0; i < n; i++) {
    // spread over the ball (fibonacci), pushed in a little at random
    const y = 1 - ((i + 0.5) / n) * 2
    const rr = Math.sqrt(1 - y * y)
    const a = i * 2.39996 + r() * 0.5
    v.set(Math.cos(a) * rr, y * 0.85, Math.sin(a) * rr)
    c.copy(v).multiplyScalar(0.45 + r() * 0.3)
    // the card faces out, turned at random about its facing
    t1.crossVectors(v, Math.abs(v.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : up).normalize()
    t2.crossVectors(v, t1).normalize()
    const turn = r() * Math.PI * 2
    const ex = t1.clone().multiplyScalar(Math.cos(turn)).addScaledVector(t2, Math.sin(turn))
    const ey = t1.clone().multiplyScalar(-Math.sin(turn)).addScaledVector(t2, Math.cos(turn))
    const h = (TREE_LOOK.card * (0.8 + r() * 0.4)) / 2
    const corners = [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, -1, 0, 0], [1, 1, 1, 1], [-1, 1, 0, 1]]
    for (const [sx, sy, u, w] of corners) {
      const px = c.x + ex.x * sx * h + ey.x * sy * h
      const py = c.y + ex.y * sx * h + ey.y * sy * h
      const pz = c.z + ex.z * sx * h + ey.z * sy * h
      pos.push(px, py, pz)
      // the normal points out from the crown's middle through this corner
      const len = Math.hypot(px, py, pz) || 1
      nrm.push(px / len, py / len, pz / len)
      uv.push(u, w)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  return g
}

/** The leaf texture: left half pine needle tufts, right half broad leaves (maple, cherry); white, tinted per tree. */
/**
 * Step 67 fix: alpha-tested leaf cards lose their leaves in the small mipmaps (the alpha averages below the cut),
 * so far trees read as bare sticks. Raise the alpha with the mip level being sampled so far crowns stay full.
 */
export const CARD_KEEP = { perMip: 0.3 }
/** Look plan Step 79.1: share of trees left as dead snags on a fully dry map (times `MapDef.ground.dry`). */
export const DRY_SNAGS = 0.4
/** Look plan Step 68.2: extra trees on the hills round the field, drawn on High only. */
export const TREE_TIERS = { highExtra: 70 }

/** Look plan Step 76.2: grass round an ice pool is frosted at its tips (from the edge out to `reach` m). */
export const ICE_FROST = { reach: 7, color: 0xdcebf2, most: 0.75 }
function frostAt(x: number, z: number): number {
  let f = 0
  for (const h of HAZARDS) {
    if (h.kind !== 'ice') continue
    const e = Math.hypot(x - h.x, z - h.z) - h.r
    if (e < ICE_FROST.reach) f = Math.max(f, 1 - Math.max(0, e) / ICE_FROST.reach)
  }
  return f * f * ICE_FROST.most
}
const frostCol = new THREE.Color(ICE_FROST.color)

/** Look plan Step 75.2: the shrine's giant cedar (m): spot (beside the centre post, between the roads), trunk, crown. */
export const SHRINE_TREE = { x: 0, z: 8.5, rot: 0.7, girth: 4.2, height: 24, crownFrom: 9, wide: 9, layers: 8, collider: 1.5, ropeAt: 3.2 }
function keepCardAlpha(shader: { fragmentShader: string }): void {
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <map_fragment>',
    `#include <map_fragment>
    #ifdef USE_MAP
    {
      vec2 ebTs = vec2(textureSize(map, 0));
      vec2 ebDx = dFdx(vMapUv * ebTs);
      vec2 ebDy = dFdy(vMapUv * ebTs);
      float ebMip = max(0.0, 0.5 * log2(max(dot(ebDx, ebDx), dot(ebDy, ebDy))));
      diffuseColor.a *= 1.0 + ebMip * ${CARD_KEEP.perMip.toFixed(2)};
    }
    #endif`,
  )
}

function leafAtlas(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 128
  const g = c.getContext('2d') as CanvasRenderingContext2D
  const r = mulberry32(4242)
  // needles: fans of thin strokes
  for (let i = 0; i < 26; i++) {
    const x = 10 + r() * 108
    const y = 10 + r() * 108
    const base = r() * Math.PI * 2
    const sh = 150 + r() * 105
    g.strokeStyle = `rgb(${sh},${sh},${sh})`
    g.lineWidth = 1.4
    for (let k = 0; k < 9; k++) {
      const a = base + (k - 4) * 0.16
      const l = 10 + r() * 9
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l)
      g.stroke()
    }
  }
  // broad leaves: pointed ovals in clusters
  for (let i = 0; i < 70; i++) {
    const x = 128 + 10 + r() * 108
    const y = 10 + r() * 108
    const sh = 150 + r() * 105
    g.fillStyle = `rgb(${sh},${sh},${sh})`
    g.save()
    g.translate(x, y)
    g.rotate(r() * Math.PI * 2)
    g.beginPath()
    g.moveTo(-8, 0)
    g.quadraticCurveTo(0, -5, 9, 0)
    g.quadraticCurveTo(0, 5, -8, 0)
    g.fill()
    g.restore()
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

// Groves: trees gather where this low-frequency noise is high.
function grove(x: number, z: number): number {
  return valueNoise(x / 38 + 3.7, z / 38 - 8.1) * 0.7 + valueNoise(x / 13, z / 13) * 0.3
}

/**
 * Big maps (10.13): an instanced kind split into square cells, each its own `InstancedMesh` with its own bound, so
 * three.js leaves out the cells off screen (and outside the sun's shadow box), and cells past `far` from the camera
 * are hidden. A map that does not use ground levels (`usesLevels`: every map up to 300 m half) keeps one cell with
 * every instance in its old order, so nothing changes there. `setShare` shows the first share of each cell (the
 * quality tier, as the one mesh did).
 */
const NATURE_CELL = 128
class Cells {
  readonly meshes: THREE.InstancedMesh[] = []
  private readonly full: number[] = []
  private readonly cx: number[] = []
  private readonly cz: number[] = []
  private share = 1
  // `b` (optional, per item): Step 67 leaf kind for the crown shader, 1 broad leaves / 0 needles (an instanced
  // attribute `aBroad`, so each cell's mesh gets its own copy of the small geometry)
  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, items: readonly { m: THREE.Matrix4; c?: THREE.Color; b?: number }[], private readonly far: number, big: boolean) {
    const groups = new Map<string, { m: THREE.Matrix4; c?: THREE.Color; b?: number }[]>()
    const at = new THREE.Vector3()
    for (const it of items) {
      at.setFromMatrixPosition(it.m)
      const key = big ? `${Math.floor(at.x / NATURE_CELL)},${Math.floor(at.z / NATURE_CELL)}` : 'all'
      let g = groups.get(key)
      if (!g) groups.set(key, (g = []))
      g.push(it)
    }
    for (const [key, g] of groups) {
      const broad = items.length > 0 && items[0].b !== undefined
      const mg = broad ? geo.clone() : geo
      if (broad) mg.setAttribute('aBroad', new THREE.InstancedBufferAttribute(new Float32Array(g.map((it) => it.b ?? 1)), 1))
      const mesh = new THREE.InstancedMesh(mg, mat, g.length)
      g.forEach((it, i) => {
        mesh.setMatrixAt(i, it.m)
        if (it.c) mesh.setColorAt(i, it.c)
      })
      mesh.computeBoundingSphere()
      this.meshes.push(mesh)
      this.full.push(g.length)
      const [kx, kz] = key === 'all' ? [Number.NaN, Number.NaN] : key.split(',').map(Number)
      this.cx.push((kx + 0.5) * NATURE_CELL)
      this.cz.push((kz + 0.5) * NATURE_CELL)
    }
  }
  /** every cell's mesh (castShadow, onTerrain, add to the scene, ...) */
  each(fn: (m: THREE.InstancedMesh) => void): void {
    for (const m of this.meshes) fn(m)
  }
  get count(): number {
    return this.full.reduce((a, b) => a + b, 0)
  }
  setShare(k: number): void {
    this.share = k
    this.meshes.forEach((m, i) => (m.count = Math.round(this.full[i] * k)))
  }
  /** hide the cells past `far` (plus half a cell's diagonal) from the camera; one cell (a small map) always shows */
  update(x: number, z: number): void {
    if (this.meshes.length === 1 && Number.isNaN(this.cx[0])) return
    const r = this.far + NATURE_CELL * 0.71
    this.meshes.forEach((m, i) => {
      const dx = this.cx[i] - x, dz = this.cz[i] - z
      m.visible = this.share > 0 && dx * dx + dz * dz < r * r
    })
  }
}

/** Look plan Step 66: the grass field. Scattered tufts shrink away between `farFrom` and `farTo` m from the camera
 *  (the painted ground shows the field's colour past them); round the camera 2 m cells within `near.r` cells (per
 *  tier) are filled with up to `near.perCell` taller tufts each, refilled when the camera moves `near.step` m. */
export const GRASS_FIELD = {
  farFrom: 70,
  farTo: 115,
  near: { cell: 2, step: 4, r: { low: 3, medium: 5, high: 7 }, perCell: 3, max: 15 * 15 * 3, size: [0.5, 0.95], tall: [0.7, 1.2] },
}

/** How far each kind is drawn on a big map (m): grass only round you, trees to the haze (rocks and bushes nearer on a phone). */
const NATURE_FAR = { grass: 150, small: coarse ? 200 : 320, trees: 650 }

export interface Nature {
  colliders: { x: number; z: number; r: number }[]
  /** time in seconds; cam = camera position (falling leaves gather around it). */
  update(time: number, cam: { x: number; y: number; z: number }): void
  /** Where the player stands in the grass: blades part around them (strength 0..1, 0 = off). */
  tread(x: number, z: number, strength: number): void
  /** Plant and leaf counts for the quality tier. */
  setDetail(tier: ConcreteTier): void
  /** Flatten the grass around a point (a landing): blades lean away from it and spring back. */
  press(x: number, z: number, strength: number): void
  /** Flatten the grass in a ring rolling outward from a point (an air slam or gust, MASTER_PLAN 6.4). */
  wave(x: number, z: number, strength: number): void
}

// Grass pushes (MASTER_PLAN 2.4, 2.7): the last few landings and the glider wake, each x, z, start time, strength.
const PUSHES = 8
// Rolling grass waves (MASTER_PLAN 6.4, AIR.wave in air-fx.ts): x, z, start time, strength.
const WAVES = 2

export function buildNature(scene: THREE.Scene): Nature {
  const rand = mulberry32(90210)
  const colliders: { x: number; z: number; r: number }[] = []
  const wind = { value: 0 }
  const treadU = { value: new THREE.Vector4(0, 0, 1.3, 0) }
  const pushes = { value: Array.from({ length: PUSHES }, () => new THREE.Vector4(0, 0, -100, 0)) }
  let pushNext = 0
  const waves = { value: Array.from({ length: WAVES }, () => new THREE.Vector4(0, 0, -100, 0)) }
  let waveNext = 0
  const reach = FIELD_LIMIT + 22
  const road = !!currentMap().fortress?.road

  // ---- trees: one instanced trunk mesh and one instanced canopy mesh for every tree ----
  type Tree = { x: number; z: number; s: number; kind: 'pine' | 'maple' | 'sakura'; rot: number }
  const trees: Tree[] = []
  const tryTree = (kind: 'pine' | 'maple', n: number) => {
    let placed = 0
    for (let tries = 0; tries < n * 30 && placed < n; tries++) {
      const [x, z] = plantSpot(rand, reach - FIELD_LIMIT + (road ? 40 : 0))
      if (blocked(x, z, 14) || onRidge(x, z) || onRoadBed(x, z)) continue
      const inField = road ? outsideValley(x, z) < -4 : Math.max(Math.abs(x), Math.abs(z)) < FIELD_LIMIT - 4
      // Dense on the rim hills, in groves inside the field.
      if (inField && grove(x, z) < 0.42 + rand() * 0.2) continue
      if (slopeAt(x, z) > 0.55) continue
      if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 4.5)) continue
      trees.push({ x, z, s: 0.8 + rand() * 0.6, kind, rot: rand() * Math.PI * 2 })
      if (inField) colliders.push({ x, z, r: 0.55 })
      placed++
    }
  }
  // a map can have fewer trees (an open plain, MASTER_PLAN 8.8)
  const treeK = currentMap().plants?.trees ?? 1
  tryTree('pine', Math.round(COUNT.pines * treeK))
  tryTree('maple', Math.round(COUNT.maples * treeK))
  // Flowering cherries just outside each base (MASTER_PLAN 3.3): behind and to the sides, away from
  // the field so they never stand in the way of a gate. Petals blow from them (see `petals` below).
  // (own random stream, so adding them leaves every other plant where it was)
  const bloomRand = mulberry32(31337)
  const blooms: Tree[] = []
  for (const id of ORDER) {
    const b = BASE_POS[id]
    const face = Math.atan2(-b.z, -b.x)
    for (const da of [Math.PI, Math.PI - 1.25, Math.PI + 1.25]) {
      for (const r of [58, 62, 66]) {
        const x = b.x + Math.cos(face + da) * r
        const z = b.z + Math.sin(face + da) * r
        if (Math.hypot(x - LAGOON.x, z - LAGOON.z) < LAGOON.r + 4) continue
        if (BOWL.lake && blocked(x, z, 0)) continue
        if (HAZARDS.some((h) => Math.hypot(x - h.x, z - h.z) < h.r + 5) || onRidge(x, z) || slopeAt(x, z) > 0.6) continue
        if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 3.5)) continue
        const t: Tree = { x, z, s: 1.05 + bloomRand() * 0.25, kind: 'sakura', rot: bloomRand() * Math.PI * 2 }
        trees.push(t)
        blooms.push(t)
        colliders.push({ x, z, r: 0.55 })
        break
      }
    }
  }

  // Step 67: a branching trunk and crowns of leaf cards (two instanced meshes, as before)
  const trunkGeo = branchTrunk()
  // white, each trunk carries its colour (bark brown; Step 67.1 green bamboo stalks)
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 })
  const bark = new THREE.Color(0x4a3626)
  const canopyGeo = leafCards(TREE_LOOK.cards, 7)
  const canopyMat = new THREE.MeshStandardMaterial({ roughness: 0.82, map: leafAtlas(), alphaTest: 0.4, side: THREE.DoubleSide })
  const trunkMs: { m: THREE.Matrix4; c: THREE.Color }[] = []
  const canopy: { m: THREE.Matrix4; c: THREE.Color; b: number }[] = []
  const q = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  const pineGreens = [0x2f4a2a, 0x36522d, 0x2a4227]
  const mapleColors = [0xb8321f, 0xc94a1e, 0xd9822b, 0xe0a83a, 0xa82a1c]
  const sakuraColors = [0xe89ab4, 0xf0b0c4, 0xdc88a6]
  // Look plan Step 79.1: on a dry map some trees are dead snags (bare trunk and branches); the crown is still
  // worked out so the random stream (and every plant after it) stays the same
  const snagK = currentMap().fortress ? 0 : (currentMap().ground?.dry ?? 0) * DRY_SNAGS
  // Steps 90 / 94: trees per side of the map (Kagami Caldera); picked by spot hashes after the random draws, so
  // every tree and plant stays where it was
  const treeLook = lookFor(currentMap().id)
  const plantTree = (t: Tree, tr: () => number) => {
    const canopyBefore = canopy.length
    const side = t.kind === 'sakura' ? null : sideTrees(treeLook, t.x, t.z)
    // Step 67.1: some pines are cedars, some maples ginkgos (not on the old meadows; a side's own trees win)
    const variety = !treeLook.oldMeadow && !side
    const cedar = variety && t.kind === 'pine' && spotHash(t.x, t.z, 21) < TREE_LOOK.cedar
    const ginkgo = variety && t.kind === 'maple' && spotHash(t.x, t.z, 22) < TREE_LOOK.ginkgo
    const y = heightAt(t.x, t.z) - 0.15
    const h = (t.kind === 'pine' ? 6.5 : t.kind === 'sakura' ? 4.2 : 4.6) * t.s * (cedar ? TREE_LOOK.cedarTall : 1)
    q.setFromAxisAngle(up, t.rot)
    trunkMs.push({ m: new THREE.Matrix4().compose(new THREE.Vector3(t.x, y, t.z), q, new THREE.Vector3(t.s, h, t.s)), c: bark })
    if (t.kind === 'pine') {
      // Japanese black pine: flat, layered clouds of needles, offset like a bonsai.
      for (let k = 0; k < 4; k++) {
        const ly = y + h * (0.55 + k * 0.15)
        const ox = (tr() - 0.5) * 2.2 * t.s
        const oz = (tr() - 0.5) * 2.2 * t.s
        const w = (2.4 - k * 0.42) * t.s
        const c = new THREE.Color(pineGreens[Math.floor(tr() * pineGreens.length)]).offsetHSL(0, 0, (tr() - 0.5) * 0.05)
        if (side?.pine) c.setHex(side.pine[Math.floor(spotHash(t.x, t.z, 1 + k) * side.pine.length)]).offsetHSL(0, 0, (spotHash(t.x, t.z, 5 + k) - 0.5) * 0.05)
        if (!cedar) canopy.push({ m: new THREE.Matrix4().compose(new THREE.Vector3(t.x + ox, ly, t.z + oz), q, new THREE.Vector3(w, w * 0.42, w * 0.9)), c, b: 0 })
      }
      // a cedar: a tall narrow cone of stacked needle layers round the trunk
      if (cedar) {
        const n = TREE_LOOK.cedarLayers
        for (let k = 0; k < n; k++) {
          const f = k / (n - 1)
          const w = TREE_LOOK.cedarWide * (1 - f * 0.75) * t.s
          const c = new THREE.Color(TREE_LOOK.cedarColors[k % TREE_LOOK.cedarColors.length]).offsetHSL(0, 0, (spotHash(t.x, t.z, 30 + k) - 0.5) * 0.04)
          const a = k * 2.4 + t.rot
          canopy.push({ m: new THREE.Matrix4().compose(new THREE.Vector3(t.x + Math.cos(a) * 0.25 * t.s, y + h * (0.32 + f * 0.72), t.z + Math.sin(a) * 0.25 * t.s), q, new THREE.Vector3(w, w * 0.55, w)), c, b: 0 })
        }
      }
    } else {
      // Autumn maple: a round crown of red, orange and gold. Cherry: a wide pale-pink crown.
      const cols = t.kind === 'sakura' ? sakuraColors : mapleColors
      let base = cols[Math.floor(tr() * cols.length)]
      if (side?.maple) base = side.maple[Math.floor(spotHash(t.x, t.z, 1) * side.maple.length)]
      else if (ginkgo) base = TREE_LOOK.ginkgoColors[Math.floor(spotHash(t.x, t.z, 1) * TREE_LOOK.ginkgoColors.length)]
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 + tr()
        const rr = k === 0 ? 0 : 1.2 * t.s
        const w = (k === 0 ? 2.3 : 1.7) * t.s
        const c = new THREE.Color(base).offsetHSL((tr() - 0.5) * 0.03, 0, (tr() - 0.5) * 0.08)
        // a scorched crown keeps only some of its outer pieces
        if (k > 0 && side?.keep !== undefined && spotHash(t.x, t.z, 10 + k) > side.keep) continue
        canopy.push({
          m: new THREE.Matrix4().compose(
            new THREE.Vector3(t.x + Math.cos(a) * rr, y + h * (k === 0 ? 0.95 : 0.78), t.z + Math.sin(a) * rr),
            q,
            new THREE.Vector3(w, w * 0.8, w),
          ),
          c,
          b: 1,
        })
      }
    }
    const sn = Math.sin(t.x * 12.9898 + t.z * 78.233) * 43758.5453
    if (t.kind !== 'sakura' && sn - Math.floor(sn) < snagK) canopy.length = canopyBefore
    // some of a side's maples stand bare (Ashmark's burnt slopes)
    if (t.kind === 'maple' && side?.bare && spotHash(t.x, t.z, 9) < side.bare) canopy.length = canopyBefore
  }
  for (const t of trees) plantTree(t, t.kind === 'sakura' ? bloomRand : rand)

  // Look plan Step 75.2: the shrine's giant old cedar beside the centre post, seen from every city (no random
  // numbers used, so every other plant stays where it was; its trunk blocks like any tree's)
  const mapNow = currentMap()
  if (!mapNow.arena && !mapNow.fortress && !lookFor(mapNow.id).oldMeadow) {
    // Step 88: a map may move it and make it bigger (Kagami Caldera's giant on the Mirror Shrine's island)
    const at = lookFor(mapNow.id).shrineTree
    const k = at?.scale ?? 1
    const T = SHRINE_TREE
    const S = { ...T, x: at?.x ?? T.x, z: at?.z ?? T.z, girth: T.girth * k, height: T.height * k, crownFrom: T.crownFrom * k, wide: T.wide * k, collider: T.collider * k, ropeAt: T.ropeAt * k }
    const y = heightAt(S.x, S.z) - 0.3
    q.setFromAxisAngle(up, S.rot)
    trunkMs.push({ m: new THREE.Matrix4().compose(new THREE.Vector3(S.x, y, S.z), q, new THREE.Vector3(S.girth, S.height, S.girth)), c: bark })
    for (let k = 0; k < S.layers; k++) {
      const f = k / (S.layers - 1)
      const ly = y + S.crownFrom + f * (S.height * 1.02 - S.crownFrom)
      const w = S.wide * (1 - f * 0.72)
      const a = k * 2.4
      const c = new THREE.Color(pineGreens[k % pineGreens.length]).offsetHSL(0, 0, -0.03 + (k % 2) * 0.03)
      canopy.push({ m: new THREE.Matrix4().compose(new THREE.Vector3(S.x + Math.cos(a) * 0.9, ly, S.z + Math.sin(a) * 0.9), q, new THREE.Vector3(w, w * 0.5, w)), c, b: 0 })
    }
    colliders.push({ x: S.x, z: S.z, r: S.collider })
    // the sacred rope (shimenawa) round the trunk, with paper streamers; sized to the trunk where it is tied
    // (branchTrunk: radius 0.32 at the foot to 0.16 at the top, bent sideways by sin(y * 2.2) * 0.12)
    const ropeU = S.ropeAt / S.height
    const ropeR = (0.32 - 0.16 * ropeU) * S.girth + 0.1
    const bend = Math.sin(ropeU * 2.2) * 0.12 * S.girth
    const rope = new THREE.Mesh(
      mergeGeometries([
        new THREE.TorusGeometry(ropeR, 0.16 * Math.sqrt(k), 6, 28).rotateX(Math.PI / 2),
        ...[0, 1, 2, 3, 4, 5].map((i) => new THREE.PlaneGeometry(0.22 * k, 0.6 * k).translate(0, -0.4 * k, ropeR + 0.03).rotateY((i / 6) * Math.PI * 2)),
      ]) as THREE.BufferGeometry,
      new THREE.MeshStandardMaterial({ color: 0xe6dcc2, roughness: 0.9, side: THREE.DoubleSide }),
    )
    rope.position.set(S.x + Math.cos(S.rot) * bend, y + S.ropeAt, S.z - Math.sin(S.rot) * bend)
    rope.castShadow = true
    rope.userData.onTerrain = true
    scene.add(rope)
  }
  const big = usesLevels(WORLD_HALF)
  // Step 67.1: bamboo clumps on the hills round the field (maps with their own look; own random stream; outside the
  // field, so no colliders): thin green stalks drawn with the trunks, small leaf crowns with the crowns, so the
  // trees stay two draw calls. Before the High-only extras, so every tier draws them.
  if (!big && !mapNow.fortress && !mapNow.arena && !treeLook.oldMeadow) {
    const B = TREE_LOOK.bamboo
    const bRand = mulberry32(4242)
    const stalk = new THREE.Color(B.stalk)
    let made = 0
    for (let tries = 0; tries < B.clumps * 40 && made < B.clumps; tries++) {
      const [x, z] = plantSpot(bRand, reach - FIELD_LIMIT)
      if (Math.max(Math.abs(x), Math.abs(z)) < FIELD_LIMIT + 3) continue
      if (blocked(x, z, 14) || onRidge(x, z) || onRoadBed(x, z) || slopeAt(x, z) > 0.5) continue
      if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 3.5)) continue
      made++
      for (let i = 0; i < B.stalks; i++) {
        const a = bRand() * Math.PI * 2
        const r = Math.sqrt(bRand()) * B.spread
        const sx = x + Math.cos(a) * r
        const sz = z + Math.sin(a) * r
        const tall = B.tall * (0.7 + bRand() * 0.45)
        const lean = new THREE.Quaternion().setFromEuler(new THREE.Euler((bRand() - 0.5) * 0.16, bRand() * Math.PI * 2, (bRand() - 0.5) * 0.16))
        const y = heightAt(sx, sz) - 0.1
        trunkMs.push({ m: new THREE.Matrix4().compose(new THREE.Vector3(sx, y, sz), lean, new THREE.Vector3(B.thin, tall, B.thin)), c: stalk })
        for (let k = 0; k < 2; k++) {
          const w = B.leaf * (0.8 + bRand() * 0.4)
          const c = new THREE.Color(B.leaves[Math.floor(bRand() * B.leaves.length)])
          canopy.push({ m: new THREE.Matrix4().compose(new THREE.Vector3(sx + (bRand() - 0.5) * 0.6, y + tall * (0.78 + k * 0.17), sz + (bRand() - 0.5) * 0.6), lean, new THREE.Vector3(w, w * 1.2, w)), c, b: 1 })
        }
      }
    }
  }
  // Look plan Step 68.2: on High, more trees on the hills round the field (own random stream; outside the field, so
  // no colliders; drawn last, so lower tiers just draw fewer instances)
  const baseTrunks = trunkMs.length
  const baseCrowns = canopy.length
  if (!big && !mapNow.fortress) {
    const extraRand = mulberry32(5150)
    const extra: Tree[] = []
    for (let tries = 0; tries < TREE_TIERS.highExtra * 25 && extra.length < TREE_TIERS.highExtra; tries++) {
      const [x, z] = plantSpot(extraRand, reach - FIELD_LIMIT)
      const kind = extraRand() < 0.6 ? 'pine' : 'maple'
      const s = 0.8 + extraRand() * 0.6
      const rot = extraRand() * Math.PI * 2
      if (Math.max(Math.abs(x), Math.abs(z)) < FIELD_LIMIT + 3) continue
      if (blocked(x, z, 14) || onRidge(x, z) || onRoadBed(x, z) || slopeAt(x, z) > 0.55) continue
      if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 4.5) || extra.some((t) => Math.hypot(t.x - x, t.z - z) < 4.5)) continue
      extra.push({ x, z, s, kind, rot })
    }
    for (const t of extra) plantTree(t, extraRand)
  }
  const trunks = new Cells(trunkGeo, trunkMat, trunkMs, NATURE_FAR.trees, big)
  const crowns = new Cells(canopyGeo, canopyMat, canopy, NATURE_FAR.trees, big)
  for (const set of [trunks, crowns])
    set.each((m) => {
      m.castShadow = true
      m.receiveShadow = true
      m.userData.onTerrain = true
      scene.add(m)
    })
  // Crowns lean with the world wind (more in a gust) and their leaves flutter: broad-leaf crowns (`aBroad` 1:
  // maple, cherry, ginkgo) flutter more than the stiff pine and cedar needles.
  canopyMat.onBeforeCompile = (shader) => {
    shader.uniforms.uWind = wind
    shader.uniforms.uStorm = STORM
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uWind;\nattribute float aBroad;\n${WIND_GLSL}`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 iw = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        vec3 wv = (instanceMatrix * vec4(transformed, 1.0)).xyz;
        float cg = ebGust(iw.xz, uWind);
        // Step 67: the crown's leaf kind (1 broad leaves, 0 needles), set per crown piece
        float leafy = aBroad;
        // sway: the crown top moves most; a slow rock plus the gust push
        float up = clamp(transformed.y * 0.5 + 0.5, 0.0, 1.0);
        float sway = (0.05 + cg * 0.22) * (0.6 + 0.4 * sin(uWind * 1.3 + iw.x * 0.11 + iw.z * 0.07));
        vec3 push = vec3(EB_WIND_DIR.x, 0.0, EB_WIND_DIR.y) * sway * up;
        // flutter: each little patch of leaves shivers, faster and stronger in a gust
        float fl = sin(uWind * (7.0 + cg * 5.0) + dot(wv, vec3(1.9, 2.7, 1.3))) * (0.025 + cg * 0.05) * (0.35 + 0.65 * leafy);
        vec3 wOff = push + vec3(0.0, fl, 0.0) + vec3(EB_WIND_DIR.x, 0.0, EB_WIND_DIR.y) * fl * 0.6;
        transformed += inverse(mat3(instanceMatrix)) * wOff;
        // Step 67: pines read the needle half of the leaf texture, maples and cherries the broad leaves
        vMapUv.x = vMapUv.x * 0.5 + step(0.5, leafy) * 0.5;`,
      )
    leafLook(shader)
    keepCardAlpha(shader)
    // light through the leaves: bright when the sun is behind them (back-lit), and a little fill in the shade
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      {
        vec3 ebV = normalize(vViewPosition);
        float ebBack = 0.0;
        #if NUM_DIR_LIGHTS > 0
          ebBack = pow(max(dot(ebV, -directionalLights[0].direction), 0.0), 3.0);
        #endif
        totalEmissiveRadiance += diffuseColor.rgb * (${TREE_LOOK.fill.toFixed(2)} + ${TREE_LOOK.backLight.toFixed(2)} * ebBack);
      }`,
    )
  }

  // ---- grass: crossed blade cards, wind-swept, gold and green (pampas meadows) ----
  // Step 66: the left half is grass blades, the right half flower stems with white heads (the flower fields; the
  // heads take the field's colour, the stems stay green: see the grass shader)
  const bladeCanvas = document.createElement('canvas')
  // Tim 13 Dec ("realistic down to the minor detail"): 512 px, not 128. A near tuft is a metre tall on screen, and the
  // old texture stretched each blade into a soft 8 px ribbon; now blades are thin, many, and each has a midrib.
  const BT = 512
  const BK = BT / 128
  bladeCanvas.width = BT
  bladeCanvas.height = BT
  const bctx = bladeCanvas.getContext('2d') as CanvasRenderingContext2D
  // Thin blades that taper to a point and curve over (filled shapes, not even-width strokes):
  // from a distance a card reads as a tuft, not a block. Back blades first, darker; front ones paler and wider.
  const BLADES = 46
  for (let i = 0; i < BLADES; i++) {
    const front = i / BLADES
    const x0 = (5 + Math.random() * 54) * BK
    const lean = (Math.random() - 0.5) * 38 * BK
    const hgt = (44 + Math.random() * 80) * BK
    const shade = 135 + front * 70 + Math.random() * 45
    const half = (0.55 + Math.random() * 0.8 + front * 0.35) * BK
    const tx = x0 + lean
    const ty = BT - hgt
    const mx = x0 + lean * 0.25
    const my = BT - hgt * 0.55
    const grad = bctx.createLinearGradient(0, BT, 0, ty)
    grad.addColorStop(0, `rgb(${shade * 0.45},${shade * 0.45},${shade * 0.45})`)
    grad.addColorStop(0.55, `rgb(${shade * 0.85},${shade * 0.85},${shade * 0.85})`)
    grad.addColorStop(1, `rgb(${Math.min(255, shade * 1.05)},${Math.min(255, shade * 1.05)},${Math.min(255, shade * 1.05)})`)
    bctx.fillStyle = grad
    bctx.beginPath()
    bctx.moveTo(x0 - half, BT)
    bctx.quadraticCurveTo(mx - half * 0.7, my, tx, ty)
    bctx.quadraticCurveTo(mx + half * 0.7, my, x0 + half, BT)
    bctx.closePath()
    bctx.fill()
    // the midrib: a pale line up the blade's middle, the detail a close look picks out
    bctx.strokeStyle = `rgba(255,255,255,${0.18 + Math.random() * 0.14})`
    bctx.lineWidth = Math.max(1, half * 0.35)
    bctx.beginPath()
    bctx.moveTo(x0, BT - 2)
    bctx.quadraticCurveTo(mx, my, x0 + (tx - x0) * 0.92, BT - hgt * 0.92)
    bctx.stroke()
    // a few blades end in a dry, browner tip
    if (Math.random() < 0.3) {
      bctx.fillStyle = `rgba(90,80,60,0.35)`
      bctx.beginPath()
      bctx.ellipse(x0 + (tx - x0) * 0.93, BT - hgt * 0.93, half * 0.5, hgt * 0.06, Math.atan2(tx - x0, hgt) , 0, Math.PI * 2)
      bctx.fill()
    }
  }
  for (let i = 0; i < 9; i++) {
    const x0 = (64 + 8 + Math.random() * 48) * BK
    const lean = (Math.random() - 0.5) * 18 * BK
    const hgt = (54 + Math.random() * 56) * BK
    const tx = x0 + lean
    const ty = BT - hgt
    bctx.strokeStyle = `rgb(${120 + Math.random() * 30},${120 + Math.random() * 30},${120 + Math.random() * 30})`
    bctx.lineWidth = 1.3 * BK
    bctx.beginPath()
    bctx.moveTo(x0, BT)
    bctx.quadraticCurveTo(x0 + lean * 0.2, BT - hgt * 0.5, tx, ty)
    bctx.stroke()
    // a leaf or two down the stem
    bctx.fillStyle = 'rgb(130,130,130)'
    bctx.beginPath()
    bctx.ellipse(x0 + lean * 0.1 + 3 * BK, BT - hgt * 0.3, 4 * BK, 1.2 * BK, -0.6, 0, Math.PI * 2)
    bctx.fill()
    // the head: a few petals round a pale middle (pure white: the shader colours it)
    bctx.fillStyle = 'rgb(255,255,255)'
    const r = (3.2 + Math.random() * 2.4) * BK
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2
      bctx.beginPath()
      bctx.ellipse(tx + Math.cos(a) * r * 0.62, ty + Math.sin(a) * r * 0.62, r * 0.6, r * 0.38, a, 0, Math.PI * 2)
      bctx.fill()
    }
  }
  const bladeTex = new THREE.CanvasTexture(bladeCanvas)
  bladeTex.colorSpace = THREE.SRGBColorSpace
  bladeTex.anisotropy = 4
  const card = new THREE.PlaneGeometry(1, 1, 1, 2)
  card.translate(0, 0.5, 0)
  const cards = [card, card.clone().rotateY(Math.PI / 3), card.clone().rotateY((2 * Math.PI) / 3)]
  const parts = cards.map((g) => g.toNonIndexed())
  const grassGeo = new THREE.BufferGeometry()
  const pos: number[] = []
  const uv: number[] = []
  const nrm: number[] = []
  for (const g of parts) {
    pos.push(...(g.getAttribute('position').array as Float32Array))
    uv.push(...(g.getAttribute('uv').array as Float32Array))
    for (let i = 0; i < g.getAttribute('position').count; i++) nrm.push(0, 1, 0)
  }
  grassGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  grassGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  grassGeo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
  const grassMat = new THREE.MeshStandardMaterial({
    map: bladeTex,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
    roughness: 0.9,
  })
  grassMat.onBeforeCompile = (shader) => {
    shader.uniforms.uWind = wind
    shader.uniforms.uStorm = STORM
    shader.uniforms.uPush = pushes
    shader.uniforms.uWave = waves
    shader.uniforms.uTread = treadU
    shader.uniforms.uBladeGlow = BLADE_GLOW
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uWind;\nuniform vec4 uPush[${PUSHES}];\nuniform vec4 uWave[${WAVES}];\nuniform vec4 uTread;\nvarying float vGust;\nvarying float vEbFlower;\n${WIND_GLSL}`)
      // Step 66: a flower tuft's colour comes with 2 added to red; it reads the flower half of the texture
      .replace('#include <color_vertex>', `#include <color_vertex>
        vEbFlower = step(1.5, instanceColor.r);
        vColor.r -= 2.0 * vEbFlower;
        vMapUv.x = vMapUv.x * 0.5 + vEbFlower * 0.5;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 gw = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        // Step 66.1: far tufts shrink away (no specks); the painted ground carries the field's colour out there
        transformed *= 1.0 - smoothstep(${GRASS_FIELD.farFrom.toFixed(1)}, ${GRASS_FIELD.farTo.toFixed(1)}, distance(gw.xz, cameraPosition.xz));
        // One world wind (wind.ts): every blade leans the same way, rolling waves run through the
        // meadow and gust bands sweep across it; a little per-blade flutter on top.
        float gg = ebGust(gw.xz, uWind);
        float bend = ebWindBend(gw.xz, uWind, gg);
        float flut = sin(uWind * 6.5 + gw.x * 1.7 + gw.z * 1.3) * (0.07 + gg * 0.1);
        vGust = gg * uv.y;
        vec2 lean = EB_WIND_DIR * (bend * 0.55 + flut) + vec2(-EB_WIND_DIR.y, EB_WIND_DIR.x) * flut * 0.6;
        // the player parts the grass where they stand (uTread: x, z, radius, strength)
        {
          vec2 d = gw.xz - uTread.xy;
          float r = length(d);
          float k = uTread.w * smoothstep(uTread.z, uTread.z * 0.25, r);
          lean += (r > 0.001 ? d / r : vec2(0.0)) * k * 1.1;
        }
        // landings press the blades flat away from the feet; they spring back over about a second
        for (int i = 0; i < ${PUSHES}; i++) {
          vec4 p = uPush[i];
          float age = uWind - p.z;
          vec2 d = gw.xz - p.xy;
          float r = length(d);
          float k = p.w * smoothstep(1.9, 0.3, r) * step(0.0, age) * exp(-age * 2.2) * (1.0 + 0.25 * sin(age * 14.0) * exp(-age * 3.0));
          lean += (r > 0.001 ? d / r : vec2(0.0)) * k;
        }
        // rolling waves (air): a ring runs out at AIR.wave.speed; blades just inside it lie flat away
        // from the middle, then spring back up as it passes (the same shape as waveLean in air-fx.ts)
        for (int i = 0; i < ${WAVES}; i++) {
          vec4 w = uWave[i];
          float age = uWind - w.z;
          if (age < 0.0 || age >= ${AIR.wave.life.toFixed(2)}) continue;
          vec2 d = gw.xz - w.xy;
          float r = length(d);
          float behind = ${AIR.wave.speed.toFixed(2)} * age - r;
          const float band = ${AIR.wave.band.toFixed(2)};
          if (behind < -band * 0.35 || behind > band * 2.5) continue;
          float k = clamp((behind + band * 0.35) / (band * 0.5), 0.0, 1.0) * exp(-max(0.0, behind) / band) * (1.0 - age / ${AIR.wave.life.toFixed(2)});
          lean += (r > 0.001 ? d / r : vec2(0.0)) * k * w.w * 1.3;
        }
        float ll = length(lean);
        float lk = min(1.2, ll);
        if (ll > 0.001) {
          lean *= lk / ll;
          // into the blade's own space (it is turned and scaled per instance); the tip moves on an
          // arc, so it drops as it leans
          vec3 ld = inverse(mat3(instanceMatrix)) * vec3(lean.x, 0.0, lean.y);
          float h = uv.y * uv.y;
          transformed.xz += ld.xz * 0.9 * h;
          transformed.y -= transformed.y * 0.42 * lk * lk * uv.y;
        }`,
      )
    // a gust turns the blades so their pale undersides catch the light: the band shows as a silver wave
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGust;\nvarying float vEbFlower;')
      // a tuft springs from one place: its card narrows to the root (a full-width foot read as a zigzag cut-out), and
      // the blades stand in each other's shade down there
      .replace('#include <map_fragment>', `#include <map_fragment>
        {
          float tx = abs(fract(vMapUv.x * 2.0) - 0.5) * 2.0;
          if (tx > 0.3 + vMapUv.y * 2.6) discard;
          diffuseColor.rgb *= mix(0.5, 1.0, smoothstep(0.0, 0.5, vMapUv.y));
        }
        float ebHead = vEbFlower * smoothstep(0.78, 0.95, diffuseColor.g);`)
      .replace('#include <color_fragment>', 'diffuseColor.rgb *= mix(mix(vColor, vec3(0.36, 0.48, 0.2), vEbFlower), vColor, ebHead);\ndiffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.25 + vec3(0.05, 0.05, 0.03), vGust * 0.55);')
      // thin blades let light through: lit from behind they glow a little instead of going black
      .replace('#include <common>', '#include <common>\nuniform float uBladeGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uBladeGlow;')
  }
  const grassMs: { m: THREE.Matrix4; c: THREE.Color }[] = []
  // Step 66.2: colour fields per city's land (map-look.ts); maps without their own look keep the old drifts
  const look = lookFor(currentMap().id)
  const oldMeadow = !!look.oldMeadow
  const fieldColor = (x: number, z: number, jitter: number): THREE.Color => {
    const n = 0.5 + valueNoise(x / look.fieldSize + 3.1, z / look.fieldSize - 7.7) * 0.62 + jitter * 0.03
    const kind = fieldAt(look.fields[ORDER[landIndex(x, z)]], n)
    const c = new THREE.Color(FIELD_COLORS[kind])
    c.offsetHSL(0, 0, jitter * 0.05)
    if (isFlower(kind)) c.r += 2
    return c
  }
  // Step 66.1: the first GRASS_FIELD.near slots are the tufts round the camera (refilled as it moves), so the near
  // field is thick without another draw call; maps split into cells keep only the scattered grass
  const nearSlots = big ? 0 : GRASS_FIELD.near.max
  for (let i = 0; i < nearSlots; i++) grassMs.push({ m: new THREE.Matrix4().makeScale(0, 0, 0), c: new THREE.Color(0x6f8a3a) })
  const gold = new THREE.Color(0xc9a24e)
  const green = new THREE.Color(0x6f8a3a)
  const dryK = currentMap().ground?.dry ?? 0
  const lushK = currentMap().ground?.lush ?? 0
  const grassTall = 1 - dryK * 0.45
  const straw = new THREE.Color(0xe0c98a)
  const sunlit = new THREE.Color(0xa9c060)
  for (let tries = 0; tries < COUNT.grass * 4 && grassMs.length < COUNT.grass + nearSlots; tries++) {
    const [x, z] = plantSpot(rand, 8)
    if (blocked(x, z, 4) || onRidge(x, z) || onRoadBed(x, z)) continue
    // Meadows: grass gathers in drifts.
    const meadow = valueNoise(x / 22 - 5.5, z / 22 + 9.2)
    if (meadow < -0.15 + rand() * 0.3) continue
    const s = 0.6 + rand() * 0.9
    q.setFromAxisAngle(up, rand() * Math.PI)
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, heightAt(x, z) - 0.05, z), q, new THREE.Vector3(s * 1.3, s * (0.8 + rand() * 0.7) * grassTall, s * 1.3))
    const jitter = rand() - 0.5
    const c = oldMeadow ? green.clone().lerp(gold, Math.min(1, Math.max(0, 0.5 + meadow * 0.8 + jitter * 0.3))) : fieldColor(x, z, jitter)
    // a dry map (MapDef.ground.dry): thinner, shorter, paler straw tufts
    if (dryK > 0 && tries % 5 < 2) continue
    if (dryK > 0) c.lerp(straw, dryK * 0.6 * (1 - lushK))
    // a lush map: sunlit yellow-green tufts that sit in the ground's colour
    if (lushK > 0 && c.r < 2) c.lerp(sunlit, lushK * 0.4)
    const fr = frostAt(x, z)
    if (fr > 0) c.lerp(frostCol, fr)
    grassMs.push({ m, c })
  }
  // Step 69.1: reeds along the lagoon's shore (tall, narrow, olive tufts; their own random stream)
  if (LAGOON.r > 0 && !oldMeadow) {
    const reedRand = mulberry32(9071)
    const reed = new THREE.Color(0x7d8a4a)
    for (let i = 0; i < (coarse ? 110 : 180); i++) {
      const a = reedRand() * Math.PI * 2
      const d = LAGOON.r + 0.4 + reedRand() * 3.2
      const x = LAGOON.x + Math.cos(a) * d
      const z = LAGOON.z + Math.sin(a) * d
      if (HAZARDS.some((h) => Math.hypot(x - h.x, z - h.z) < h.r + 2) || onRoadBed(x, z)) continue
      const sz = 0.55 + reedRand() * 0.4
      q.setFromAxisAngle(up, reedRand() * Math.PI)
      const c = reed.clone().offsetHSL(0, 0, (reedRand() - 0.5) * 0.08)
      grassMs.push({ m: new THREE.Matrix4().compose(new THREE.Vector3(x, surfaceAt(x, z) - 0.05, z), q, new THREE.Vector3(sz * 0.7, sz * (2.4 + reedRand()), sz * 0.7)), c })
    }
  }
  // Step 88: reeds round the caldera lake's shore too (own stream), off the causeways
  if (BOWL.lake && !oldMeadow) {
    const L = BOWL.lake
    const reedRand = mulberry32(9088)
    const reed = new THREE.Color(0x7d8a4a)
    for (let i = 0; i < (coarse ? 140 : 240); i++) {
      const a = reedRand() * Math.PI * 2
      const d = L.r - 1.5 + reedRand() * 3.5
      const x = Math.sin(a) * d
      const z = Math.cos(a) * d
      if (ORDER.some((id) => { const b = BASE_POS[id]; const bd = Math.hypot(b.x, b.z) || 1; return x * b.x + z * b.z > 0 && Math.abs((x * b.z - z * b.x) / bd) < L.causeway.half + 2 })) continue
      const sz = 0.55 + reedRand() * 0.4
      q.setFromAxisAngle(up, reedRand() * Math.PI)
      const c = reed.clone().offsetHSL(0, 0, (reedRand() - 0.5) * 0.08)
      grassMs.push({ m: new THREE.Matrix4().compose(new THREE.Vector3(x, Math.max(surfaceAt(x, z), L.surface - 0.4) - 0.05, z), q, new THREE.Vector3(sz * 0.7, sz * (2.4 + reedRand()), sz * 0.7)), c })
    }
  }
  const grassMesh = new Cells(grassGeo, grassMat, grassMs, NATURE_FAR.grass, big)
  grassMesh.each((m) => {
    m.receiveShadow = true
    m.userData.onTerrain = true
    scene.add(m)
  })

  // ---- bushes and rocks ----
  // Step 69.1: leafy card bushes (the broad-leaf half of the tree leaf texture), not round blobs
  const bushMat = new THREE.MeshStandardMaterial({ roughness: 0.88, map: canopyMat.map, alphaTest: 0.4, side: THREE.DoubleSide })
  bushMat.onBeforeCompile = (shader) => {
    // broad leaves for bushes, the needle half for ferns (Step 69.1; `aBroad` per instance)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aBroad;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv.x = vMapUv.x * 0.5 + step(0.5, aBroad) * 0.5;')
    leafLook(shader)
    keepCardAlpha(shader)
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * ${TREE_LOOK.fill.toFixed(2)};`,
    )
  }
  bushMat.customProgramCacheKey = () => 'eb-bush-cards'
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x7a7266, roughness: 0.95, flatShading: true })
  const bushes: { m: THREE.Matrix4; c: THREE.Color; b: number }[] = []
  const rocks: { m: THREE.Matrix4; c: THREE.Color }[] = []
  for (let tries = 0; tries < (COUNT.bushes + COUNT.rocks) * 6 && (bushes.length < COUNT.bushes || rocks.length < COUNT.rocks); tries++) {
    const [x, z] = plantSpot(rand, 14)
    if (blocked(x, z, 6) || onRoadBed(x, z)) continue
    const s = 0.5 + rand() * 0.9
    q.setFromAxisAngle(up, rand() * Math.PI * 2)
    const y = heightAt(x, z)
    if (rand() < 0.55 && bushes.length < COUNT.bushes && !onRidge(x, z)) {
      // the Trial's duelling ground stays open: seen from above a leaf-card bush is a dark tangle under the fighters
      if (mapNow.trial && x * x + z * z < 38 * 38) continue
      const c = new THREE.Color(rand() < 0.25 ? 0x8a5a2a : 0x4c6a30).offsetHSL(0, 0, (rand() - 0.5) * 0.08)
      bushes.push({ m: new THREE.Matrix4().compose(new THREE.Vector3(x, y + s * 0.3, z), q, new THREE.Vector3(s * 1.3, s * 0.8, s * 1.2)), c, b: 1 })
    } else if (rocks.length < COUNT.rocks) {
      // Step 69.2: more sizes (a few big boulders), sunk deeper the bigger they are; moss in Earth's land, soot in Fire's
      const rs = s < 0.7 ? s * 0.7 : s > 1.25 ? s * 1.6 : s
      const land = ORDER[landIndex(x, z)]
      const weather = new THREE.Color(1 + (land === 'fire' ? 0.8 : 0), 1 + (land === 'earth' ? 0.9 : land === 'water' ? 0.35 : 0), 1)
      rocks.push({ m: new THREE.Matrix4().compose(new THREE.Vector3(x, y - rs * 0.34, z), q, new THREE.Vector3(rs, rs * 0.65, rs * 1.2)), c: weather })
    }
  }
  // Step 69.1: ferns in the shade round trees (maps with their own look; own random stream): low flat fronds
  if (!mapNow.fortress && !mapNow.arena && !treeLook.oldMeadow && trees.length > 0) {
    const F = FERNS
    const fRand = mulberry32(6161)
    const want = coarse ? F.phone : F.count
    let made = 0
    for (let tries = 0; tries < want * 12 && made < want; tries++) {
      const t = trees[Math.floor(fRand() * trees.length)]
      const a = fRand() * Math.PI * 2
      const r = F.near[0] + fRand() * (F.near[1] - F.near[0])
      const x = t.x + Math.cos(a) * r
      const z = t.z + Math.sin(a) * r
      const s = F.size[0] + fRand() * (F.size[1] - F.size[0])
      const c = new THREE.Color(F.colors[Math.floor(fRand() * F.colors.length)]).offsetHSL(0, 0, (fRand() - 0.5) * 0.06)
      q.setFromAxisAngle(up, fRand() * Math.PI * 2)
      if (blocked(x, z, 3) || onRoadBed(x, z) || slopeAt(x, z) > 0.6) continue
      bushes.push({ m: new THREE.Matrix4().compose(new THREE.Vector3(x, heightAt(x, z) + s * 0.12, z), q, new THREE.Vector3(s * 1.5, s * 0.42, s * 1.5)), c, b: 0 })
      made++
    }
  }
  const bushMesh = new Cells(leafCards(TREE_LOOK.cards, 13), bushMat, bushes, NATURE_FAR.small, big)
  const rockMesh = new Cells(new THREE.DodecahedronGeometry(1, 0), rockMat, rocks, NATURE_FAR.small, big)
  useScannedRock(rockMesh.meshes, 'rock_09', 1.7, 0xffffff, true)
  for (const set of [bushMesh, rockMesh])
    set.each((m) => {
      m.castShadow = !coarse
      m.receiveShadow = true
      m.userData.onTerrain = true
      scene.add(m)
    })

  // ---- drifting leaves and cherry petals (MASTER_PLAN 3.3) ----
  // Both are moved entirely on the GPU from the time, a per-leaf seed and the world wind, so they
  // cost no work per frame: one draw call each. Leaves fall through a box that follows the camera
  // (wrapping round its edges, shrinking to nothing where they wrap); petals blow off the cherry
  // crowns downwind and settle on the ground.
  const camU = { value: new THREE.Vector3() }
  const leafCanvas = document.createElement('canvas')
  leafCanvas.width = 32
  leafCanvas.height = 32
  const lctx = leafCanvas.getContext('2d') as CanvasRenderingContext2D
  lctx.fillStyle = '#ffffff'
  lctx.beginPath()
  lctx.moveTo(16, 2)
  lctx.quadraticCurveTo(30, 14, 16, 30)
  lctx.quadraticCurveTo(2, 14, 16, 2)
  lctx.fill()
  const leafTex = new THREE.CanvasTexture(leafCanvas)
  leafTex.colorSpace = THREE.SRGBColorSpace
  const driftMax = PLANT_SHARE.high
  const makeDrift = (key: string, n: number, colors: number[], body: string, extra: Record<string, { value: unknown }>, extraDecl: string) => {
    const geo = new THREE.PlaneGeometry(1, 1)
    const seeds = new Float32Array(n * 4)
    for (let i = 0; i < n * 4; i++) seeds[i] = bloomRand()
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4))
    const mat = new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.8 })
    // three.js reuses a compiled shader for materials whose onBeforeCompile reads the same; leaves and
    // petals share this one, so give each its own key
    mat.customProgramCacheKey = () => `eb-drift-${key}`
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWind = wind
      shader.uniforms.uStorm = STORM
      shader.uniforms.uCam = camU
      Object.assign(shader.uniforms, extra)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nuniform float uWind;\nuniform vec3 uCam;\nattribute vec4 aSeed;\n${extraDecl}\n${WIND_GLSL}`)
        .replace('#include <beginnormal_vertex>', `${body}
          // tumble: a turn about the up axis, then a flip about the leaf's own axis
          float ca = cos(tumbleA), sa = sin(tumbleA), cb = cos(tumbleB), sb = sin(tumbleB);
          mat3 rot = mat3(ca, 0.0, -sa, 0.0, 1.0, 0.0, sa, 0.0, ca) * mat3(1.0, 0.0, 0.0, 0.0, cb, sb, 0.0, -sb, cb);
          vec3 objectNormal = rot * vec3(0.0, 0.0, 1.0);
          #ifdef USE_TANGENT
            vec3 objectTangent = vec3(tangent.xyz);
          #endif`)
        .replace('#include <begin_vertex>', 'vec3 transformed = dpos + rot * (position * dsize);')
    }
    const mesh = new THREE.InstancedMesh(geo, mat, n)
    const c = new THREE.Color()
    for (let i = 0; i < n; i++) {
      mesh.setMatrixAt(i, new THREE.Matrix4())
      mesh.setColorAt(i, c.set(colors[i % colors.length]).offsetHSL(0, 0, (bloomRand() - 0.5) * 0.08))
    }
    mesh.frustumCulled = false
    scene.add(mesh)
    return mesh
  }
  const leaves = makeDrift(
    'leaves',
    driftMax.leaves,
    [0xb8321f, 0xd9822b, 0xc94a1e, 0xe0a83a, 0x8a3a18, 0xa82a1c],
    `
    const float BOX = 36.0;
    const float FALL_H = 13.0;
    float tt = uWind + aSeed.x * 50.0;
    float g = ebGust(uCam.xz, uWind);
    // drift downwind, with a sideways swing
    vec2 base = vec2(aSeed.x, aSeed.z) * BOX + EB_WIND_DIR * tt * (1.4 + aSeed.y * 1.4)
      + vec2(-EB_WIND_DIR.y, EB_WIND_DIR.x) * sin(tt * (0.9 + aSeed.w) + aSeed.y * 6.0) * 1.2;
    vec2 rel = mod(base - uCam.xz, BOX) - BOX * 0.5;
    float fallPh = mod(tt * (0.55 + aSeed.y * 0.5) + aSeed.w * FALL_H, FALL_H);
    vec3 dpos = vec3(uCam.x + rel.x, uCam.y + 5.5 - fallPh + sin(tt * 1.7 + aSeed.z * 6.0) * 0.25, uCam.z + rel.y);
    float edge = 1.0 - smoothstep(BOX * 0.38, BOX * 0.5, max(abs(rel.x), abs(rel.y)));
    float vfade = smoothstep(0.0, 1.0, fallPh) * (1.0 - smoothstep(FALL_H - 1.0, FALL_H, fallPh));
    float nearFade = smoothstep(0.7, 2.2, length(dpos - uCam));
    float dsize = 0.16 * (0.75 + aSeed.z * 0.5) * edge * vfade * nearFade;
    float tumbleA = tt * (0.8 + aSeed.w) + aSeed.x * 6.28;
    float tumbleB = tt * (2.0 + aSeed.z * 3.0 + g * 2.0);`,
    {},
    '',
  )
  const K = Math.max(1, blooms.length)
  const bloomU = {
    value: Array.from({ length: K }, (_, i) => {
      const t = blooms[i]
      if (!t) return new THREE.Vector4(0, 0, -100, -100)
      const y = heightAt(t.x, t.z)
      return new THREE.Vector4(t.x, t.z, y + 4.2 * t.s * 0.85, y)
    }),
  }
  const petals = makeDrift(
    'petals',
    driftMax.petals,
    [0xf7d6de, 0xf2c4d0, 0xffeef2, 0xe8aebf],
    `
    int ti = int(mod(float(gl_InstanceID), float(${K})));
    vec4 tree = uBloom[ti];
    float life = 6.0 + aSeed.w * 4.0;
    float ph = fract(uWind / life + aSeed.x);
    float tt = uWind + aSeed.x * 30.0;
    float g = ebGust(tree.xy, uWind - ph * life);
    vec2 start = tree.xy + (vec2(aSeed.y, aSeed.z) * 2.0 - 1.0) * 2.2;
    float run = ph * (7.0 + aSeed.z * 8.0) * (0.8 + g * 0.9);
    vec2 side = vec2(-EB_WIND_DIR.y, EB_WIND_DIR.x) * sin(ph * 9.0 + aSeed.x * 6.28) * 0.9 * ph;
    float sy = tree.z - aSeed.y * 1.6;
    float land = smoothstep(0.0, 0.8, ph);
    vec3 dpos = vec3(start + EB_WIND_DIR * run + side, mix(sy, tree.w + 0.06, land) + sin(ph * 14.0 + aSeed.w * 6.0) * 0.15 * (1.0 - land)).xzy;
    float dsize = 0.1 * smoothstep(0.0, 0.05, ph) * (1.0 - smoothstep(0.9, 1.0, ph));
    float tumbleA = tt * (1.0 + aSeed.w) + aSeed.y * 6.28;
    float tumbleB = mix(tt * (3.0 + aSeed.z * 3.0), 1.5708, step(0.8, ph));`,
    { uBloom: bloomU },
    `uniform vec4 uBloom[${K}];`,
  )
  if (!blooms.length) petals.visible = false

  // ---- small stones and twigs near the camera (MASTER_PLAN 3.4) ----
  // The ground is cut into 2 m cells; each cell's stones and twig come from a hash of the cell, so
  // they stay put in the world. Only the cells around the camera are filled, refilled when the camera
  // moves into a new cell. Off on Low.
  const CELL = 2
  const LITTER_R = { low: 0, medium: 5, high: 7 }
  const maxSide = 2 * LITTER_R.high + 1
  const stoneMesh = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ roughness: 0.92, flatShading: true }), maxSide * maxSide * 3)
  const twigGeo = new THREE.CylinderGeometry(0.6, 1, 1, 4, 1)
  twigGeo.rotateX(Math.PI / 2)
  const twigMesh = new THREE.InstancedMesh(twigGeo, new THREE.MeshStandardMaterial({ color: 0x5a4330, roughness: 0.95 }), maxSide * maxSide)
  // the scanned rock once it loads, like the bigger rocks: a flat-shaded pebble next to a low camera read as a
  // faceted boulder in the close-up strips
  useScannedRock(stoneMesh, 'rock_09', 1)
  // Tim 13 Dec ("realistic down to the minor detail"): fallen leaves among the stones, small curled cards in dry
  // browns, ochres and faded greens (a leaf shape with a midrib and veins, alpha-tested; one draw call)
  const litterLeafCanvas = document.createElement('canvas')
  litterLeafCanvas.width = 64
  litterLeafCanvas.height = 64
  {
    const c = litterLeafCanvas.getContext('2d') as CanvasRenderingContext2D
    c.fillStyle = 'rgb(225,225,225)'
    c.beginPath()
    c.moveTo(32, 2)
    c.bezierCurveTo(54, 14, 54, 44, 32, 62)
    c.bezierCurveTo(10, 44, 10, 14, 32, 2)
    c.fill()
    c.strokeStyle = 'rgb(150,150,150)'
    c.lineWidth = 1.6
    c.beginPath()
    c.moveTo(32, 4)
    c.lineTo(32, 62)
    c.stroke()
    c.lineWidth = 0.9
    for (let i = 0; i < 5; i++) {
      const y = 14 + i * 9
      c.beginPath()
      c.moveTo(32, y + 6)
      c.lineTo(20 + i, y)
      c.moveTo(32, y + 6)
      c.lineTo(44 - i, y)
      c.stroke()
    }
  }
  const litterLeafTex = new THREE.CanvasTexture(litterLeafCanvas)
  litterLeafTex.colorSpace = THREE.SRGBColorSpace
  // a leaf curls up at its edges a little: a card bent along its midrib
  const leafGeo = new THREE.PlaneGeometry(1, 1.4, 2, 1)
  {
    const lp0 = leafGeo.getAttribute('position')
    for (let i = 0; i < lp0.count; i++) lp0.setZ(i, Math.abs(lp0.getX(i)) * 0.35)
    leafGeo.rotateX(-Math.PI / 2)
    leafGeo.computeVertexNormals()
  }
  const LEAVES_PER_CELL = 3.2
  const leafMesh = new THREE.InstancedMesh(leafGeo, new THREE.MeshStandardMaterial({ map: litterLeafTex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85 }), Math.ceil(maxSide * maxSide * LEAVES_PER_CELL))
  const leafCols = [0x8a5a2b, 0x9c6a2e, 0x6e4a26, 0xa88a3c, 0x7a7038, 0x5c4a2a, 0x8f3f22]
  for (const m of [stoneMesh, twigMesh, leafMesh]) {
    m.count = 0
    m.receiveShadow = true
    m.frustumCulled = false
    scene.add(m)
  }
  const cellHash = (ix: number, iz: number, k: number) => {
    let h = (ix * 374761393 + iz * 668265263 + k * 2246822519) | 0
    h = Math.imul(h ^ (h >>> 13), 1274126177)
    h ^= h >>> 16
    return (h >>> 0) / 4294967295
  }
  const bare = (x: number, z: number) => {
    if (Math.hypot(x - LAGOON.x, z - LAGOON.z) < LAGOON.r * 0.8) return true
    if (BOWL.lake && Math.hypot(x, z) < BOWL.lake.r) return true
    for (const h of HAZARDS) if (Math.hypot(x - h.x, z - h.z) < h.r + 0.6) return true
    for (const id of ORDER) if (Math.hypot(x - LAYOUTS[id].x, z - LAYOUTS[id].z) < CITY.wallR + 2) return true
    return false
  }
  // a court has been trodden clean: a pebble or a leaf here and there
  const court = currentMap().court
  const discs = courtDiscs(currentMap())
  const swept = (x: number, z: number, luck: number): boolean => !!court && luck > 0.22 && courtAt(court, discs, x, z) > 0.4
  const stoneCols = [0x5e574e, 0x6a6258, 0x4f4943, 0x746a5c, 0x57504a]
  const lm = new THREE.Matrix4()
  const lq = new THREE.Quaternion()
  const le = new THREE.Euler()
  const lp = new THREE.Vector3()
  const ls = new THREE.Vector3()
  const lc = new THREE.Color()
  let litterR: number = LITTER_R.high
  let lcx = Number.NaN
  let lcz = Number.NaN
  const fillLitter = (cx: number, cz: number) => {
    lcx = cx
    lcz = cz
    let ns = 0
    let nt = 0
    for (let ix = cx - litterR; ix <= cx + litterR && litterR > 0; ix++) {
      for (let iz = cz - litterR; iz <= cz + litterR; iz++) {
        const stones = Math.floor(cellHash(ix, iz, 1) * 3.4)
        for (let k = 0; k < stones; k++) {
          const x = (ix + cellHash(ix, iz, 10 + k)) * CELL
          const z = (iz + cellHash(ix, iz, 20 + k)) * CELL
          if (bare(x, z) || swept(x, z, cellHash(ix, iz, 300 + k))) continue
          const sz = 0.03 + Math.pow(cellHash(ix, iz, 30 + k), 2.5) * 0.1
          le.set(cellHash(ix, iz, 40 + k) * 6.28, cellHash(ix, iz, 50 + k) * 6.28, 0)
          lq.setFromEuler(le)
          lp.set(x, surfaceAt(x, z) + sz * 0.15, z)
          ls.set(sz * 1.2, sz * 0.6, sz)
          stoneMesh.setMatrixAt(ns, lm.compose(lp, lq, ls))
          stoneMesh.setColorAt(ns, lc.setHex(stoneCols[Math.floor(cellHash(ix, iz, 60 + k) * stoneCols.length)]).multiplyScalar(3.6))
          ns++
        }
        if (cellHash(ix, iz, 2) < 0.45) {
          const x = (ix + cellHash(ix, iz, 70)) * CELL
          const z = (iz + cellHash(ix, iz, 71)) * CELL
          if (bare(x, z) || swept(x, z, cellHash(ix, iz, 320))) continue
          const len = 0.25 + cellHash(ix, iz, 72) * 0.45
          const th = 0.012 + cellHash(ix, iz, 73) * 0.012
          le.set(0.05 + cellHash(ix, iz, 74) * 0.12, cellHash(ix, iz, 75) * 6.28, 0, 'YXZ')
          lq.setFromEuler(le)
          lp.set(x, surfaceAt(x, z) + th * 0.6, z)
          ls.set(th, th, len)
          twigMesh.setMatrixAt(nt, lm.compose(lp, lq, ls))
          nt++
        }
      }
    }
    // leaves: thicker where a patch of the field gathers them (a slow noise), none on bare ground
    let nl = 0
    for (let ix = cx - litterR; ix <= cx + litterR && litterR > 0; ix++) {
      for (let iz = cz - litterR; iz <= cz + litterR; iz++) {
        const drift = valueNoise(ix * 0.21 + 4.3, iz * 0.21 - 1.7)
        const want = Math.floor(cellHash(ix, iz, 200) * LEAVES_PER_CELL * (0.35 + Math.max(0, drift) * 1.6))
        for (let k = 0; k < want && nl < leafMesh.instanceMatrix.count; k++) {
          const x = (ix + cellHash(ix, iz, 210 + k)) * CELL
          const z = (iz + cellHash(ix, iz, 220 + k)) * CELL
          if (bare(x, z) || swept(x, z, cellHash(ix, iz, 330 + k))) continue
          const sz = 0.045 + cellHash(ix, iz, 230 + k) * 0.05
          le.set((cellHash(ix, iz, 240 + k) - 0.5) * 0.5, cellHash(ix, iz, 250 + k) * 6.28, (cellHash(ix, iz, 260 + k) - 0.5) * 0.5, 'YXZ')
          lq.setFromEuler(le)
          lp.set(x, surfaceAt(x, z) + 0.012, z)
          ls.set(sz, sz, sz)
          leafMesh.setMatrixAt(nl, lm.compose(lp, lq, ls))
          leafMesh.setColorAt(nl, lc.setHex(leafCols[Math.floor(cellHash(ix, iz, 270 + k) * leafCols.length)]).multiplyScalar(0.8 + cellHash(ix, iz, 280 + k) * 0.35))
          nl++
        }
      }
    }
    leafMesh.count = nl
    leafMesh.instanceMatrix.needsUpdate = true
    if (leafMesh.instanceColor) leafMesh.instanceColor.needsUpdate = true
    stoneMesh.count = ns
    twigMesh.count = nt
    stoneMesh.instanceMatrix.needsUpdate = true
    if (stoneMesh.instanceColor) stoneMesh.instanceColor.needsUpdate = true
    twigMesh.instanceMatrix.needsUpdate = true
  }

  // ---- Step 66.1: thick, taller grass round the camera, in the first slots of the grass mesh ----
  const NEAR = GRASS_FIELD.near
  let nearR: number = NEAR.r.high
  let ncx = Number.NaN
  let ncz = Number.NaN
  const nearMesh = nearSlots > 0 ? grassMesh.meshes[0] : null
  const nc = new THREE.Color()
  const fillNear = (cx: number, cz: number) => {
    if (!nearMesh) return
    ncx = cx
    ncz = cz
    let n = 0
    const mid = Math.round((cx * NEAR.step) / NEAR.cell)
    const midZ = Math.round((cz * NEAR.step) / NEAR.cell)
    for (let ix = mid - nearR; ix <= mid + nearR; ix++) {
      for (let iz = midZ - nearR; iz <= midZ + nearR; iz++) {
        const k = Math.floor(cellHash(ix, iz, 101) * (NEAR.perCell + 0.6))
        for (let j = 0; j < k && n < nearSlots; j++) {
          const x = (ix + cellHash(ix, iz, 110 + j)) * NEAR.cell
          const z = (iz + cellHash(ix, iz, 120 + j)) * NEAR.cell
          if (bare(x, z) || blocked(x, z, 4) || onRidge(x, z) || onRoadBed(x, z)) continue
          if (valueNoise(x / 22 - 5.5, z / 22 + 9.2) < 0) continue
          const h = cellHash(ix, iz, 130 + j)
          const sz = NEAR.size[0] + h * (NEAR.size[1] - NEAR.size[0])
          lq.setFromAxisAngle(up, cellHash(ix, iz, 140 + j) * Math.PI)
          lp.set(x, surfaceAt(x, z) - 0.05, z)
          ls.set(sz * 1.3, sz * (NEAR.tall[0] + cellHash(ix, iz, 150 + j) * (NEAR.tall[1] - NEAR.tall[0])) * grassTall, sz * 1.3)
          nearMesh.setMatrixAt(n, lm.compose(lp, lq, ls))
          nc.copy(oldMeadow ? green : fieldColor(x, z, h - 0.5))
          if (lushK > 0 && nc.r < 2) nc.lerp(sunlit, lushK * 0.4)
          nearMesh.setColorAt(n, nc.lerp(frostCol, frostAt(x, z)))
          n++
        }
      }
    }
    lm.makeScale(0, 0, 0)
    for (let i = n; i < nearSlots; i++) nearMesh.setMatrixAt(i, lm)
    nearMesh.instanceMatrix.clearUpdateRanges()
    nearMesh.instanceMatrix.addUpdateRange(0, nearSlots * 16)
    nearMesh.instanceMatrix.needsUpdate = true
    if (nearMesh.instanceColor) {
      nearMesh.instanceColor.clearUpdateRanges()
      nearMesh.instanceColor.addUpdateRange(0, nearSlots * 3)
      nearMesh.instanceColor.needsUpdate = true
    }
  }

  const setDetail = (tier: ConcreteTier) => {
    const sh = PLANT_SHARE[tier]
    nearR = NEAR.r[tier]
    ncx = Number.NaN
    grassMesh.setShare(sh.grass)
    trunks.setShare(tier === 'high' ? 1 : baseTrunks / trunkMs.length)
    crowns.setShare(tier === 'high' ? 1 : baseCrowns / canopy.length)
    bushMesh.setShare(sh.small)
    rockMesh.setShare(sh.small)
    leaves.count = sh.leaves
    petals.count = sh.petals
    litterR = LITTER_R[tier]
    lcx = Number.NaN
  }
  setDetail(coarse ? 'medium' : 'high')

  return {
    colliders,
    update(time: number, cam: { x: number; y: number; z: number }) {
      wind.value = time
      GROUND_DETAIL.cloudT.value = time
      camU.value.set(cam.x, cam.y, cam.z)
      // a big map's plant cells (10.13): only those near enough to see
      for (const set of [trunks, crowns, grassMesh, bushMesh, rockMesh]) set.update(cam.x, cam.z)
      const cx = Math.floor(cam.x / CELL)
      const cz = Math.floor(cam.z / CELL)
      if (cx !== lcx || cz !== lcz) fillLitter(cx, cz)
      const gx = Math.floor(cam.x / NEAR.step)
      const gz = Math.floor(cam.z / NEAR.step)
      if (gx !== ncx || gz !== ncz) fillNear(gx, gz)
    },
    tread(x: number, z: number, strength: number) {
      treadU.value.set(x, z, 1.3, Math.max(0, Math.min(1, strength)))
    },
    setDetail,
    press(x: number, z: number, strength: number) {
      pushes.value[pushNext].set(x, z, wind.value, Math.max(0, Math.min(1, strength)))
      pushNext = (pushNext + 1) % PUSHES
    },
    wave(x: number, z: number, strength: number) {
      waves.value[waveNext].set(x, z, wind.value, Math.max(0, Math.min(1, strength)))
      waveNext = (waveNext + 1) % WAVES
    },
  }
}

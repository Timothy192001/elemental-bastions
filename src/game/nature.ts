// Realistic ground and vegetation: a detailed ground material (grass, dirt and rock blended by slope
// and noise over the painted base colours), Japanese black pines and autumn maples, wind-swept grass,
// bushes and scattered rocks. Everything is instanced (a handful of draw calls) and placed with a
// fixed seed, so the map looks the same every match. Phones get fewer plants.
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { BASE_POS, FIELD_LIMIT, ORDER } from './elements.ts'
import { HAZARDS, LAGOON, RIDGES, TERRAIN, heightAt, slopeAt, valueNoise } from './terrain.ts'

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
const COUNT = coarse
  ? { pines: 170, maples: 110, grass: 4200, bushes: 160, rocks: 120 }
  : { pines: 320, maples: 210, grass: 11000, bushes: 320, rocks: 220 }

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
export function detailGround(mat: THREE.MeshStandardMaterial): void {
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
  const u = {
    tGrass: { value: grass as THREE.Texture },
    tDirt: { value: dirt as THREE.Texture },
    tRock: { value: rock as THREE.Texture },
    tPatch: { value: patches as THREE.Texture },
    nGrass: { value: flat as THREE.Texture },
    nDirt: { value: flat as THREE.Texture },
    nRock: { value: flat as THREE.Texture },
    uBump: { value: PHOTO.bump },
  }
  // Load the photos; each swaps in when ready.
  const loader = new THREE.TextureLoader()
  const load = (file: string, color: boolean, slot: { value: THREE.Texture }) => {
    loader.load(`./textures/${file}.jpg`, (t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace
      t.anisotropy = coarse ? 4 : 8
      slot.value = t
    })
  }
  load(`${PHOTO.grass}_col`, true, u.tGrass)
  load(`${PHOTO.dirt}_col`, true, u.tDirt)
  load(`${PHOTO.rock}_col`, true, u.tRock)
  load(`${PHOTO.grass}_nor`, false, u.nGrass)
  load(`${PHOTO.dirt}_nor`, false, u.nDirt)
  load(`${PHOTO.rock}_nor`, false, u.nRock)

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u)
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
        float gDirtW;
        float gRockW;`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          vec2 w = vWorldPos.xz;
          // Two scales of each texture hide the tiling.
          vec3 g = mix(texture2D(tGrass, w * 0.31).rgb, texture2D(tGrass, w * 0.053).rgb, 0.28);
          vec3 d = mix(texture2D(tDirt, w * 0.27).rgb, texture2D(tDirt, w * 0.047).rgb, 0.28);
          vec3 r = mix(texture2D(tRock, w * 0.17).rgb, texture2D(tRock, w * 0.035).rgb, 0.4);
          float slope = 1.0 - clamp(vWorldNormal.y, 0.0, 1.0);
          float patchy = texture2D(tPatch, w * 0.011).r;
          gDirtW = smoothstep(0.5, 0.66, patchy);
          gRockW = smoothstep(0.12, 0.28, slope);
          vec3 detail = mix(mix(g, d, gDirtW), r, gRockW);
          // The painted map keeps the big colours (base zones, lava, ice); detail adds the texture.
          float paintLum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
          vec3 tinted = detail * (diffuseColor.rgb / max(paintLum, 0.05)) * 0.55 + detail * 0.45;
          diffuseColor.rgb = mix(diffuseColor.rgb, tinted, 0.88);
        }`,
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
          vec3 tn = mix(mix(ng, nd, gDirtW), nr, gRockW);
          tn.xy *= uBump;
          vec3 N = normalize(vWorldNormal);
          vec3 T = normalize(vec3(1.0, 0.0, 0.0) - N * N.x);
          vec3 B = normalize(cross(N, T));
          vec3 nw = normalize(T * tn.x - B * tn.y + N * tn.z);
          normal = normalize((viewMatrix * vec4(nw, 0.0)).xyz);
        }`,
      )
  }
  mat.needsUpdate = true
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
export function useScannedRock(mesh: THREE.InstancedMesh, file: string, tall = 1, tint = 0xffffff): void {
  void loadRock(file).then((r) => {
    if (!r) return
    const geo = r.geo.clone()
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
    mesh.geometry.dispose()
    mesh.geometry = geo
    ;(mesh.material as THREE.Material).dispose()
    mesh.material = mat
    // Instanced meshes need a fresh bound after the geometry changes, or they cull wrongly.
    mesh.computeBoundingSphere()
  })
}

// ---------------- placement ----------------

function blocked(x: number, z: number, pad: number): boolean {
  for (const id of ORDER) {
    const p = BASE_POS[id]
    if (Math.hypot(x - p.x, z - p.z) < TERRAIN.plateauRadius + pad) return true
  }
  if (Math.hypot(x - LAGOON.x, z - LAGOON.z) < LAGOON.r + 2) return true
  for (const h of HAZARDS) if (Math.hypot(x - h.x, z - h.z) < h.r + 3) return true
  return false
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

// Groves: trees gather where this low-frequency noise is high.
function grove(x: number, z: number): number {
  return valueNoise(x / 38 + 3.7, z / 38 - 8.1) * 0.7 + valueNoise(x / 13, z / 13) * 0.3
}

export interface Nature {
  colliders: { x: number; z: number; r: number }[]
  update(time: number): void
  /** Flatten the grass around a point (a landing): blades lean away from it and spring back. */
  press(x: number, z: number, strength: number): void
}

// Grass pushes (MASTER_PLAN 2.4, 2.7): the last few landings and the glider wake, each x, z, start time, strength.
const PUSHES = 8

export function buildNature(scene: THREE.Scene): Nature {
  const rand = mulberry32(90210)
  const colliders: { x: number; z: number; r: number }[] = []
  const wind = { value: 0 }
  const pushes = { value: Array.from({ length: PUSHES }, () => new THREE.Vector4(0, 0, -100, 0)) }
  let pushNext = 0
  const reach = FIELD_LIMIT + 22

  // ---- trees: one instanced trunk mesh and one instanced canopy mesh for every tree ----
  type Tree = { x: number; z: number; s: number; kind: 'pine' | 'maple'; rot: number }
  const trees: Tree[] = []
  const tryTree = (kind: 'pine' | 'maple', n: number) => {
    let placed = 0
    for (let tries = 0; tries < n * 30 && placed < n; tries++) {
      const x = (rand() * 2 - 1) * reach
      const z = (rand() * 2 - 1) * reach
      if (blocked(x, z, 14) || onRidge(x, z)) continue
      const inField = Math.max(Math.abs(x), Math.abs(z)) < FIELD_LIMIT - 4
      // Dense on the rim hills, in groves inside the field.
      if (inField && grove(x, z) < 0.25 + rand() * 0.2) continue
      if (slopeAt(x, z) > 0.55) continue
      if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 4.5)) continue
      trees.push({ x, z, s: 0.8 + rand() * 0.6, kind, rot: rand() * Math.PI * 2 })
      if (inField) colliders.push({ x, z, r: 0.55 })
      placed++
    }
  }
  tryTree('pine', COUNT.pines)
  tryTree('maple', COUNT.maples)

  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.32, 1, 7)
  trunkGeo.translate(0, 0.5, 0)
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3626, roughness: 0.95 })
  const canopyGeo = new THREE.IcosahedronGeometry(1, 1)
  const canopyMat = new THREE.MeshStandardMaterial({ roughness: 0.85, flatShading: true })
  const trunkMs: THREE.Matrix4[] = []
  const canopy: { m: THREE.Matrix4; c: THREE.Color }[] = []
  const q = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  const pineGreens = [0x2f4a2a, 0x36522d, 0x2a4227]
  const mapleColors = [0xb8321f, 0xc94a1e, 0xd9822b, 0xe0a83a, 0xa82a1c]
  for (const t of trees) {
    const y = heightAt(t.x, t.z) - 0.15
    const h = (t.kind === 'pine' ? 6.5 : 4.6) * t.s
    q.setFromAxisAngle(up, t.rot)
    trunkMs.push(new THREE.Matrix4().compose(new THREE.Vector3(t.x, y, t.z), q, new THREE.Vector3(t.s, h, t.s)))
    if (t.kind === 'pine') {
      // Japanese black pine: flat, layered clouds of needles, offset like a bonsai.
      for (let k = 0; k < 4; k++) {
        const ly = y + h * (0.55 + k * 0.15)
        const ox = (rand() - 0.5) * 2.2 * t.s
        const oz = (rand() - 0.5) * 2.2 * t.s
        const w = (2.4 - k * 0.42) * t.s
        const c = new THREE.Color(pineGreens[Math.floor(rand() * pineGreens.length)]).offsetHSL(0, 0, (rand() - 0.5) * 0.05)
        canopy.push({ m: new THREE.Matrix4().compose(new THREE.Vector3(t.x + ox, ly, t.z + oz), q, new THREE.Vector3(w, w * 0.32, w * 0.9)), c })
      }
    } else {
      // Autumn maple: a round crown of red, orange and gold.
      const base = mapleColors[Math.floor(rand() * mapleColors.length)]
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 + rand()
        const rr = k === 0 ? 0 : 1.2 * t.s
        const w = (k === 0 ? 2.3 : 1.7) * t.s
        const c = new THREE.Color(base).offsetHSL((rand() - 0.5) * 0.03, 0, (rand() - 0.5) * 0.08)
        canopy.push({
          m: new THREE.Matrix4().compose(
            new THREE.Vector3(t.x + Math.cos(a) * rr, y + h * (k === 0 ? 0.95 : 0.78), t.z + Math.sin(a) * rr),
            q,
            new THREE.Vector3(w, w * 0.8, w),
          ),
          c,
        })
      }
    }
  }
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, trunkMs.length)
  trunkMs.forEach((m, i) => trunks.setMatrixAt(i, m))
  const crowns = new THREE.InstancedMesh(canopyGeo, canopyMat, canopy.length)
  canopy.forEach((p, i) => {
    crowns.setMatrixAt(i, p.m)
    crowns.setColorAt(i, p.c)
  })
  for (const m of [trunks, crowns]) {
    m.castShadow = true
    m.receiveShadow = true
    m.userData.onTerrain = true
    scene.add(m)
  }
  // Canopies sway a little in the wind.
  canopyMat.onBeforeCompile = (shader) => {
    shader.uniforms.uWind = wind
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWind;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvec4 iw = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);\ntransformed.x += sin(uWind * 0.9 + iw.x * 0.11 + iw.z * 0.07) * 0.06;',
      )
  }

  // ---- grass: crossed blade cards, wind-swept, gold and green (pampas meadows) ----
  const bladeCanvas = document.createElement('canvas')
  bladeCanvas.width = 64
  bladeCanvas.height = 128
  const bctx = bladeCanvas.getContext('2d') as CanvasRenderingContext2D
  for (let i = 0; i < 26; i++) {
    const x0 = 4 + Math.random() * 56
    const lean = (Math.random() - 0.5) * 26
    const hgt = 70 + Math.random() * 56
    const shade = 150 + Math.random() * 90
    bctx.strokeStyle = `rgb(${shade},${shade},${shade})`
    bctx.lineWidth = 1.5 + Math.random() * 2
    bctx.beginPath()
    bctx.moveTo(x0, 128)
    bctx.quadraticCurveTo(x0 + lean * 0.3, 128 - hgt * 0.6, x0 + lean, 128 - hgt)
    bctx.stroke()
  }
  const bladeTex = new THREE.CanvasTexture(bladeCanvas)
  bladeTex.colorSpace = THREE.SRGBColorSpace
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
    shader.uniforms.uPush = pushes
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uWind;\nuniform vec4 uPush[${PUSHES}];`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 gw = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float sway = sin(uWind * 1.8 + gw.x * 0.21 + gw.z * 0.17) * 0.5 + sin(uWind * 3.1 + gw.x * 0.6) * 0.2;
        transformed.x += sway * 0.28 * uv.y * uv.y;
        transformed.z += sway * 0.12 * uv.y * uv.y;
        // landings press the blades flat away from the feet; they spring back over about a second
        vec2 lean = vec2(0.0);
        for (int i = 0; i < ${PUSHES}; i++) {
          vec4 p = uPush[i];
          float age = uWind - p.z;
          vec2 d = gw.xz - p.xy;
          float r = length(d);
          float k = p.w * smoothstep(1.9, 0.3, r) * step(0.0, age) * exp(-age * 2.2) * (1.0 + 0.25 * sin(age * 14.0) * exp(-age * 3.0));
          lean += (r > 0.001 ? d / r : vec2(0.0)) * k;
        }
        float lk = min(1.0, length(lean));
        if (lk > 0.001) {
          // into the blade's own space (it is turned and scaled per instance)
          vec3 ld = inverse(mat3(instanceMatrix)) * vec3(lean.x, 0.0, lean.y);
          float h = uv.y * uv.y;
          transformed.xz += ld.xz * 0.9 * h;
          transformed.y -= transformed.y * 0.55 * lk * uv.y;
        }`,
      )
  }
  const grassMs: { m: THREE.Matrix4; c: THREE.Color }[] = []
  const gold = new THREE.Color(0xc9a24e)
  const green = new THREE.Color(0x6f8a3a)
  for (let tries = 0; tries < COUNT.grass * 4 && grassMs.length < COUNT.grass; tries++) {
    const x = (rand() * 2 - 1) * (FIELD_LIMIT + 8)
    const z = (rand() * 2 - 1) * (FIELD_LIMIT + 8)
    if (blocked(x, z, 4) || onRidge(x, z)) continue
    // Meadows: grass gathers in drifts.
    const meadow = valueNoise(x / 22 - 5.5, z / 22 + 9.2)
    if (meadow < -0.15 + rand() * 0.3) continue
    const s = 0.6 + rand() * 0.9
    q.setFromAxisAngle(up, rand() * Math.PI)
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, heightAt(x, z) - 0.05, z), q, new THREE.Vector3(s * 1.3, s * (0.8 + rand() * 0.7), s * 1.3))
    grassMs.push({ m, c: green.clone().lerp(gold, Math.min(1, Math.max(0, 0.5 + meadow * 0.8 + (rand() - 0.5) * 0.3))) })
  }
  const grassMesh = new THREE.InstancedMesh(grassGeo, grassMat, grassMs.length)
  grassMs.forEach((p, i) => {
    grassMesh.setMatrixAt(i, p.m)
    grassMesh.setColorAt(i, p.c)
  })
  grassMesh.receiveShadow = true
  grassMesh.userData.onTerrain = true
  scene.add(grassMesh)

  // ---- bushes and rocks ----
  const bushMat = new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true })
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x7a7266, roughness: 0.95, flatShading: true })
  const bushes: { m: THREE.Matrix4; c: THREE.Color }[] = []
  const rocks: THREE.Matrix4[] = []
  for (let tries = 0; tries < (COUNT.bushes + COUNT.rocks) * 6 && (bushes.length < COUNT.bushes || rocks.length < COUNT.rocks); tries++) {
    const x = (rand() * 2 - 1) * (FIELD_LIMIT + 14)
    const z = (rand() * 2 - 1) * (FIELD_LIMIT + 14)
    if (blocked(x, z, 6)) continue
    const s = 0.5 + rand() * 0.9
    q.setFromAxisAngle(up, rand() * Math.PI * 2)
    const y = heightAt(x, z)
    if (rand() < 0.55 && bushes.length < COUNT.bushes && !onRidge(x, z)) {
      const c = new THREE.Color(rand() < 0.25 ? 0x8a5a2a : 0x4c6a30).offsetHSL(0, 0, (rand() - 0.5) * 0.08)
      bushes.push({ m: new THREE.Matrix4().compose(new THREE.Vector3(x, y + s * 0.3, z), q, new THREE.Vector3(s * 1.3, s * 0.8, s * 1.2)), c })
    } else if (rocks.length < COUNT.rocks) {
      rocks.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y - s * 0.25, z), q, new THREE.Vector3(s, s * 0.65, s * 1.2)))
    }
  }
  const bushMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), bushMat, bushes.length)
  bushes.forEach((p, i) => {
    bushMesh.setMatrixAt(i, p.m)
    bushMesh.setColorAt(i, p.c)
  })
  const rockMesh = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), rockMat, rocks.length)
  rocks.forEach((m, i) => rockMesh.setMatrixAt(i, m))
  rockMesh.computeBoundingSphere()
  useScannedRock(rockMesh, 'rock_09', 1.7, 0xffffff)
  for (const m of [bushMesh, rockMesh]) {
    m.castShadow = !coarse
    m.receiveShadow = true
    m.userData.onTerrain = true
    scene.add(m)
  }

  return {
    colliders,
    update(time: number) {
      wind.value = time
    },
    press(x: number, z: number, strength: number) {
      pushes.value[pushNext].set(x, z, wind.value, Math.max(0, Math.min(1, strength)))
      pushNext = (pushNext + 1) % PUSHES
    },
  }
}

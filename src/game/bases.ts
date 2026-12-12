// The four bastions' architecture and props (MASTER_PLAN 3.5). Each base gets its own stone for the
// wall ring and its own landmark and props:
//  - Fire (Ashmark): dark basalt, glowing lava channels in the courtyard, braziers with flames and
//    rising embers, a forge with a fire pit behind the base.
//  - Earth (Stoneward): massive grey granite with moss on top, low stone terraces behind the base,
//    bamboo groves that sway in the wind.
//  - Air (Galehorn): pale limestone, a five-storey pagoda behind the base, prayer flags snapping in
//    the wind, wind chimes.
//  - Water (Tidecrest): wet blue-grey stone, stone lanterns whose light is reflected on the lagoon,
//    a waterfall off a rock cliff into the lagoon with spray.
// The wall blocks keep their old places and colliders (base-plan.ts). Everything static in one base
// is merged into a few meshes (one per material) to keep draw calls low; the moving bits (flames,
// embers, flags, chimes, the waterfall) are a handful more.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { LAYOUTS, type ElementId } from './elements.ts'
import { CITY, STONE_LOOK, angleDiff, at, cityColliders, hugSpots, landmarks, wallTowerAngles } from './base-plan.ts'
import { Parts, box, place, roof, tint } from './city-geo.ts'
import { bannerCloth, drawCity, type CityParts } from './cities.ts'
import { plasterLook, roofLook, windowLook, woodLook } from './city-look.ts'
import { LAGOON, LAGOON_DRY, heightAt } from './terrain.ts'
import { STORM, WIND_GLSL } from './wind.ts'
import { weatherGlsl } from './city-weather.ts'
import { CITY_SMOKE, chimneySpots, plazaLanterns, propSpots } from './city-props.ts'
import { lanternMesh } from './road-props.ts'
import { smokeMesh, type Plume } from './smoke-visuals.ts'
import { buildCityProps } from './city-dressing.ts'

/** Look plan Step 71.2: the gate braziers (m along the wall past the opening's edge, out past the gatehouse front). */
export const GATE_FIRE = { along: 1.4, out: 0.9 }
/** Look plan Step 74.1: the Fire forge's smoke column (`smoke-visuals.ts` plume). */
export const FORGE_SMOKE = { h: 30, r: 1.3, dark: 0.6, alpha: 0.5 }
/** Look plan Step 74.4: low mist over the moat (additive, so a dim colour). */
export const MOAT_MIST = { sources: 36, count: 110, color: 0x35424a, look: { life: 9, rise: 1.4, spread: 9, size: 7, drift: 3 } }

// ---------- shared textures ----------

let stoneTex: { map: THREE.Texture; normal: THREE.Texture } | null = null
function stoneTextures(): { map: THREE.Texture; normal: THREE.Texture } {
  if (!stoneTex) {
    const loader = new THREE.TextureLoader()
    const map = loader.load('./textures/japanese_stone_wall_col.jpg')
    map.colorSpace = THREE.SRGBColorSpace
    const normal = loader.load('./textures/japanese_stone_wall_nor.jpg')
    for (const t of [map, normal]) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      t.anisotropy = 4
    }
    stoneTex = { map, normal }
  }
  return stoneTex
}

/** The element's wall stone texture; the colour comes from each part's vertex colours. */
function elementStone(id: ElementId, repeatX = 1, repeatY = 1): THREE.MeshStandardMaterial {
  const look = STONE_LOOK[id]
  const t = stoneTextures()
  const map = repeatX === 1 && repeatY === 1 ? t.map : t.map.clone()
  const normal = repeatX === 1 && repeatY === 1 ? t.normal : t.normal.clone()
  if (map !== t.map) for (const x of [map, normal]) x.repeat.set(repeatX, repeatY)
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map,
    normalMap: normal,
    roughness: look.rough,
    metalness: 0,
    vertexColors: true,
  })
  return weatherStone(mat, id)
}

/**
 * Look plan Step 71: weathering on the stone (`city-weather.ts`): grime at the footing, rain streaks, moss on
 * Earth, soot high on Fire, algae and salt on Water, Air clean. Height is the part's own y (the city floor is 0).
 */
function weatherStone(mat: THREE.MeshStandardMaterial, id: ElementId): THREE.MeshStandardMaterial {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vEbW;\nvarying float vEbH;\nvarying float vEbUp;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vEbH = position.y;
        vEbW = (modelMatrix * vec4(position, 1.0)).xyz;
        vEbUp = normalize(mat3(modelMatrix) * normal).y;`,
      )
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vEbW;
        varying float vEbH;
        varying float vEbUp;
        float ebH2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float ebN2(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(ebH2(i), ebH2(i + vec2(1.0, 0.0)), f.x), mix(ebH2(i + vec2(0.0, 1.0)), ebH2(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        ${weatherGlsl(id)}`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          float ebn = ebN2(vec2((vEbW.x + vEbW.z) * 1.3, vEbW.y * 0.12)) * 0.6 + ebN2(vEbW.xz * 0.35 + vEbW.y * 0.2) * 0.4;
          vec3 ebw = ebWeather(vEbH, vEbUp, ebn);
          diffuseColor.rgb = mix(diffuseColor.rgb, EB_MOSS, ebw.y);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.87, 0.83), ebw.z);
          diffuseColor.rgb *= 1.0 - ebw.x;
        }`,
      )
  }
  mat.customProgramCacheKey = () => `eb-wall-weather-${id}`
  return mat
}

/** One soft glow for every city part that uses it (Step 97: a fresh one per call sat in shader uniforms and was
 *  never freed, five a world build). */
let glowTex: THREE.CanvasTexture | null = null
function glowTexture(): THREE.CanvasTexture {
  if (glowTex) return glowTex
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d') as CanvasRenderingContext2D
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  grd.addColorStop(0, 'rgba(255,255,255,1)')
  grd.addColorStop(0.35, 'rgba(255,255,255,0.55)')
  grd.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grd
  g.fillRect(0, 0, 64, 64)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  glowTex = t
  return t
}

function flameTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 128
  const g = c.getContext('2d') as CanvasRenderingContext2D
  const layer = (w: number, h: number, col: string) => {
    const grd = g.createRadialGradient(32, 118, 2, 32, 118 - h * 0.5, h)
    grd.addColorStop(0, col)
    grd.addColorStop(1, 'rgba(255,80,0,0)')
    g.fillStyle = grd
    g.beginPath()
    g.moveTo(32 - w, 124)
    g.quadraticCurveTo(32 - w * 1.1, 124 - h * 0.55, 32, 124 - h)
    g.quadraticCurveTo(32 + w * 1.1, 124 - h * 0.55, 32 + w, 124)
    g.fill()
  }
  layer(26, 118, 'rgba(255,110,20,0.9)')
  layer(16, 80, 'rgba(255,200,80,0.95)')
  layer(8, 44, 'rgba(255,250,220,1)')
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function fallsTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 256
  const g = c.getContext('2d') as CanvasRenderingContext2D
  g.fillStyle = 'rgba(190,225,240,0.55)'
  g.fillRect(0, 0, 64, 256)
  for (let i = 0; i < 70; i++) {
    const x = Math.random() * 64
    const y = Math.random() * 256
    g.fillStyle = `rgba(255,255,255,${0.25 + Math.random() * 0.6})`
    g.fillRect(x, y, 1 + Math.random() * 2.5, 20 + Math.random() * 60)
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}

// ---------- particles that rise from points (embers, spray) ----------

export function risers(
  key: string,
  sources: THREE.Vector3[],
  count: number,
  color: number,
  opts: { life: number; rise: number; spread: number; size: number; drift: number },
  wind: { value: number },
): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(1, 1)
  const inst = new THREE.InstancedBufferGeometry()
  inst.index = geo.index
  inst.setAttribute('position', geo.getAttribute('position'))
  inst.setAttribute('uv', geo.getAttribute('uv'))
  const seeds = new Float32Array(count * 4)
  const src = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 4; k++) seeds[i * 4 + k] = Math.random()
    const s = sources[i % sources.length]
    src[i * 3] = s.x
    src[i * 3 + 1] = s.y
    src[i * 3 + 2] = s.z
  }
  inst.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4))
  inst.setAttribute('aSrc', new THREE.InstancedBufferAttribute(src, 3))
  inst.instanceCount = count
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: wind, uStorm: STORM, uMap: { value: glowTexture() }, uColor: { value: new THREE.Color(color) } },
    vertexShader: `
      uniform float uTime;
      attribute vec4 aSeed;
      attribute vec3 aSrc;
      varying vec2 vUv;
      varying float vA;
      ${WIND_GLSL}
      void main() {
        float life = ${opts.life.toFixed(2)} * (0.7 + aSeed.w * 0.6);
        float ph = fract(uTime / life + aSeed.x);
        float g = ebGust(aSrc.xz, uTime);
        vec3 p = aSrc;
        p.xz += (aSeed.yz - 0.5) * ${opts.spread.toFixed(2)};
        p.y += ph * ${opts.rise.toFixed(2)} * (0.6 + aSeed.y * 0.8);
        p.xz += EB_WIND_DIR * ph * ${opts.drift.toFixed(2)} * (0.5 + g);
        p.x += sin(uTime * 3.0 + aSeed.z * 20.0) * 0.12 * ph;
        vA = smoothstep(0.0, 0.08, ph) * (1.0 - smoothstep(0.55, 1.0, ph));
        float s = ${opts.size.toFixed(3)} * (0.6 + aSeed.z * 0.8) * (1.0 - ph * 0.5);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        mv.xy += position.xy * s;
        vUv = uv;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform vec3 uColor;
      varying vec2 vUv;
      varying float vA;
      void main() {
        float a = texture2D(uMap, vUv).a * vA;
        gl_FragColor = vec4(uColor * a, a);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
  mat.customProgramCacheKey = () => `eb-risers-${key}`
  const m = new THREE.Mesh(inst, mat)
  m.frustumCulled = false
  m.userData.onTerrain = true
  m.userData.noAO = true
  return m
}

// ---------- the bases ----------

export interface BaseDecor {
  colliders: { x: number; z: number; r: number }[]
  update(time: number, cam: { x: number; y: number; z: number }): void
  /** Look plan Step 14.3: soft halos round every brazier flame, for Low (which has no bloom). */
  setHalos(on: boolean): void
}

/** Look plan Step 14.3: Low's stand-in for bloom: a soft additive halo round each brazier flame. */
/** Look plan Step 30.1: city banners ripple and sway with the world wind (vertex shader; the top edge stays pinned). */
export const BANNER_WAVE = {
  /** ripple across the cloth (m at the hem), and how much a gust adds */
  ripple: 0.06, gustRipple: 0.08,
  /** sideways swing at the hem (m) in calm air and added by a gust */
  sway: 0.08, gustSway: 0.22,
  /** ripple speed and waves down the cloth */
  speed: 2.4, waves: 2.2,
}

export const HALO = { size: 2.4, alpha: 0.32, color: 0xff9a40, lift: 0.7 }

/** Build every bastion city into the scene (MASTER_PLAN 8.2). Static meshes sit at y = 0 at the base
 *  centre (world.ts lifts them onto the plateau); moving ones are placed at their world height. */
export function buildBases(scene: THREE.Scene): BaseDecor {
  const colliders: { x: number; z: number; r: number }[] = []
  const wind = { value: 0 }
  const flameSpots: { x: number; y: number; z: number; s: number; phase: number }[] = []
  const lavaMats: THREE.Material[] = []
  const chimes: { obj: THREE.Object3D; phase: number }[] = []
  const falls: THREE.Texture[] = []
  const glow = glowTexture()
  const flameMat = new THREE.MeshBasicMaterial({
    map: flameTexture(),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  })

  // Look plan Step 74: plaza lanterns and smoke plumes, gathered over the four cities
  const plazaSpots: { x: number; y: number; z: number; yaw: number }[] = []
  const plumes: Plume[] = []
  for (const id of ['earth', 'fire', 'air', 'water'] as ElementId[]) {
    const lay = LAYOUTS[id]
    const look = STONE_LOOK[id]
    const groundY = heightAt(lay.x, lay.z)
    for (const p of plazaLanterns(lay.yaw)) plazaSpots.push({ x: lay.x + p.x, y: groundY, z: lay.z + p.z, yaw: p.yaw })
    const sm = CITY_SMOKE[id]
    for (const c of chimneySpots(id, lay.yaw)) plumes.push({ x: lay.x + c.x, y: groundY + c.y, z: lay.z + c.z, h: sm.h, r: sm.r, dark: 0.15, alpha: sm.alpha })
    const root = new THREE.Group()
    root.position.set(lay.x, 0, lay.z)
    scene.add(root)
    const P: CityParts = {
      stone: new Parts(),
      plaster: new Parts(),
      roof: new Parts(),
      trim: new Parts(),
      glow: new Parts(),
      metal: new Parts(),
      ice: new Parts(),
      lava: new Parts(),
      water: new Parts(),
      cloth: new Parts(),
    }
    const stone = P.stone
    const dark = P.metal

    // --- the walled city: wall ring, towers, gatehouse, houses, palace, avenue (cities.ts) ---
    const extras = drawCity(id, lay.yaw, P)
    for (const c of cityColliders(id, lay.yaw)) {
      // landmarks add their own colliders below
      if (landmarks(id, lay.yaw).some((l) => l.colliders.some((lc) => lc.x === c.x && lc.z === c.z))) continue
      colliders.push({ x: lay.x + c.x, z: lay.z + c.z, r: c.r })
    }
    for (const fl of extras.flames) flameSpots.push({ x: lay.x + fl.x, y: groundY + fl.y, z: lay.z + fl.z, s: fl.s, phase: fl.x * 0.7 + fl.z })
    // Look plan Step 71.2: a lit brazier either side of the gate, out in front of the gatehouse towers
    for (const side of [-1, 1]) {
      const along = side * (CITY.gateHalf + GATE_FIRE.along)
      const out = CITY.wallR + (CITY.wallThick + 2.6) / 2 + GATE_FIRE.out
      const bx = Math.sin(lay.yaw) * out + Math.cos(lay.yaw) * along
      const bz = Math.cos(lay.yaw) * out - Math.sin(lay.yaw) * along
      stone.add(tint(place(box(1.0, 0.3, 1.0), bx, 0.15, bz, lay.yaw), look.cap))
      stone.add(tint(place(new THREE.CylinderGeometry(0.24, 0.32, 1.3, 8), bx, 0.95, bz), look.color))
      P.metal.add(tint(place(new THREE.CylinderGeometry(0.62, 0.34, 0.4, 10), bx, 1.78, bz), 0x3a2a22))
      P.metal.add(tint(place(new THREE.CylinderGeometry(0.55, 0.55, 0.06, 10), bx, 1.96, bz), 0x200d06))
      flameSpots.push({ x: lay.x + bx, y: groundY + 1.94, z: lay.z + bz, s: 1.25, phase: side * 2.1 + lay.yaw })
    }

    const fwd = lay.yaw

    if (id === 'fire') {
      // lava channels across the core plaza, avoiding the line from the gate to the core
      for (const da of [Math.PI / 4, -Math.PI / 4, (3 * Math.PI) / 4, (-3 * Math.PI) / 4]) {
        const a = fwd + da
        const mid = at(a, 6.3)
        const ch = box(0.42, 0.04, 7.4, 1)
        ch.rotateY(a)
        ch.translate(mid.x, 0.08, mid.z)
        P.lava.add(tint(ch, 0xffffff))
        for (const side of [-1, 1]) {
          const e = box(0.18, 0.12, 7.6)
          e.translate(side * 0.3, 0, 0)
          e.rotateY(a)
          e.translate(mid.x, 0.06, mid.z)
          dark.add(tint(e, 0x231c1b))
        }
      }
      // braziers along the inside of the wall, with flames and embers
      for (const s of hugSpots(lay.yaw).filter((_, i) => i % 2 === 0)) {
        stone.add(tint(place(new THREE.CylinderGeometry(0.22, 0.3, 0.9, 8), s.x, 0.45, s.z), 0x2c2524))
        dark.add(tint(place(new THREE.CylinderGeometry(0.5, 0.28, 0.32, 10), s.x, 1.05, s.z), 0x3a2a22))
        dark.add(tint(place(new THREE.CylinderGeometry(0.44, 0.44, 0.06, 10), s.x, 1.2, s.z), 0x200d06))
        flameSpots.push({ x: lay.x + s.x, y: groundY + 1.18, z: lay.z + s.z, s: 1, phase: s.a * 5 })
      }
      // the forge: a squat basalt kiln with a glowing mouth and a chimney
      for (const l of landmarks(id, lay.yaw)) {
        const g1 = box(4.6, 2.4, 3.2)
        g1.rotateY(l.a)
        g1.translate(l.x, 1.2, l.z)
        stone.add(tint(g1, look.color))
        const ch = box(1.1, 3.4, 1.1)
        ch.translate(0, 4.1, 0.6)
        ch.rotateY(l.a)
        ch.translate(l.x, 0, l.z)
        stone.add(tint(ch, look.cap))
        const mouth = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.0), new THREE.MeshBasicMaterial({ color: 0xff7a22 }))
        const mo = at(l.a, -1.62)
        mouth.position.set(lay.x + l.x + mo.x, groundY + 0.7, lay.z + l.z + mo.z)
        mouth.rotation.y = l.a + Math.PI
        mouth.userData.onTerrain = true
        scene.add(mouth)
        flameSpots.push({ x: lay.x + l.x + Math.sin(l.a) * 0.6, y: groundY + 5.8, z: lay.z + l.z + Math.cos(l.a) * 0.6, s: 0.8, phase: 2 })
        // Step 74.1: the forge's smoke, dark and tall
        plumes.push({ x: lay.x + l.x + Math.sin(l.a) * 0.6, y: groundY + 6.4, z: lay.z + l.z + Math.cos(l.a) * 0.6, h: FORGE_SMOKE.h, r: FORGE_SMOKE.r, dark: FORGE_SMOKE.dark, alpha: FORGE_SMOKE.alpha })
        for (const c of l.colliders) colliders.push({ x: lay.x + c.x, z: lay.z + c.z, r: c.r })
      }
      // embers rise from every flame in the city
      const emberSrc = flameSpots.filter((f) => Math.hypot(f.x - lay.x, f.z - lay.z) < CITY.wallR + 4).map((f) => new THREE.Vector3(f.x, f.y + 0.4, f.z))
      scene.add(risers('embers', emberSrc, 260, 0xff7a2a, { life: 2.6, rise: 4.5, spread: 0.6, size: 0.09, drift: 1.6 }, wind))
    }

    if (id === 'earth') {
      // bamboo gardens beside the palace
      const bamboo = new Parts()
      for (const l of landmarks(id, lay.yaw)) {
        // a low stone kerb round each grove
        const kerb = new THREE.TorusGeometry(2.6, 0.22, 4, 18)
        kerb.rotateX(Math.PI / 2)
        stone.add(tint(place(kerb, l.x, 0.12, l.z), look.cap, { color: 0x4f6b2c, y: 0.1, k: 0.6 }))
        for (let k = 0; k < 16; k++) {
          const a = (k / 16) * Math.PI * 2 + k
          const rr = 0.25 + ((k * 0.37) % 1) * 1.05
          const h = 6 + ((k * 0.61) % 1) * 3.5
          const cx = l.x + Math.sin(a) * rr
          const cz = l.z + Math.cos(a) * rr
          const stem = new THREE.CylinderGeometry(0.06, 0.08, h, 6, 6)
          stem.translate(0, h / 2, 0)
          // node rings: darken every sixth of the height
          const col = k % 3 === 0 ? 0x8aa04a : 0x5f8a36
          tint(stem, col)
          const cc = stem.getAttribute('color') as THREE.BufferAttribute
          const pp = stem.getAttribute('position') as THREE.BufferAttribute
          for (let i = 0; i < pp.count; i++) {
            const f = (pp.getY(i) / h) * 6
            if (Math.abs(f - Math.round(f)) < 0.02) cc.setXYZ(i, cc.getX(i) * 0.6, cc.getY(i) * 0.6, cc.getZ(i) * 0.5)
          }
          stem.translate(cx, 0, cz)
          bamboo.add(stem)
          // narrow leaves in sprays near the top
          for (let j = 0; j < 7; j++) {
            const leaf = new THREE.ConeGeometry(0.07, 0.75, 3)
            leaf.rotateZ(Math.PI / 2 + 0.35 + (j % 3) * 0.15)
            leaf.translate(0.38, 0, 0)
            leaf.rotateY(a + j * 0.9)
            leaf.translate(cx, h * (0.62 + (j / 7) * 0.36), cz)
            bamboo.add(tint(leaf, j % 2 ? 0x5d8a34 : 0x6f9c3e))
          }
        }
        for (const c of l.colliders) colliders.push({ x: lay.x + c.x, z: lay.z + c.z, r: c.r })
      }
      const bamMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, flatShading: true })
      bamMat.onBeforeCompile = (sh) => {
        sh.uniforms.uWind = wind
        sh.uniforms.uStorm = STORM
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', `#include <common>\nuniform float uWind;\n${WIND_GLSL}`)
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
            vec3 bw = (modelMatrix * vec4(transformed, 1.0)).xyz;
            float bg = ebGust(bw.xz, uWind);
            float up = max(0.0, transformed.y) / 9.0;
            float sw = (0.18 + bg * 0.55) * up * up + sin(uWind * 1.7 + bw.x * 0.5 + bw.z * 0.3) * 0.08 * up;
            transformed.xz += EB_WIND_DIR * sw * 1.6;`,
          )
      }
      bamMat.customProgramCacheKey = () => 'eb-bamboo'
      const bm = bamboo.mesh(bamMat)
      if (bm) root.add(bm)
    }

    if (id === 'air') {
      for (const l of landmarks(id, lay.yaw)) {
        // the old five-storey pagoda on a stone plinth
        stone.add(tint(place(box(6.4, 0.6, 6.4), l.x, 0.3, l.z, l.a), look.color))
        stone.add(tint(place(box(5.4, 0.5, 5.4), l.x, 0.85, l.z, l.a), look.color))
        let y = 1.1
        for (let k = 0; k < 5; k++) {
          const w = 3.6 - k * 0.42
          const h = 1.7 - k * 0.12
          P.plaster.add(tint(place(box(w, h, w), l.x, y + h / 2, l.z, l.a), k % 2 ? 0xa8362a : 0xb8402e))
          y += h
          const rf = roof(w * 0.95 + 0.9, 0.75)
          rf.rotateY(l.a)
          rf.translate(l.x, y - 0.12, l.z)
          P.roof.add(tint(rf, 0x3a3f46))
          y += 0.35
        }
        const spire = new THREE.CylinderGeometry(0.05, 0.12, 2.6, 6)
        dark.add(tint(place(spire, l.x, y + 1.3, l.z), 0xb08d3a))
        for (let k = 0; k < 6; k++) dark.add(tint(place(new THREE.TorusGeometry(0.22 - k * 0.02, 0.04, 4, 10).rotateX(Math.PI / 2), l.x, y + 0.4 + k * 0.3, l.z), 0xb08d3a))
        for (const c of l.colliders) colliders.push({ x: lay.x + c.x, z: lay.z + c.z, r: c.r })
        // prayer flags: strings from the pagoda top out to the two nearest wall towers
        const top = new THREE.Vector3(lay.x + l.x, groundY + y + 0.5, lay.z + l.z)
        const near = wallTowerAngles(lay.yaw)
          .map((ta) => ({ ta, d: Math.abs(angleDiff(ta, l.a)) }))
          .sort((p, q) => p.d - q.d)
          .slice(0, 2)
        const flagPts: { p: THREE.Vector3; d: THREE.Vector3 }[] = []
        const lines: number[] = []
        for (const e of near) {
          const ep = at(e.ta, CITY.wallR - 1.5)
          const end = new THREE.Vector3(lay.x + ep.x, groundY + CITY.wallH.air + 1.5, lay.z + ep.z)
          const n = 22
          let prev = top
          for (let i = 1; i <= n; i++) {
            const t = i / n
            const p = top.clone().lerp(end, t)
            p.y -= Math.sin(t * Math.PI) * 1.6
            lines.push(prev.x, prev.y, prev.z, p.x, p.y, p.z)
            if (i < n) flagPts.push({ p, d: end.clone().sub(top).setY(0).normalize() })
            prev = p
          }
        }
        const lineGeo = new THREE.BufferGeometry()
        lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3))
        const ln = new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({ color: 0x5a4a3a }))
        ln.userData.onTerrain = true
        scene.add(ln)
        const flagGeo = new THREE.PlaneGeometry(0.42, 0.55, 4, 1)
        flagGeo.translate(0, -0.3, 0)
        const flagMat = new THREE.MeshStandardMaterial({ vertexColors: false, side: THREE.DoubleSide, roughness: 0.8 })
        flagMat.onBeforeCompile = (sh) => {
          sh.uniforms.uWind = wind
          sh.uniforms.uStorm = STORM
          sh.vertexShader = sh.vertexShader
            .replace('#include <common>', `#include <common>\nuniform float uWind;\n${WIND_GLSL}`)
            .replace(
              '#include <begin_vertex>',
              `#include <begin_vertex>
              vec4 fw = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
              float fg = ebGust(fw.xz, uWind);
              float hang = clamp(-position.y / 0.6, 0.0, 1.0);
              // flags snap: a fast ripple plus being blown out sideways in a gust
              float flap = sin(uWind * (9.0 + fg * 7.0) + fw.x * 2.1 + fw.z * 1.7 + position.x * 9.0) * (0.06 + fg * 0.12);
              transformed.z += flap * hang + (0.15 + fg * 0.35) * hang;
              transformed.y += (0.12 + fg * 0.2) * hang * hang;`,
            )
        }
        flagMat.customProgramCacheKey = () => 'eb-prayer-flags'
        const flags = new THREE.InstancedMesh(flagGeo, flagMat, flagPts.length)
        const colors = [0x2f6fd0, 0xf2f2ee, 0xd23a2c, 0x2f9a48, 0xf0c63a]
        const m = new THREE.Matrix4()
        const q = new THREE.Quaternion()
        const up = new THREE.Vector3(0, 1, 0)
        const c = new THREE.Color()
        flagPts.forEach((fp, i) => {
          q.setFromAxisAngle(up, Math.atan2(fp.d.x, fp.d.z) - Math.PI / 2)
          m.compose(fp.p, q, new THREE.Vector3(1, 1, 1))
          flags.setMatrixAt(i, m)
          flags.setColorAt(i, c.setHex(colors[i % colors.length]))
        })
        flags.userData.onTerrain = true
        flags.frustumCulled = false
        flags.castShadow = true
        scene.add(flags)
        // wind chimes under the lowest eaves' corners
        const chimeMat = new THREE.MeshStandardMaterial({ color: 0xc9a65a, metalness: 0.8, roughness: 0.3 })
        for (let k = 0; k < 4; k++) {
          const ca = l.a + Math.PI / 4 + (k * Math.PI) / 2
          const cr = (3.6 * 0.95 + 0.9) * 0.95
          const tubes: THREE.BufferGeometry[] = []
          for (let j = 0; j < 5; j++) {
            const len = 0.35 + j * 0.07
            tubes.push(new THREE.CylinderGeometry(0.018, 0.018, len, 5).translate(Math.cos(j * 1.26) * 0.09, -0.15 - len / 2, Math.sin(j * 1.26) * 0.09))
          }
          const chime = new THREE.Mesh(mergeGeometries(tubes) as THREE.BufferGeometry, chimeMat)
          chime.position.set(lay.x + l.x + Math.sin(ca) * cr, groundY + 1.1 + 1.7 + 0.2, lay.z + l.z + Math.cos(ca) * cr)
          chime.userData.onTerrain = true
          scene.add(chime)
          chimes.push({ obj: chime, phase: k * 1.3 })
        }
      }
    }

    if (id === 'water') {
      // stone lanterns (toro) along the inside of the wall
      for (const s of hugSpots(lay.yaw).filter((_, i) => i % 2 === 1)) {
        stone.add(tint(place(box(0.6, 0.18, 0.6), s.x, 0.09, s.z, s.a), look.cap))
        stone.add(tint(place(new THREE.CylinderGeometry(0.13, 0.16, 0.9, 6), s.x, 0.63, s.z), look.color))
        stone.add(tint(place(box(0.55, 0.12, 0.55), s.x, 1.14, s.z, s.a), look.cap))
        const rf = roof(0.62, 0.32, 0.05)
        rf.rotateY(s.a)
        rf.translate(s.x, 1.62, s.z)
        stone.add(tint(rf, look.cap))
        P.glow.add(tint(place(new THREE.BoxGeometry(0.36, 0.36, 0.36), s.x, 1.38, s.z, s.a), 0xffc677))
      }
      // the waterfall: a rock cliff behind the city, water pouring off it into the moat
      const spray: THREE.Vector3[] = []
      for (const l of landmarks(id, lay.yaw)) {
        const R = Math.hypot(l.x, l.z)
        for (let k = 0; k < 9; k++) {
          const off = (k - 4) * 1.35
          const p = at(l.a + off / R, R + 1.2 + (k % 2) * 0.8)
          const r = new THREE.DodecahedronGeometry(1.7 + (k % 3) * 0.45, 0)
          r.scale(1, 2.8 + (4 - Math.abs(k - 4)) * 0.55, 1)
          stone.add(tint(place(r, p.x, 2.6, p.z, k * 1.7), 0x5b6a70, { color: 0x3f5a35, y: 3.5, k: 0.5 }))
        }
        const ftex = fallsTexture()
        falls.push(ftex)
        const sheet = new THREE.Mesh(
          new THREE.PlaneGeometry(3.2, 8.4, 1, 8),
          new THREE.MeshBasicMaterial({ map: ftex, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
        )
        const fp = at(l.a, R - 0.6)
        sheet.position.set(lay.x + fp.x, groundY + 4.1, lay.z + fp.z)
        sheet.rotation.y = l.a
        // lean the bottom out a little, like water leaving a lip
        const sp = sheet.geometry.getAttribute('position') as THREE.BufferAttribute
        for (let i = 0; i < sp.count; i++) sp.setZ(i, -Math.pow((4.2 - sp.getY(i)) / 8.4, 2) * 1.2)
        sheet.geometry.computeVertexNormals()
        sheet.userData.onTerrain = true
        sheet.userData.noAO = true
        scene.add(sheet)
        const foam = new THREE.Mesh(
          new THREE.CircleGeometry(2.6, 16),
          new THREE.MeshBasicMaterial({ map: glow, color: 0xe8f6ff, transparent: true, depthWrite: false, opacity: 0.8 }),
        )
        foam.rotation.x = -Math.PI / 2
        const bp = at(l.a, R - 1.8)
        foam.position.set(lay.x + bp.x, groundY + 0.09, lay.z + bp.z)
        foam.userData.onTerrain = true
        foam.userData.noAO = true
        scene.add(foam)
        for (let k = 0; k < 5; k++) spray.push(new THREE.Vector3(lay.x + bp.x + (k - 2) * 0.5, groundY + 0.2, lay.z + bp.z))
        for (const c of l.colliders) colliders.push({ x: lay.x + c.x, z: lay.z + c.z, r: c.r })
      }
      scene.add(risers('spray', spray, 110, 0x9fc6d8, { life: 1.8, rise: 2.8, spread: 2.0, size: 0.6, drift: 0.8 }, wind))
    }

    // --- one mesh per material for the whole city ---
    const lavaMat = new THREE.MeshBasicMaterial({ color: 0xff6a1a, vertexColors: true })
    lavaMats.push(lavaMat)
    const cloth = bannerCloth(id)
    const mats: [Parts, THREE.Material, boolean][] = [
      [P.stone, elementStone(id), true],
      [P.plaster, plasterLook(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: id === 'water' ? 0.55 : 0.88 })), true],
      [P.roof, roofLook(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.12, side: THREE.DoubleSide })), true],
      [P.trim, woodLook(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 })), true],
      [P.glow, windowLook(new THREE.MeshBasicMaterial({ vertexColors: true })), false],
      [P.metal, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.85 }), true],
      [
        P.ice,
        new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.14, metalness: 0.05, emissive: 0x16344a, emissiveIntensity: 0.35 }),
        true,
      ],
      [P.lava, lavaMat, false],
      [P.water, new THREE.MeshStandardMaterial({ color: 0x2f86b8, vertexColors: true, roughness: 0.05, metalness: 0.25 }), false],
      [P.cloth, bannerWave(new THREE.MeshStandardMaterial({ map: cloth, roughness: 0.85, side: THREE.DoubleSide }), wind), true],
    ]
    for (const [parts, mat, shadow] of mats) {
      const m = parts.mesh(mat, shadow)
      if (!m) continue
      if (!shadow) m.receiveShadow = false
      root.add(m)
    }
  }

  // Step 74.5: the plaza lanterns (glow at dusk); Steps 74.1 / 77.2: forge and kitchen smoke, one mesh
  if (plazaSpots.length) lanternMesh(scene, plazaSpots)
  const smoke = smokeMesh(plumes)
  if (smoke) {
    smoke.userData.onTerrain = true
    smoke.userData.noAO = true
    scene.add(smoke)
  }
  // Step 74.4: mist drifting low over Tidecrest's moat
  if (LAGOON.r > 0) {
    const mistSrc: THREE.Vector3[] = []
    const wy = heightAt(LAGOON.x + LAGOON.r - 4, LAGOON.z)
    for (let k = 0; k < MOAT_MIST.sources; k++) {
      const a = (k / MOAT_MIST.sources) * Math.PI * 2
      const r = (LAGOON.r + LAGOON_DRY.r) / 2
      mistSrc.push(new THREE.Vector3(LAGOON.x + Math.sin(a) * r, wy + 0.4, LAGOON.z + Math.cos(a) * r))
    }
    scene.add(risers('moat-mist', mistSrc, MOAT_MIST.count, MOAT_MIST.color, MOAT_MIST.look, wind))
  }

  // Look plan Step 73: barrels, carts, stalls, racks, washing and scaffolding in each city (no colliders)
  buildCityProps(
    scene,
    (['earth', 'fire', 'air', 'water'] as ElementId[]).map((id) => ({ id, x: LAYOUTS[id].x, y: heightAt(LAYOUTS[id].x, LAYOUTS[id].z), z: LAYOUTS[id].z, spots: propSpots(id, LAYOUTS[id].yaw) })),
  )

  // every brazier flame in one instanced mesh (two crossed quads each), flickered on the CPU
  const q1 = new THREE.PlaneGeometry(0.85, 1.4)
  const q2 = new THREE.PlaneGeometry(0.85, 1.4).rotateY(Math.PI / 2)
  const fg = mergeGeometries([q1, q2]) as THREE.BufferGeometry
  fg.translate(0, 0.62, 0)
  const flames = new THREE.InstancedMesh(fg, flameMat, Math.max(1, flameSpots.length))
  flames.count = flameSpots.length
  flames.userData.onTerrain = true
  flames.userData.noAO = true
  flames.frustumCulled = false
  scene.add(flames)
  const fm = new THREE.Matrix4()
  const fq = new THREE.Quaternion()
  const fs = new THREE.Vector3()
  const fp = new THREE.Vector3()
  const yAxis = new THREE.Vector3(0, 1, 0)
  // Low's halos: always in the scene (drawn count 0 on other tiers), so the tier change compiles nothing
  const halos = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(HALO.size, HALO.size),
    new THREE.MeshBasicMaterial({ map: glow, color: HALO.color, transparent: true, opacity: HALO.alpha, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: true }),
    Math.max(1, flameSpots.length),
  )
  halos.count = 0
  halos.userData.onTerrain = true
  halos.userData.noAO = true
  halos.frustumCulled = false
  halos.renderOrder = 2
  scene.add(halos)
  let halosOn = false
  const eye = new THREE.Vector3()
  const up = new THREE.Vector3(0, 1, 0)

  return {
    colliders,
    setHalos(on: boolean) {
      halosOn = on
      halos.count = on ? flameSpots.length : 0
    },
    update(time: number, cam: { x: number; y: number; z: number }) {
      wind.value = time
      for (let i = 0; i < flameSpots.length; i++) {
        const f = flameSpots[i]
        const k = 0.85 + Math.sin(time * 11 + f.phase) * 0.08 + Math.sin(time * 17.3 + f.phase * 2) * 0.06
        fs.set((1 + Math.sin(time * 7 + f.phase) * 0.06) * f.s, k * f.s, f.s)
        fq.setFromAxisAngle(yAxis, time * 0.3 + f.phase)
        fp.set(f.x, f.y, f.z)
        flames.setMatrixAt(i, fm.compose(fp, fq, fs))
      }
      flames.instanceMatrix.needsUpdate = true
      if (halosOn) {
        eye.set(cam.x, cam.y, cam.z)
        for (let i = 0; i < flameSpots.length; i++) {
          const f = flameSpots[i]
          const k = (0.9 + Math.sin(time * 9 + f.phase) * 0.06) * f.s
          fp.set(f.x, f.y + HALO.lift * f.s, f.z)
          fm.lookAt(fp, eye, up)
          fm.scale(fs.set(k, k, k))
          fm.setPosition(fp)
          halos.setMatrixAt(i, fm)
        }
        halos.instanceMatrix.needsUpdate = true
      }
      for (const m of lavaMats) (m as THREE.MeshBasicMaterial).color.setRGB(1, 0.42 + Math.sin(time * 2.1) * 0.08, 0.1)
      for (const c of chimes) {
        c.obj.rotation.z = Math.sin(time * 2.3 + c.phase) * 0.18
        c.obj.rotation.x = Math.sin(time * 1.7 + c.phase * 1.3) * 0.12
      }
      for (const t of falls) t.offset.y = (time * 1.4) % 1
      void cam
    },
  }
}

/** City banners move in the wind: a ripple running down the cloth and a sideways swing, both growing towards the hem. */
function bannerWave(mat: THREE.MeshStandardMaterial, wind: { value: number }): THREE.MeshStandardMaterial {
  const B = BANNER_WAVE
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = wind
    sh.uniforms.uStorm = STORM
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uWind;\n${WIND_GLSL}`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          float hang = 1.0 - uv.y;
          float bg = ebGust(position.xz, uWind);
          float ph = uWind * ${B.speed.toFixed(3)} + position.x * 0.37 + position.z * 0.29;
          float rip = sin(ph * 3.0 - hang * ${(B.waves * 6.2832).toFixed(3)} + uv.x * 2.4) * (${B.ripple.toFixed(3)} + bg * ${B.gustRipple.toFixed(3)});
          vec3 side = normalize(cross(objectNormal, vec3(0.0, 1.0, 0.0)) + 1e-4);
          float sw = (sin(ph) * ${B.sway.toFixed(3)} + bg * ${B.gustSway.toFixed(3)}) * hang * hang;
          transformed += objectNormal * rip * hang + side * sw;
        }`,
      )
  }
  mat.customProgramCacheKey = () => 'eb-city-banner'
  return mat
}

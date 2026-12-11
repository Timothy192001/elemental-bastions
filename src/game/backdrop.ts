// The view past a map's edge (MASTER_PLAN 8.8), for maps whose MapDef has a `backdrop`: land rolling
// out to the horizon with a mountain range, and for 'earth-capital' a great walled Earth city on a hill
// past the north rim: three rings of granite walls stepping up the hill, towers and a gatehouse under
// green roofs, the city's houses packed between the rings and a palace at the top.
// Nothing here can be reached or hit: it is scenery, merged into a handful of meshes, no shadows.
// Its own haze: the scene fog is tuned for the field (gone by 250 m), so these materials stretch the
// fog distance past 150 m and cap the far haze, so the city stays in view, pale and blue-grey.
import * as THREE from 'three'
import { Parts, box, roof, tint } from './city-geo.ts'
import { WORLD_HALF } from './elements.ts'
import { heightAt } from './terrain.ts'

export interface Backdrop {
  kind: 'earth-capital'
  x: number
  z: number
}

/** How far the camera must see for a backdrop (game.ts sets camera.far from it). */
export const BACKDROP_FAR = 1500

// ---------- the capital's shape (metres, its own frame: centre at 0, 0, -z faces the field) ----------

const CAP = {
  // ground of each tier, above the plain, and the radius where the tier starts
  tiers: [
    { r: 150, ground: 22, wall: 24 },
    { r: 96, ground: 46, wall: 20 },
    { r: 52, ground: 70, wall: 16 },
  ],
  hill: 10, // the hill's height at the foot of the outer wall
  top: 82, // the palace terrace
  towerEvery: 40, // metres of wall between towers (outer ring)
  avenue: 9, // half width of the avenue kept clear of houses, from the gate to the palace
}

// ---------- noise ----------

function hash2(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453
  return s - Math.floor(s)
}

function noise(x: number, z: number): number {
  const ix = Math.floor(x)
  const iz = Math.floor(z)
  const fx = x - ix
  const fz = z - iz
  const ux = fx * fx * (3 - 2 * fx)
  const uz = fz * fz * (3 - 2 * fz)
  const a = hash2(ix, iz)
  const b = hash2(ix + 1, iz)
  const c = hash2(ix, iz + 1)
  const d = hash2(ix + 1, iz + 1)
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz
}

function fbm(x: number, z: number, oct: number): number {
  let sum = 0
  let amp = 0.5
  let f = 1
  for (let i = 0; i < oct; i++) {
    sum += amp * noise(x * f, z * f)
    f *= 2.03
    amp *= 0.5
  }
  return sum
}

function smooth(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** The capital's ground (above the plain) at distance d from its centre, or -1 outside its hill. */
function cityGround(d: number): number {
  if (d < CAP.tiers[2].r - 8 && d < 30) return CAP.top
  for (let i = CAP.tiers.length - 1; i >= 0; i--) if (d < CAP.tiers[i].r) return CAP.tiers[i].ground
  return -1
}

/** Height of the land outside the field square. */
function farHeight(x: number, z: number, bd: Backdrop | null): number {
  const wh = WORLD_HALF
  const s = Math.max(Math.abs(x), Math.abs(z)) - wh
  const cx = Math.max(-wh, Math.min(wh, x))
  const cz = Math.max(-wh, Math.min(wh, z))
  const edge = heightAt(cx * 0.999, cz * 0.999)
  // just outside the rim the land drops back to a rolling plain, then hills
  const plain = 7 + (fbm(x / 140, z / 140, 4) - 0.5) * 22 * smooth(40, 260, s)
  let h = edge + (plain - edge) * smooth(0, 70, s)
  // a ring of far hills and mountains, highest behind the capital
  const r = Math.hypot(x, z)
  const ridged = 1 - Math.abs(fbm(x / 420 + 7.3, z / 420 - 3.1, 4) * 2 - 1)
  h += smooth(560, 1050, r) * (30 + ridged * ridged * 130)
  // realism Stage 4: sharp crests and gullies on the mountains (a finer ridged layer, strongest on the big ridges)
  // (domain-warped so the peaks are uneven, scaled by a slow noise so some stretches stay rounded)
  const wx = x / 230 + 2.1 + fbm(x / 500, z / 500, 2) * 1.6
  const wz = z / 230 - 5.7 + fbm(x / 500 + 9, z / 500 - 4, 2) * 1.6
  const crest = 1 - Math.abs(fbm(wx, wz, 3) * 2 - 1)
  h += smooth(600, 1000, r) * crest * crest * (4 + ridged * 30) * fbm(x / 700 + 3, z / 700, 2) * 1.6 * FAR_LAND.crest
  if (bd) {
    const behind = smooth(bd.z + 260, bd.z + 620, z) * (1 - smooth(450, 900, Math.abs(x - bd.x)))
    h += behind * (50 + ridged * ridged * 190)
    // the capital's hill
    const d = Math.hypot(x - bd.x, z - bd.z)
    const g = cityGround(d)
    if (g >= 0) h = Math.max(h, g)
    else h = Math.max(h, CAP.hill - (d - 150) * 0.12 + (fbm(x / 40, z / 40, 3) - 0.5) * 4 * smooth(150, 190, d))
  }
  return h
}

// ---------- materials with the stretched haze ----------

const FOG_FROM = 'float fogDist = length( fogRel );'
const FOG_MIX = 'gl_FragColor.rgb = mix( gl_FragColor.rgb, distCol, fogFar01 );'

/** The far haze patch on a shader (exported for real-backdrop.ts, realism Stage 2: hook only). */
export function farHazeShader(sh: { fragmentShader: string }): void {
  const chunk = THREE.ShaderChunk.fog_fragment
    .replace(FOG_FROM, 'float fogDist = length( fogRel ); fogDist = min( fogDist, 120.0 ) + max( fogDist - 120.0, 0.0 ) * 0.12;')
    .replace(FOG_MIX, 'gl_FragColor.rgb = mix( gl_FragColor.rgb, distCol, min( fogFar01, 0.5 ) );')
  sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', chunk)
}

function farHaze<T extends THREE.Material>(m: T): T {
  m.onBeforeCompile = farHazeShader
  m.customProgramCacheKey = () => 'eb-far-haze'
  return m
}

/** True when the atmosphere chunk still has the lines the haze patch rewrites (checked once). */
function hazeChunkOk(): boolean {
  const c = THREE.ShaderChunk.fog_fragment
  return c.includes(FOG_FROM) && c.includes(FOG_MIX)
}

// ---------- the far land ----------

/** The far land's mesh (realism Stage 4 raised the detail in the mountain band: was 96 a side, rings x1.12 and no
 *  crest layer, snow from 205 m: 52k triangles then, 64k now; one draw call, no shadows). */
export const FAR_LAND = { perSide: 112, ringStep: 1.085, crest: 1, snow: 220 }

function farLand(bd: Backdrop | null): THREE.BufferGeometry {
  const wh = WORLD_HALF
  const perSide = FAR_LAND.perSide
  const rings: number[] = []
  for (let s = -2; s < 470; s += 8) rings.push(s)
  for (let s = 470; s < 1350; s *= FAR_LAND.ringStep) rings.push(s)
  const n = perSide * 4
  const pos = new Float32Array(rings.length * n * 3)
  const col = new Float32Array(rings.length * n * 3)
  const dry = new THREE.Color(0x9d8f63)
  const green = new THREE.Color(0x76744a)
  const rock = new THREE.Color(0x8b8578)
  const snow = new THREE.Color(0xe9e7e1)
  const c = new THREE.Color()
  for (let i = 0; i < rings.length; i++) {
    const R = wh + rings[i]
    for (let k = 0; k < n; k++) {
      // walk the square's edge: side, then position along it
      const side = Math.floor(k / perSide)
      const t = (k % perSide) / perSide * 2 - 1
      const x = side === 0 ? t * R : side === 1 ? R : side === 2 ? -t * R : -R
      const z = side === 0 ? -R : side === 1 ? t * R : side === 2 ? R : -t * R
      let y = farHeight(x, z, bd)
      if (rings[i] < 0) y -= 1.2 // tucked under the field's own ground at the seam
      const j = (i * n + k) * 3
      pos[j] = x
      pos[j + 1] = y
      pos[j + 2] = z
      const steep = Math.min(1, Math.abs(y - farHeight(x + 6, z + 6, bd)) / 6)
      c.copy(dry).lerp(green, fbm(x / 90, z / 90, 3))
      c.lerp(rock, Math.max(steep, smooth(70, 150, y)))
      c.lerp(snow, smooth(FAR_LAND.snow, FAR_LAND.snow + 40, y + (hash2(x, z) - 0.5) * 20))
      col[j] = c.r
      col[j + 1] = c.g
      col[j + 2] = c.b
    }
  }
  const idx: number[] = []
  for (let i = 0; i < rings.length - 1; i++) {
    for (let k = 0; k < n; k++) {
      const a = i * n + k
      const b = i * n + ((k + 1) % n)
      const c2 = (i + 1) * n + k
      const d = (i + 1) * n + ((k + 1) % n)
      idx.push(a, b, c2, b, d, c2)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

// ---------- the capital ----------

const LOOKS = {
  stone: 0xbab6a8,
  stoneCap: 0x8f8b7e,
  roof: [0x4f7a3a, 0x5a8443, 0x48703a],
  plaster: [0xdccfb3, 0xcdbb98, 0xe4dbc6, 0xc7b59a],
  houseRoof: [0x587d42, 0x4d6e3c, 0x6c6a5c, 0x7a6f5a, 0x5f7f48],
  dark: 0x2c2a26,
}

function pick<T>(list: T[], seed: number): T {
  return list[Math.floor(hash2(seed, seed * 0.37) * list.length) % list.length]
}

/** A big curved roof r wide, h tall (city-geo's roof), placed at x, y, z. */
function bigRoof(P: Parts, x: number, y: number, z: number, w: number, d: number, h: number, yaw: number, color: number): void {
  const g = roof(1, 1, 0.12)
  g.scale(w / Math.SQRT2, h, d / Math.SQRT2)
  g.rotateY(yaw)
  g.translate(x, y, z)
  P.add(tint(g, color))
}

function block(P: Parts, x: number, y: number, z: number, w: number, h: number, d: number, yaw: number, color: number, tile = 4): void {
  const g = box(w, h, d, tile)
  g.translate(0, h / 2, 0)
  g.rotateY(yaw)
  g.translate(x, y, z)
  P.add(tint(g, color))
}

interface CapitalParts {
  stone: Parts
  roofs: Parts
  plaster: Parts
  dark: Parts
  /** the palace's halls and corner pagodas, apart so real-castle.ts can swap in the keep (realism Stage 3) */
  palace: { plaster: Parts; roofs: Parts; dark: Parts }
  houses: { x: number; y: number; z: number; w: number; h: number; d: number; yaw: number; seed: number }[]
}

function capital(bd: Backdrop, base: number): CapitalParts {
  const out: CapitalParts = { stone: new Parts(), roofs: new Parts(), plaster: new Parts(), dark: new Parts(), palace: { plaster: new Parts(), roofs: new Parts(), dark: new Parts() }, houses: [] }
  const { stone, roofs, plaster, dark } = out
  const X = (a: number, r: number) => bd.x + Math.sin(a) * r
  const Z = (a: number, r: number) => bd.z + Math.cos(a) * r
  const gateA = Math.PI // the side facing the field (-z)

  CAP.tiers.forEach((tier, ti) => {
    // each wall stands on the terrace below it and holds up its own
    const outerGround = base + (ti === 0 ? CAP.hill : CAP.tiers[ti - 1].ground)
    const h = tier.wall
    const segLen = 10
    const segs = Math.round((Math.PI * 2 * tier.r) / segLen)
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2
      // the gate opening (the gatehouse fills it)
      if (Math.abs(Math.atan2(Math.sin(a - gateA), Math.cos(a - gateA))) < 14 / tier.r) continue
      const len = (Math.PI * 2 * tier.r) / segs + 0.4
      const thick = 7 - ti
      block(stone, X(a, tier.r), outerGround - 2, Z(a, tier.r), len, h + 2, thick, a + Math.PI / 2, LOOKS.stone)
      // battlements: a parapet with merlons
      for (let m = -1; m <= 1; m++) {
        const ma = a + (m * len) / 3 / tier.r
        block(stone, X(ma, tier.r - thick / 2 + 0.6), outerGround + h, Z(ma, tier.r - thick / 2 + 0.6), 1.8, 1.8, 1.2, ma + Math.PI / 2, LOOKS.stoneCap, 2)
      }
    }
    // towers along the wall
    const towers = Math.round((Math.PI * 2 * tier.r) / (CAP.towerEvery + ti * 10))
    for (let i = 0; i < towers; i++) {
      const a = ((i + 0.5) / towers) * Math.PI * 2 + gateA
      const tw = 11 - ti * 1.5
      const th = h + 9 - ti
      block(stone, X(a, tier.r), outerGround - 2, Z(a, tier.r), tw, th + 2, tw, a, LOOKS.stone)
      // a pavilion on top: dark windows, a plaster band, the green roof
      block(plaster, X(a, tier.r), outerGround + th, Z(a, tier.r), tw - 2.2, 4.2, tw - 2.2, a, pick(LOOKS.plaster, i + ti * 50))
      block(dark, X(a, tier.r - (tw - 2.2) / 2 - 0.02), outerGround + th + 1.3, Z(a, tier.r - (tw - 2.2) / 2 - 0.02), tw - 4, 1.8, 0.2, a, LOOKS.dark)
      bigRoof(roofs, X(a, tier.r), outerGround + th + 4.2, Z(a, tier.r), tw + 3, tw + 3, 4.6, a, pick(LOOKS.roof, i * 3 + ti))
    }
    // the gatehouse over the opening, facing the field
    const gw = 34 - ti * 6
    const gh = h + 12 - ti * 2
    block(stone, X(gateA, tier.r), outerGround - 2, Z(gateA, tier.r), gw, gh + 2, 14 - ti * 2, gateA, LOOKS.stone)
    block(dark, X(gateA, tier.r + 7.05 - ti), outerGround, Z(gateA, tier.r + 7.05 - ti), 9 - ti, 13 - ti * 2, 0.4, gateA, LOOKS.dark)
    // two halls on the gatehouse, the upper one smaller
    block(plaster, X(gateA, tier.r), outerGround + gh, Z(gateA, tier.r), gw - 6, 6, 10 - ti, gateA, LOOKS.plaster[0])
    block(dark, X(gateA, tier.r + 5.05 - ti / 2), outerGround + gh + 2, Z(gateA, tier.r + 5.05 - ti / 2), gw - 10, 2.4, 0.3, gateA, LOOKS.dark)
    bigRoof(roofs, X(gateA, tier.r), outerGround + gh + 6, Z(gateA, tier.r), gw + 2, 16 - ti, 5.5, gateA, LOOKS.roof[0])
    block(plaster, X(gateA, tier.r), outerGround + gh + 9.5, Z(gateA, tier.r), gw - 14, 4.5, 7, gateA, LOOKS.plaster[2])
    bigRoof(roofs, X(gateA, tier.r), outerGround + gh + 14, Z(gateA, tier.r), gw - 8, 11, 5, gateA, LOOKS.roof[1])
  })

  // the palace on the top terrace: a stone platform and three halls stepping up
  const py = base + CAP.top
  block(stone, bd.x, base + CAP.tiers[2].ground - 1, bd.z, 64, CAP.top - CAP.tiers[2].ground + 1, 52, 0, LOOKS.stone)
  const halls = [
    { w: 54, d: 40, h: 11, roofH: 9 },
    { w: 40, d: 30, h: 9, roofH: 8 },
    { w: 26, d: 20, h: 8, roofH: 8 },
  ]
  let y = py
  halls.forEach((hl, i) => {
    block(out.palace.plaster, bd.x, y, bd.z, hl.w - 6, hl.h, hl.d - 6, 0, LOOKS.plaster[2])
    // a dark band of windows / columns on the field side
    block(out.palace.dark, bd.x, y + 1, bd.z - (hl.d - 6) / 2 - 0.05, hl.w - 10, hl.h - 3, 0.3, 0, LOOKS.dark)
    bigRoof(out.palace.roofs, bd.x, y + hl.h, bd.z, hl.w + 4, hl.d + 4, hl.roofH, 0, LOOKS.roof[i % 3])
    y += hl.h + hl.roofH * 0.45
  })
  // four corner pagodas round the palace
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const x = bd.x + sx * 26
    const z = bd.z + sz * 20
    let ty = py
    for (let f = 0; f < 4; f++) {
      const w = 9 - f * 1.6
      block(out.palace.plaster, x, ty, z, w, 4, w, 0, LOOKS.plaster[(f + 1) % 4])
      bigRoof(out.palace.roofs, x, ty + 4, z, w + 4, w + 4, 2.8, 0, LOOKS.roof[f % 3])
      ty += 5.2
    }
  }

  // houses packed on each terrace, rows following the rings, clear of the avenue
  const taken: { x: number; z: number; r: number }[] = []
  const bands = [
    { from: 101, to: 146, ground: CAP.tiers[0].ground },
    { from: 57, to: 91, ground: CAP.tiers[1].ground },
    { from: 34, to: 48, ground: CAP.tiers[2].ground },
  ]
  let seed = 1
  for (const b of bands) {
    for (let r = b.from; r <= b.to; r += 9.5) {
      const n = Math.floor((Math.PI * 2 * r) / 9)
      for (let i = 0; i < n; i++) {
        seed++
        if (hash2(seed, 3.1) < 0.12) continue // a yard or a lane
        const a = (i + hash2(seed, 1.7) * 0.3) / n * Math.PI * 2
        const x = X(a, r)
        const z = Z(a, r)
        // the avenue from the gate up to the palace, and the palace terrace
        if (Math.abs(x - bd.x) < CAP.avenue && z < bd.z) continue
        if (Math.abs(x - bd.x) < 34 && Math.abs(z - bd.z) < 28) continue
        const w = 5.5 + hash2(seed, 5.3) * 3.5
        const d = 5 + hash2(seed, 7.9) * 3
        if (taken.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + Math.max(w, d) * 0.55)) continue
        taken.push({ x, z, r: Math.max(w, d) * 0.55 })
        out.houses.push({ x, y: base + b.ground, z, w, h: 3.5 + hash2(seed, 9.1) * 3 + (hash2(seed, 2.2) < 0.15 ? 4 : 0), d, yaw: a + (hash2(seed, 4.4) - 0.5) * 0.12, seed })
      }
    }
  }
  // farms and hamlets on the hill below the outer wall
  for (let i = 0; i < 70; i++) {
    const a = gateA + (hash2(i, 8.8) - 0.5) * 3.4
    const r = 160 + hash2(i, 9.9) * 70
    const x = X(a, r)
    const z = Z(a, r)
    if (z < WORLD_HALF + 30) continue
    if (Math.abs(x - bd.x) < 8) continue // the road to the gate
    const d = Math.hypot(x - bd.x, z - bd.z)
    out.houses.push({ x, y: farHeight(x, z, bd) - 0.5, z, w: 6 + hash2(i, 1.1) * 3, h: 3.5 + hash2(i, 2.1) * 1.5, d: 5 + hash2(i, 3.1) * 2, yaw: a + hash2(i, 4.1), seed: 9000 + i + d })
  }
  return out
}

// ---------- building it ----------

export function buildBackdrop(scene: THREE.Scene, bd: Backdrop | null): { meshes: number; parts: THREE.Object3D[] } {
  if (!bd || !hazeChunkOk()) return { meshes: 0, parts: [] }
  const added: THREE.Object3D[] = []
  const put = (o: THREE.Object3D | null) => {
    if (!o) return
    o.userData.onTerrain = true
    o.renderOrder = 1 // after the sky sphere (which does not write depth)
    o.traverse((c) => {
      c.castShadow = false
      c.receiveShadow = false
      c.frustumCulled = true
    })
    scene.add(o)
    added.push(o)
  }
  // the land out to the horizon
  const land = new THREE.Mesh(farLand(bd), farHaze(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 })))
  land.geometry.computeBoundingSphere()
  land.userData.realRole = 'land' // realism hook: real-backdrop.ts
  put(land)
  // the capital
  const base = 0
  const parts = capital(bd, base)
  const stoneMap = new THREE.TextureLoader().load('./textures/japanese_stone_wall_col.jpg')
  stoneMap.colorSpace = THREE.SRGBColorSpace
  stoneMap.wrapS = stoneMap.wrapT = THREE.RepeatWrapping
  const stoneMat = farHaze(new THREE.MeshStandardMaterial({ map: stoneMap, vertexColors: true, roughness: 0.95 }))
  const roofMat = farHaze(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide }))
  const plasterMat = farHaze(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }))
  const darkMat = farHaze(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }))
  // realism hook: real-backdrop.ts swaps these materials by role (Stage 2)
  const role = (o: THREE.Mesh | null, r: string) => {
    if (o) o.userData.realRole = r
    return o
  }
  put(role(parts.stone.mesh(stoneMat, false), 'stone'))
  put(role(parts.roofs.mesh(roofMat, false), 'roof'))
  put(role(parts.plaster.mesh(plasterMat, false), 'plaster'))
  const dark = parts.dark.mesh(darkMat, false)
  if (dark) dark.userData.castleRole = 'dark' // realism hook (Stage 3): real-castle.ts shares this material
  put(dark)
  // the palace's halls and pagodas, on their own (realism hook, Stage 3: real-castle.ts hides them for the keep)
  const palaceAt = { x: bd.x, y: base + CAP.top, z: bd.z }
  for (const [p, mat, r] of [[parts.palace.plaster, plasterMat, 'plaster'], [parts.palace.roofs, roofMat, 'roof'], [parts.palace.dark, darkMat, '']] as const) {
    const o = p.mesh(mat, false)
    if (!o) continue
    if (r) o.userData.realRole = r
    o.userData.palaceAt = palaceAt
    put(o)
  }
  // houses: one instanced body and one instanced roof
  const H = parts.houses
  if (H.length) {
    const bodyG = new THREE.BoxGeometry(1, 1, 1)
    bodyG.translate(0, 0.5, 0)
    const roofG = roof(1, 1, 0.12)
    const bodies = new THREE.InstancedMesh(bodyG, plasterMat.clone(), H.length)
    const tops = new THREE.InstancedMesh(roofG, roofMat.clone(), H.length)
    farHaze(bodies.material as THREE.MeshStandardMaterial)
    farHaze(tops.material as THREE.MeshStandardMaterial)
    ;(bodies.material as THREE.MeshStandardMaterial).vertexColors = false
    ;(tops.material as THREE.MeshStandardMaterial).vertexColors = false
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const v = new THREE.Vector3()
    const s = new THREE.Vector3()
    const up = new THREE.Vector3(0, 1, 0)
    const c = new THREE.Color()
    H.forEach((h, i) => {
      q.setFromAxisAngle(up, h.yaw)
      bodies.setMatrixAt(i, m.compose(v.set(h.x, h.y - 1, h.z), q, s.set(h.w, h.h + 1, h.d)))
      bodies.setColorAt(i, c.setHex(pick(LOOKS.plaster, h.seed)))
      tops.setMatrixAt(i, m.compose(v.set(h.x, h.y + h.h, h.z), q, s.set((h.w + 1.4) / Math.SQRT2, 2.2 + h.w * 0.18, (h.d + 1.4) / Math.SQRT2)))
      tops.setColorAt(i, c.setHex(pick(LOOKS.houseRoof, h.seed * 1.7)))
    })
    bodies.userData.realRole = 'plaster'
    tops.userData.realRole = 'roof'
    for (const im of [bodies, tops]) {
      im.instanceMatrix.needsUpdate = true
      im.computeBoundingSphere()
      put(im)
    }
  }
  return { meshes: added.length, parts: added }
}

// Earth effects in the world (MASTER_PLAN 6.3): rock chunks with the scanned rock texture that tumble,
// bounce and sink away; the ring of rock spikes from the combo's ground slam; cracks and craters on the
// ground that fade; dust that rolls out low and settles. The numbers are in earth-fx.ts; game.ts says when.
//
// Particles (dust, grit) go to the normal-blend FxBus `dust`, so they read as solid, not glowing.
import { powerCount } from './move-power.ts'
import * as THREE from 'three'
import type { FxBus } from './fx.ts'
import { GroundDecals } from './ground-decals.ts'
import { EARTH, bounce, chunkScale, dustFromGround, gritFromGround, rockTint, markAlpha, share, spikeHeight, spikeLife, spikeOpen, spikeSpot, type EarthTier } from './earth-fx.ts'
import { constructOn, lingerK, remainsLife, tall, wide } from './construct-look.ts'
import { REMAINS, chunkStays, holdFor, lifeSpread, remainsCap, within } from './remains.ts'
import { RemainsPool } from './remains-pool.ts'
import { surfaceAt } from './terrain.ts'
import { ROCK_LOOK, chunkShape, creaseNormals, faceUvs, rockShade, spikeSoil } from './rock-look.ts'

// The scanned rock texture (public/textures/rock_boulder_dry_*, CC0, see public/textures/LICENSE.txt), shared
// by every rock: chunks, spikes, thrown rocks and boulders.
let rockMat: THREE.MeshStandardMaterial | null = null
export function rockMaterial(): THREE.MeshStandardMaterial {
  if (rockMat) return rockMat
  const loader = new THREE.TextureLoader()
  const map = loader.load('./textures/rock_boulder_dry_col.jpg')
  map.colorSpace = THREE.SRGBColorSpace
  const normal = loader.load('./textures/rock_boulder_dry_nor.jpg')
  for (const t of [map, normal]) {
    t.wrapS = THREE.RepeatWrapping
    t.wrapT = THREE.RepeatWrapping
    t.repeat.set(1.5, 1.5)
    t.anisotropy = 4
  }
  rockMat = new THREE.MeshStandardMaterial({ map, normalMap: normal, color: ROCK_LOOK.color, roughness: 0.93, metalness: 0 })
  rockMat.normalScale.set(1.15, 1.15)
  patchRock(rockMat)
  return rockMat
}

const g3 = (v: number): string => v.toFixed(3)

/**
 * The rock's finer look (rock-look.ts): the scanned stone sampled three ways in the rock's own space
 * (no seams, the grain moves with the rock), a slow tone swing so no two rocks match, darker hollows,
 * paler fresh split faces and soil caked on the lower side, all from the geometry's `aRock`. A mesh
 * without `aRock` reads zeros: plain stone. A mesh without normals (the siege ramp's deck before its
 * first rise) falls back to its faces' own facing. Call it again on a clone (clones drop the patch).
 */
export function patchRock(mat: THREE.MeshStandardMaterial): void {
  const L = ROCK_LOOK
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aRock;\nvarying vec3 vRock;\nvarying vec3 vRockP;\nvarying vec3 vRockN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRock = aRock;\nvRockP = position;\nvRockN = normal;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRock;\nvarying vec3 vRockP;\nvarying vec3 vRockN;')
      .replace(
        '#include <map_fragment>',
        `{
          vec3 rw = pow(abs(vRockN) + 1e-3, vec3(4.0));
          rw /= rw.x + rw.y + rw.z;
          vec3 rp = vRockP * ${g3(L.triScale)};
          vec4 rc = texture2D(map, rp.zy) * rw.x + texture2D(map, rp.xz + 0.37) * rw.y + texture2D(map, rp.xy + 0.71) * rw.z;
          diffuseColor *= rc;
          float tone = sin(dot(vRockP, vec3(2.1, 3.7, 1.3))) * sin(dot(vRockP, vec3(-3.1, 1.9, 2.7)) + 1.3);
          diffuseColor.rgb *= 1.0 + ${g3(L.toneSwing)} * tone * vec3(1.0, 0.94, 0.86);
          diffuseColor.rgb *= 1.0 - ${g3(L.hollowDark)} * vRock.x;
          diffuseColor.rgb *= 1.0 + ${g3(L.freshLift)} * vRock.y;
          // soil: patchy, thickest in the stone's own dark grain
          float soil = clamp(vRock.z * (1.25 - dot(rc.rgb, vec3(0.6))) * 1.2, 0.0, 1.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${L.soil.map(g3).join(', ')}), soil);
        }`,
      )
      .replace(
        'vec3 normal = normalize( vNormal );',
        'float ebNl = length( vNormal );\n\tvec3 normal = ebNl > 1e-5 ? vNormal / ebNl : normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) );',
      )
  }
  mat.customProgramCacheKey = () => 'eb-rock'
}

/**
 * A broken rock (element look pass, 11 Dec): an icosahedron pushed out by smooth 3D noise, then cut by
 * three to five planes so it has the flat split faces of real rubble. Fixed seed per shape. Small rocks
 * (under 0.3 m, drawn by the hundred) stay at the coarse mesh; bigger ones get four times the faces.
 */
export function rockGeometry(radius: number, seed = 1, detail = radius < 0.3 ? 1 : 2): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, detail)
  const pos = geo.attributes.position as THREE.BufferAttribute
  let s = seed * 9301 + 49297
  const rnd = () => {
    s = (s * 16807) % 2147483647
    return s / 2147483647
  }
  // a few random lumps: their sum is the rock's smooth bulge
  const lumps: [number, number, number, number][] = []
  for (let i = 0; i < 6; i++) {
    const a = rnd() * Math.PI * 2, y = rnd() * 2 - 1, r = Math.sqrt(1 - y * y)
    lumps.push([Math.cos(a) * r, y, Math.sin(a) * r, (rnd() - 0.35) * 0.35])
  }
  // the split faces
  const cuts: [number, number, number, number][] = []
  const nCuts = 3 + Math.floor(rnd() * 3)
  for (let i = 0; i < nCuts; i++) {
    const a = rnd() * Math.PI * 2, y = rnd() * 1.6 - 0.8, r = Math.sqrt(1 - y * y)
    cuts.push([Math.cos(a) * r, y, Math.sin(a) * r, 0.5 + rnd() * 0.22])
  }
  // the same corner appears in several faces: move each distinct corner once
  const seen = new Map<string, [number, number, number, number, number, number]>()
  const v = new THREE.Vector3()
  const shade = new Float32Array(pos.count * 3)
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i)
    const key = `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`
    let p = seen.get(key)
    if (!p) {
      let k = 0.86
      for (const [lx, ly, lz, w] of lumps) k += w * Math.pow(Math.max(0, v.x * lx + v.y * ly + v.z * lz), 3)
      // craggy grain: each corner in or out a little, so the faces break up and catch the light differently
      const grain = 0.88 + rnd() * 0.24
      k *= grain
      let x = v.x * k, y = v.y * k * 0.8, z = v.z * k
      let fresh = 0
      for (const [nx, ny, nz, d] of cuts) {
        const over = x * nx + y * ny + z * nz - d
        if (over > 0) { x -= nx * over; y -= ny * over; z -= nz * over; fresh = 1 }
      }
      // (the cuts take some size off: give it back so the rock still fills its hit radius)
      // hollows: how far the grain pushed this corner in
      p = [x * radius * 1.12, y * radius * 1.12, z * radius * 1.12, grain, fresh, v.y]
      seen.set(key, p)
    }
    pos.setXYZ(i, p[0], p[1], p[2])
    const sh = rockShade(p[3] - 0.06, p[4] > 0, p[5])
    shade[i * 3] = sh[0]
    shade[i * 3 + 1] = sh[1]
    shade[i * 3 + 2] = sh[2]
  }
  // a corner is fresh only if every face round it is a split face: mark split faces by their three corners
  for (let t = 0; t < pos.count; t += 3) {
    const f = Math.min(shade[t * 3 + 1], shade[t * 3 + 4], shade[t * 3 + 7])
    for (let c = 0; c < 3; c++) shade[(t + c) * 3 + 1] = f
  }
  finishRock(geo, shade)
  return geo
}

/** Crease normals, per-face texture coordinates and the shading attribute on a non-indexed rock. */
function finishRock(geo: THREE.BufferGeometry, shade: Float32Array): void {
  const p = geo.attributes.position.array as Float32Array
  geo.setAttribute('normal', new THREE.BufferAttribute(creaseNormals(p), 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(faceUvs(p), 2))
  geo.setAttribute('aRock', new THREE.BufferAttribute(shade, 3))
  geo.computeBoundingSphere()
}

// Crack (cell 0), crater (cell 1) and the pale dust thrown round a big crater (cell 2, a one-on-one), drawn in the
// alpha channel; GroundDecals lays each cell's colour (EARTH_MARK_TINTS) by it.
function markAtlas(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 384
  c.height = 128
  const g = c.getContext('2d') as CanvasRenderingContext2D
  let seed = 23
  const rnd = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  g.lineCap = 'round'
  g.strokeStyle = 'rgba(255,255,255,1)'
  // crack: jagged lines branching out from the middle
  const branch = (x: number, y: number, a: number, len: number, w: number, depth: number) => {
    let px = x
    let py = y
    g.lineWidth = w
    g.beginPath()
    g.moveTo(px, py)
    const steps = 6
    for (let i = 0; i < steps; i++) {
      a += (rnd() - 0.5) * 0.9
      px += Math.cos(a) * (len / steps)
      py += Math.sin(a) * (len / steps)
      g.lineTo(px, py)
      if (depth > 0 && rnd() < 0.3) branch(px, py, a + (rnd() < 0.5 ? 0.9 : -0.9), len * 0.45, w * 0.6, depth - 1)
    }
    g.stroke()
  }
  for (let i = 0; i < 6; i++) branch(64, 64, (i / 6) * Math.PI * 2 + rnd() * 0.5, 34 + rnd() * 22, 3.2, 2)
  const hole = g.createRadialGradient(64, 64, 0, 64, 64, 12)
  hole.addColorStop(0, 'rgba(255,255,255,0.9)')
  hole.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = hole
  g.fillRect(40, 40, 48, 48)
  // crater: a dark middle, a pale gap, a dark broken rim with thrown dirt round it
  const cx = 192
  const crater = g.createRadialGradient(cx, 64, 0, cx, 64, 44)
  crater.addColorStop(0, 'rgba(255,255,255,0.95)')
  crater.addColorStop(0.55, 'rgba(255,255,255,0.75)')
  crater.addColorStop(0.75, 'rgba(255,255,255,0.35)')
  crater.addColorStop(0.88, 'rgba(255,255,255,0.8)')
  crater.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = crater
  g.beginPath()
  g.arc(cx, 64, 44, 0, Math.PI * 2)
  g.fill()
  for (let i = 0; i < 40; i++) {
    const a = rnd() * Math.PI * 2
    const d = 40 + rnd() * 20
    g.fillStyle = `rgba(255,255,255,${0.3 + rnd() * 0.5})`
    g.beginPath()
    g.arc(cx + Math.cos(a) * d, 64 + Math.sin(a) * d, 1.5 + rnd() * 3.5, 0, Math.PI * 2)
    g.fill()
  }
  for (let i = 0; i < 5; i++) {
    g.save()
    g.translate(cx, 64)
    branch(0, 0, rnd() * Math.PI * 2, 50, 2.2, 1)
    g.restore()
  }
  // dust skirt: a soft broken ring of pale dirt thrown out round a crater (its middle is left to the crater)
  const sx = 320
  for (let i = 0; i < 90; i++) {
    const a = rnd() * Math.PI * 2
    const d = 22 + rnd() * 34
    const r = 3 + rnd() * 9
    const grd = g.createRadialGradient(sx + Math.cos(a) * d, 64 + Math.sin(a) * d, 0, sx + Math.cos(a) * d, 64 + Math.sin(a) * d, r)
    const k = (0.25 + rnd() * 0.45) * (1 - Math.max(0, d - 44) / 14)
    grd.addColorStop(0, `rgba(255,255,255,${k})`)
    grd.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grd
    g.beginPath()
    g.arc(sx + Math.cos(a) * d, 64 + Math.sin(a) * d, r, 0, Math.PI * 2)
    g.fill()
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/** What each earth mark cell lays on the ground (linear colour, strength share): cracks and craters torn dark
 *  earth (brown, not black: it reads as soil on bright grass), the crater's skirt pale dry dust. */
const EARTH_MARK_TINTS = [
  [0.05, 0.032, 0.018, 1],
  [0.05, 0.032, 0.018, 1],
  [0.5, 0.43, 0.31, 0.7],
] as const

interface Chunk {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  ax: number
  ay: number
  az: number
  spin: number
  angle: number
  size: number
  t: number
  resting: boolean
  /** the colour of the ground it came from (Step 60), multiplies the rock */
  tint: number
  /** its own proportions (finer details): flakes, shards and lumps, not one rock at many sizes */
  sx: number
  sy: number
  sz: number
  /** the event's budget of pieces that may stay on the field once they come to rest (duel modes; remains.ts) */
  keep: { left: number } | null
}

interface SpikeRing {
  x: number
  z: number
  /** how many spikes (at most EARTH.spikes.count) */
  n: number
  ground: number[]
  angles: number[]
  dists: number[]
  tilt: number[]
  size: number[]
  t: number
  /** how long each spike stands (longer in a one-on-one) */
  hold: number
  /** stumps it leaves when it starts to sink (0 = none) */
  stumps: number
}

const MAX_RINGS = EARTH.rings
/** the remains' rock (rockGeometry(1)): about this many metres across and half as tall again per unit scale */
const ROCK_ACROSS = REMAINS.rockAcross
const ROCK_HALF_Y = 0.85

export class EarthVisuals {
  private tier: EarthTier = 'medium'
  private time = 0
  private readonly marks: GroundDecals
  private readonly chunkMesh: THREE.InstancedMesh
  private readonly tintCol = new THREE.Color()
  private readonly chunks: Chunk[] = []
  private readonly spikeMesh: THREE.InstancedMesh
  private readonly rings: SpikeRing[] = []
  private readonly m4 = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly q2 = new THREE.Quaternion()
  private readonly ax = new THREE.Vector3()
  private readonly up = new THREE.Vector3(0, 1, 0)
  private readonly p = new THREE.Vector3()
  private readonly s = new THREE.Vector3()
  private chunksShown = 0
  private spikesShown = 0
  private markK = 1
  private readonly markFade = (age: number): number => markAlpha(age / this.markK)
  /** Counts for the test hook. */
  readonly made = { chunks: 0, spikes: 0, cracks: 0, craters: 0, dust: 0, rubble: 0, stumps: 0, scours: 0 }
  /** What stays on the field in a one-on-one (remains.ts): rubble that came to rest, wall, spike and slab stumps.
   *  One static instanced rock mesh (the chunks' material and set-up, so no new program). */
  readonly rubble: RemainsPool

  constructor(scene: THREE.Scene, private readonly dust: FxBus) {
    this.marks = new GroundDecals(scene, EARTH.mark.max, markAtlas(), { strength: 0.62, key: 'eb-earth-mark', cells: 3, tints: EARTH_MARK_TINTS })
    const most = Math.max(EARTH.chunks.low, EARTH.chunks.medium, EARTH.chunks.high)
    this.chunkMesh = new THREE.InstancedMesh(rockGeometry(1, 3), rockMaterial(), most)
    this.chunkMesh.castShadow = true
    // per-chunk colour from the start (white), so the program never changes when the first tint arrives
    for (let i = 0; i < most; i++) this.chunkMesh.setColorAt(i, this.tintCol.setHex(0xffffff))
    const spikeMat = rockMaterial().clone()
    spikeMat.color.setHex(0xa29c92)
    patchRock(spikeMat)
    this.spikeMesh = new THREE.InstancedMesh(spikeGeometry(), spikeMat, EARTH.spikes.count * MAX_RINGS)
    this.spikeMesh.castShadow = true
    this.spikeMesh.userData.construct = 'spike-ring'
    // the remains: the coarse (80 triangle) cut of the chunks' own rock, so a resting chunk keeps its shape
    this.rubble = new RemainsPool(scene, rockGeometry(1, 3, 1), rockMaterial(), REMAINS.rubble.cap.high, REMAINS.rubble.sink, true)
    this.rubble.mesh.castShadow = true
    this.rubble.mesh.userData.construct = 'rubble'
    this.m4.makeScale(0, 0, 0)
    for (const mesh of [this.chunkMesh, this.spikeMesh]) {
      for (let i = 0; i < mesh.count; i++) mesh.setMatrixAt(i, this.m4)
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.frustumCulled = false
      scene.add(mesh)
    }
  }

  setTier(tier: EarthTier): void {
    this.tier = tier
    this.marks.setTier(tier)
    this.rubble.setCap(remainsCap('rubble', tier))
    // Low has no sun shadows; Medium / High draw the remains in the shadow pass too
    this.rubble.mesh.castShadow = tier !== 'low'
  }

  /** How many of a burst to draw on this tier. */
  count(n: number): number {
    // Tim, 13 Dec: every earth move draws more (move-power.ts)
    return share(powerCount('earth', n), this.tier)
  }

  clear(): void {
    this.chunks.length = 0
    this.rings.length = 0
    this.rubble.clear()
    this.marks.clear()
    this.m4.makeScale(0, 0, 0)
    for (const mesh of [this.chunkMesh, this.spikeMesh]) {
      for (let i = 0; i < mesh.count; i++) mesh.setMatrixAt(i, this.m4)
      mesh.instanceMatrix.needsUpdate = true
    }
    this.chunksShown = 0
    this.spikesShown = 0
  }

  // ---------------- marks on the ground ----------------

  /** A crack in the ground `size` m across, its long side (`len` m) along `yaw`. */
  crack(x: number, z: number, size: number, yaw: number, len = size * 1.25): void {
    this.marks.add(x, z, size, 0, this.time, len, yaw)
    this.made.cracks++
  }

  /** Pale scoured ground `size` m across (`len` m along `yaw`): the dust-skirt cell alone (duel modes' air marks). */
  scour(x: number, z: number, size: number, len = size, yaw = Math.random() * Math.PI * 2): void {
    this.marks.add(x, z, size, 2, this.time, len, yaw)
    this.made.scours++
  }

  /** A crater `size` m across (a one-on-one: pale dust thrown out round a big one). */
  crater(x: number, z: number, size: number): void {
    if (size >= 2 && constructOn()) this.marks.add(x, z, size * 1.9, 2, this.time)
    this.marks.add(x, z, size, 1, this.time)
    this.made.craters++
  }

  // ---------------- dust and grit ----------------

  /** Look plan Step 60: the painted ground's colour at a point (set by the game from `world.ts` `groundColorAt`);
   *  dust, grit and rock chunks take it. */
  groundTint: (x: number, z: number) => number = () => 0x8a7a5e

  /** A burst of dust rolling out round (x, z): `n` puffs (before the tier share), out to about `reach` m. */
  dustBurst(x: number, z: number, n: number, reach: number, size = 1): void {
    const g = surfaceAt(x, z)
    const col = dustFromGround(this.groundTint(x, z))
    const k = this.count(n)
    for (let i = 0; i < k; i++) {
      const a = Math.random() * Math.PI * 2
      const sp = reach * (1.2 + Math.random() * 1.6)
      this.dust.dust(x + Math.cos(a) * 0.3, g + 0.2 + Math.random() * 0.4, z + Math.sin(a) * 0.3, Math.cos(a) * sp, 0.4 + Math.random() * 1.2, Math.sin(a) * sp,
        1.4 + Math.random() * 1.2, (26 + Math.random() * 22) * size, col, g)
    }
    this.made.dust += k
  }

  /** One dust puff (a trail, a kick off a foot or a blade). */
  puff(x: number, y: number, z: number, vx: number, vy: number, vz: number, size = 1): void {
    const g = surfaceAt(x, z)
    this.dust.dust(x, y, z, vx, vy, vz, 1 + Math.random() * 0.8, (18 + Math.random() * 14) * size, dustFromGround(this.groundTint(x, z)), g)
    this.made.dust++
  }

  /** Small chips thrown out of the ground (grit particles, not meshes). */
  grit(x: number, y: number, z: number, n: number, speed: number, up = 3): void {
    const g = surfaceAt(x, z)
    const ground = this.groundTint(x, z)
    for (let i = 0; i < this.count(n); i++) {
      const a = Math.random() * Math.PI * 2
      const sp = speed * (0.4 + Math.random() * 0.8)
      this.dust.grit(x, y, z, Math.cos(a) * sp, up * (0.5 + Math.random()), Math.sin(a) * sp, g, gritFromGround(ground, Math.random()))
    }
  }

  // ---------------- rock chunks ----------------

  /**
   * Rock chunks thrown from (x, y, z): `n` of them (before the tier), about `size` m across, flying out
   * at about `speed` m/s and `up` m/s upward; aimed along (dirX, dirZ) when given, else all round.
   */
  chunksAt(x: number, y: number, z: number, n: number, size: number, speed: number, up: number, dirX = 0, dirZ = 0, keep = 0): void {
    const k = Math.min(EARTH.chunks[this.tier], Math.max(1, Math.round(n * EARTH.tierShare[this.tier])))
    const tint = rockTint(this.groundTint(x, z))
    // in a one-on-one up to `keep` of them (at most REMAINS.rubble.perEvent) stay where they come to rest
    const kept = keep > 0 && remainsLife('rubble') > 0 ? { left: Math.min(keep, REMAINS.rubble.perEvent) } : null
    for (let i = 0; i < k; i++) {
      const a = Math.random() * Math.PI * 2
      const sp = speed * (0.4 + Math.random() * 0.8)
      const c: Chunk = {
        x,
        y,
        z,
        vx: Math.cos(a) * sp + dirX * speed,
        vy: up * (0.6 + Math.random() * 0.7),
        vz: Math.sin(a) * sp + dirZ * speed,
        ax: Math.random() - 0.5,
        ay: Math.random() - 0.5,
        az: Math.random() - 0.5,
        spin: 4 + Math.random() * 8,
        angle: Math.random() * 6,
        size: size * (0.45 + Math.random() * 0.6),
        t: 0,
        resting: false,
        tint,
        ...chunkShape(Math.random(), Math.random()),
        keep: kept,
      }
      if (this.chunks.length >= EARTH.chunks[this.tier]) this.chunks.shift()
      this.chunks.push(c)
    }
    this.made.chunks += k
  }

  // ---------------- what stays (duel modes, remains.ts) ----------------

  /** A resting chunk written once into the remains: same place, turn and size, lives `remainsLife('rubble')`. */
  private keepChunk(c: Chunk): void {
    this.ax.set(c.ax, c.ay, c.az).normalize()
    this.q.setFromAxisAngle(this.ax, c.angle)
    const sc = c.size
    this.rubble.add({
      x: c.x, y: c.y, z: c.z, q: this.q, sx: sc * c.sx, sy: sc * c.sy, sz: sc * c.sz, stubSy: sc * c.sy,
      rise: 0, stand: 0, life: lifeSpread('rubble', remainsLife('rubble'), Math.random()), half: ROCK_HALF_Y,
    }, c.tint)
    this.made.rubble++
  }

  /**
   * A low stump of rock standing on the ground at (x, z): `w` m along `yaw`, `d` m across, `h` m tall (kept under
   * the low line: fighters run over it). Nothing in other modes. Lives `remainsLife('rubble')`.
   */
  stump(x: number, z: number, w: number, d: number, h: number, yaw: number): void {
    const life = remainsLife('rubble')
    if (!(life > 0)) return
    const tall = Math.min(REMAINS.low, h)
    const g = surfaceAt(x, z)
    this.q.setFromAxisAngle(this.up, yaw)
    this.q2.setFromAxisAngle(this.ax.set(1, 0, 0), (Math.random() - 0.5) * 0.12)
    this.q.multiply(this.q2)
    const sy = tall / (ROCK_HALF_Y * 2)
    this.rubble.add({
      // its foot a little under the ground, so it never floats on a slope
      x, y: g + tall * 0.5 - Math.min(0.15, tall * 0.25), z, q: this.q, sx: w / ROCK_ACROSS, sy, sz: d / ROCK_ACROSS, stubSy: sy,
      rise: 0, stand: 0, life: lifeSpread('rubble', life, Math.random()), half: ROCK_HALF_Y,
    }, rockTint(this.groundTint(x, z)))
    this.made.stumps++
  }

  /** A spike ring starts to sink: a few of its spikes break off at the foot and stay as stumps. */
  private ringStumps(r: SpikeRing): void {
    const kw = wide('ring')
    for (let k = 0; k < r.stumps; k++) {
      const j = Math.floor(Math.random() * r.n)
      const a = r.angles[j]
      const d = r.dists[j]
      const fat = EARTH.spikes.width * r.size[j] * kw * 2.2
      this.stump(r.x + Math.sin(a) * d, r.z + Math.cos(a) * d, fat, fat * 0.8, within(REMAINS.rubble.stump, Math.random()), a)
    }
  }

  /** A big spike (the Fissure's, the Earth Pillar's) starts to sink: its foot breaks off as a stump, chunks fly. */
  spikeEnd(x: number, z: number, size: number): void {
    if (!(remainsLife('rubble') > 0) || size < 1) return
    const g = surfaceAt(x, z)
    this.stump(x, z, 1.5 * size, 1.3 * size, within(REMAINS.rubble.stump, 0.5 + Math.random() * 0.5), Math.random() * Math.PI * 2)
    this.chunksAt(x, g + 1.4 * size, z, 4, 0.34, 2.5, 2, 0, 0, 3)
    this.dustBurst(x, z, EARTH.dust.small, 1, 0.9)
  }

  // ---------------- spikes ----------------

  /** Where the picture is seen from (the camera, set by the game each tick): a tall ring parts toward it. */
  viewX = 0
  viewZ = 1e6

  /**
   * The combo slam's ring of rock spikes bursting up round (x, z): spikes `scale` times the usual size on a ring
   * of `radius` m (the usual ring grown by `scale` unless given), `count` of them (at most EARTH.spikes.count).
   */
  spikes(x: number, z: number, scale = 1, radius = EARTH.spikes.radius * scale, count: number = EARTH.spikes.count): void {
    const n = Math.max(1, Math.min(EARTH.spikes.count, Math.round(count)))
    // a one-on-one: the spikes stand x2.5 as long and leave stumps where they stood (construct-look.ts, remains.ts)
    const S = EARTH.spikes
    const hold = holdFor(S.hold, S.rise, S.sink, lingerK('stand'))
    const stumps = remainsLife('rubble') > 0 ? (scale >= 1.2 ? 3 : scale >= 0.8 ? 1 : 0) : 0
    const ring: SpikeRing = { x, z, n, ground: [], angles: [], dists: [], tilt: [], size: [], t: 0, hold, stumps }
    for (let i = 0; i < n; i++) {
      const s = spikeSpot(i, n, radius, Math.random())
      ring.angles.push(s.angle)
      ring.dists.push(s.dist)
      ring.ground.push(surfaceAt(x + Math.sin(s.angle) * s.dist, z + Math.cos(s.angle) * s.dist))
      // spikes lean outward, away from the slam
      ring.tilt.push(0.25 + Math.random() * 0.25)
      ring.size.push(scale * (0.75 + Math.random() * 0.5))
    }
    if (this.rings.length >= MAX_RINGS) this.rings.shift()
    this.rings.push(ring)
    this.made.spikes += n
  }

  // ---------------- every frame ----------------

  update(dt: number, time: number): void {
    this.time = time
    this.updateChunks(dt)
    this.updateSpikes(dt)
    this.rubble.update(time)
    // a one-on-one: the marks stay x4 as long (construct-look.ts lingerK; full 32 s, gone at 56 s)
    this.markK = lingerK('marks')
    this.marks.fade(time, this.markFade)
  }

  private updateChunks(dt: number): void {
    if (this.chunks.length === 0 && this.chunksShown === 0) return
    for (let i = this.chunks.length - 1; i >= 0; i--) {
      const c = this.chunks[i]
      c.t += dt
      if (c.t >= EARTH.chunk.life) {
        this.chunks.splice(i, 1)
        continue
      }
      if (c.resting) continue
      c.vy -= 16 * dt
      c.x += c.vx * dt
      c.y += c.vy * dt
      c.z += c.vz * dt
      c.angle += c.spin * dt
      const floor = surfaceAt(c.x, c.z) + c.size * 0.35
      if (c.y < floor) {
        c.y = floor
        const b = bounce(c.vy)
        c.vy = b.vy
        c.vx *= b.keep
        c.vz *= b.keep
        c.spin *= 0.6
        if (b.rest && Math.hypot(c.vx, c.vz) < 0.8) {
          c.resting = true
          // a one-on-one: a big enough piece stays on the field (written once into the static remains mesh)
          if (c.keep && chunkStays(c.size, c.keep.left, remainsLife('rubble') > 0)) {
            c.keep.left--
            this.keepChunk(c)
            this.chunks.splice(i, 1)
            continue
          }
        }
        // a small puff of dust where it lands hard
        if (!b.rest && Math.random() < 0.5) this.puff(c.x, floor, c.z, c.vx * 0.2, 0.3, c.vz * 0.2, 0.5)
      }
    }
    const n = Math.max(this.chunks.length, this.chunksShown)
    for (let i = 0; i < n; i++) {
      const c = this.chunks[i]
      if (!c) this.m4.makeScale(0, 0, 0)
      else {
        this.ax.set(c.ax, c.ay, c.az).normalize()
        this.q.setFromAxisAngle(this.ax, c.angle)
        // sinking into the ground at the end of its life
        const k = chunkScale(c.t)
        this.p.set(c.x, c.y - (1 - k) * c.size * 0.6, c.z)
        const sc = c.size * (0.4 + 0.6 * k)
        this.s.set(sc * c.sx, sc * c.sy, sc * c.sz)
        this.m4.compose(this.p, this.q, this.s)
      }
      this.chunkMesh.setMatrixAt(i, this.m4)
      if (c) this.chunkMesh.setColorAt(i, this.tintCol.setHex(c.tint))
    }
    this.chunkMesh.instanceMatrix.needsUpdate = true
    if (this.chunkMesh.instanceColor) this.chunkMesh.instanceColor.needsUpdate = true
    this.chunksShown = this.chunks.length
  }

  private updateSpikes(dt: number): void {
    if (this.rings.length === 0 && this.spikesShown === 0) return
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i]
      const was = r.t
      r.t += dt
      // as the spikes start to sink, a few break off at the foot and stay as stumps
      const sinkAt = EARTH.spikes.rise + r.hold
      if (r.stumps > 0 && was < sinkAt && r.t >= sinkAt) this.ringStumps(r)
      if (r.t >= spikeLife(r.n, r.hold)) this.rings.splice(i, 1)
    }
    // a one-on-one (construct-look.ts): the spikes stand far taller and thicker, and part toward a close camera
    const big = constructOn()
    const kh = tall('ring')
    const kw = wide('ring')
    let k = 0
    for (const r of this.rings) {
      const view = big ? Math.atan2(this.viewX - r.x, this.viewZ - r.z) : 0
      const viewD = big ? Math.hypot(this.viewX - r.x, this.viewZ - r.z) : 0
      for (let j = 0; j < r.n; j++, k++) {
        const h = spikeHeight(r.t, j, r.hold)
        if (h <= 0) {
          this.m4.makeScale(0, 0, 0)
        } else {
          const a = r.angles[j]
          const d = r.dists[j]
          // lean outward: turn about the horizontal axis at right angles to the way out
          this.ax.set(Math.cos(a), 0, -Math.sin(a))
          this.q.setFromAxisAngle(this.ax, r.tilt[j])
          this.q2.setFromAxisAngle(this.up, a * 3.1)
          this.q.multiply(this.q2)
          const size = r.size[j]
          const high = EARTH.spikes.height * size * kh * (big ? spikeOpen(a, view, viewD) : 1)
          const fat = EARTH.spikes.width * size * kw
          // the spike's base sits a little below the ground; it pushes up out of it. A fat leaning spike's foot
          // would lift clear of the ground on its high side, so the big ones go deeper by that much.
          // (plus the 8% it overshoots by as it bursts up)
          const sink = big ? fat * 1.3 * Math.sin(r.tilt[j]) + high * 0.08 : 0
          this.p.set(r.x + Math.sin(a) * d, r.ground[j] - (high + sink) * (1 - h) - 0.1 - sink, r.z + Math.cos(a) * d)
          this.s.set(fat, high + sink, fat)
          this.m4.compose(this.p, this.q, this.s)
        }
        this.spikeMesh.setMatrixAt(k, this.m4)
      }
    }
    const n = k
    for (; k < this.spikesShown; k++) {
      this.m4.makeScale(0, 0, 0)
      this.spikeMesh.setMatrixAt(k, this.m4)
    }
    this.spikeMesh.instanceMatrix.needsUpdate = true
    this.spikesShown = n
  }

  /** Live counts (test hook). */
  info(): { chunks: number; spikes: number; rubble: number; marks: number } {
    let spikes = 0
    for (const r of this.rings) for (let j = 0; j < r.n; j++) if (spikeHeight(r.t, j, r.hold) > 0) spikes++
    return { chunks: this.chunks.length, spikes, rubble: this.rubble.live(), marks: this.marks.showing() }
  }
}

// A rough rock spike: a five-sided cone with its base at y = 0 and point at y = 1, corners pushed about.
export function spikeGeometry(): THREE.BufferGeometry {
  const cone = new THREE.ConeGeometry(1, 1, 6, 5)
  cone.translate(0, 0.5, 0)
  const geo = cone.toNonIndexed()
  cone.dispose()
  geo.deleteAttribute('uv')
  const pos = geo.attributes.position as THREE.BufferAttribute
  const shade = new Float32Array(pos.count * 3)
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    // jagged, broken faces: each corner pushed in or out by a hash of where it is
    const h = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453
    const jag = h - Math.floor(h) - 0.5
    const k = 1 + jag * 0.55 * (1 - y * 0.6)
    pos.setXYZ(i, x * k, y, z * k)
    // pushed-in corners are the hollows; the foot came up through the soil
    shade[i * 3] = Math.max(0, -jag) * 1.1
    shade[i * 3 + 2] = spikeSoil(y)
  }
  // the spike is stretched about 3x up its height when drawn: texture it a little finer round than up
  const scaled = new Float32Array(pos.array as Float32Array)
  for (let i = 1; i < scaled.length; i += 3) scaled[i] *= 2.4
  finishRock(geo, shade)
  geo.setAttribute('uv', new THREE.BufferAttribute(faceUvs(scaled, 1.1), 2))
  return geo
}

/**
 * The Earth bend's stone wall (3.15 m wide, about 1.5 m tall): `EARTH.wall.segments` rough rock blocks
 * side by side, each a child with `userData.seg` (its index) so it can rise out of the ground in turn
 * (`wallRise`). Its own material copy, because a structure's mesh is disposed when it goes.
 */
export function stoneWall(): THREE.Group {
  const g = new THREE.Group()
  const n = EARTH.wall.segments
  const mat = rockMaterial().clone()
  patchRock(mat)
  for (let i = 0; i < n; i++) {
    const block = new THREE.Mesh(rockGeometry(1, 11 + i), mat)
    const w = 3.3 / n
    const tall = 1.35 + ((i * 7) % 3) * 0.12
    block.scale.set(w * 0.62, tall * 0.62, 0.42)
    block.position.set(-1.65 + w * (i + 0.5), tall * 0.5, i % 2 ? 0.06 : -0.05)
    block.rotation.y = (i % 3) * 0.2 - 0.2
    block.castShadow = true
    block.receiveShadow = true
    block.userData.seg = i
    block.userData.top = block.position.y
    g.add(block)
  }
  g.userData.construct = 'stone-wall'
  return g
}

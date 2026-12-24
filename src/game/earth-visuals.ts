// Earth effects in the world (MASTER_PLAN 6.3): rock chunks with the scanned rock texture that tumble,
// bounce and sink away; the ring of rock spikes from the combo's ground slam; cracks and craters on the
// ground that fade; dust that rolls out low and settles. The numbers are in earth-fx.ts; game.ts says when.
//
// Dust and pebbles are earth-debris.ts, the broken ground ground-fracture.ts, the stone's fine detail stone-shade.ts.
import { powerCount } from './move-power.ts'
import * as THREE from 'three'
import { VfxPool } from './vfx-pool.ts'
import type { FxBus } from './fx.ts'
import { EARTH, bounce, chunkScale, dustFromGround, gritFromGround, rockTint, share, spikeHeight, spikeLife, spikeOpen, spikeSpot, type EarthTier } from './earth-fx.ts'
import { constructOn, tall, wide } from './construct-look.ts'
import { surfaceAt } from './terrain.ts'
import { STONE_PARS, STONE_SHADE, stoneMineral } from './stone-shade.ts'
import { EarthDebris } from './earth-debris.ts'
import { GroundFractures } from './ground-fracture.ts'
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
      .replace('#include <common>', '#include <common>\nattribute vec3 aRock;\nvarying vec3 vRock;\nvarying vec3 vRockP;\nvarying vec3 vRockN;\nvarying vec3 vRockM;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vRock = aRock;
vRockP = position;\nvRockN = normal;
        // the same place in metres, so beds and fractures keep their size on a pebble and on a wall
        vec3 ebS = vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));
        #ifdef USE_INSTANCING
        ebS *= vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        #endif
        vRockM = position * ebS;`)
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vRock;
varying vec3 vRockP;
varying vec3 vRockN;
varying vec3 vRockM;
${STONE_PARS}`)
      .replace(
        '#include <map_fragment>',
        `float ebSoil;
        float ebNear = ebStoneNear(vRockM);
        vec4 ebSt;
        {
          vec3 rw = pow(abs(vRockN) + 1e-3, vec3(4.0));
          rw /= rw.x + rw.y + rw.z;
          vec3 rp = vRockP * ${g3(L.triScale)};
          vec4 rc = texture2D(map, rp.zy) * rw.x + texture2D(map, rp.xz + 0.37) * rw.y + texture2D(map, rp.xy + 0.71) * rw.z;
          diffuseColor *= rc;
          float tone = sin(dot(vRockP, vec3(2.1, 3.7, 1.3))) * sin(dot(vRockP, vec3(-3.1, 1.9, 2.7)) + 1.3);
          diffuseColor.rgb *= 1.0 + ${g3(L.toneSwing)} * tone * vec3(1.0, 0.94, 0.86);
          diffuseColor.rgb *= 1.0 - ${g3(L.hollowDark)} * vRock.x;
          diffuseColor.rgb *= 1.0 + ${g3(L.freshLift)} * vRock.y;
          // beds, fractures and quartz (stone-shade.ts)
          ebSt = ebStone(vRockM, vRockN, dot(rc.rgb, vec3(0.333)));
          diffuseColor.rgb *= 1.0 + ${g3(STONE_SHADE.bedTone)} * ebSt.w;
          diffuseColor.rgb *= 1.0 - 0.62 * ebSt.z * ebNear;
          // iron has bled out along some of the beds; others are cold and grey
          diffuseColor.rgb *= mix(vec3(0.88, 0.94, 1.0), vec3(1.3, 0.98, 0.7), smoothstep(-0.2, 0.9, ebSt.w + tone * 0.6));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.4, 0.37), ebSt.y * 0.6 * ebNear);
          // soil: patchy, thickest in the stone's own dark grain
          float soil = clamp(vRock.z * (1.25 - dot(rc.rgb, vec3(0.6))) * 1.2, 0.0, 1.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${L.soil.map(g3).join(', ')}), soil);
          ebSoil = soil;
        }`,
      )
      .replace(
        'vec3 normal = normalize( vNormal );',
        'float ebNl = length( vNormal );\n\tvec3 normal = ebNl > 1e-5 ? vNormal / ebNl : normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) );',
      )
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        // worn and damp in some places, open and dry in others
        roughnessFactor = clamp(roughnessFactor * (0.92 + 0.16 * ebSt.w), 0.05, 1.0);
        roughnessFactor = mix(roughnessFactor, ${g3(STONE_SHADE.quartz)}, ebSt.y * ebNear * (1.0 - ebSoil));`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = ebTilt(normal, -vViewPosition, ebSt.x * ebNear * (1.0 - 0.7 * ebSoil));`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        // The fresh side of a split catches a warm grazing highlight.
        float splitRim = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
        float split = clamp(vRock.y + ebSt.y * 0.6, 0.0, 1.0) * (1.0 - ebSoil);
        reflectedLight.indirectSpecular += vec3(0.54, 0.31, 0.105) * splitRim * split * ebNear;
        ${stoneMineral('ebSt.y', 'vRockM', 'ebNear * (1.0 - ebSoil)')}`)
  }
  mat.customProgramCacheKey = () => 'eb-rock'
}

/**
 * A broken rock (element look pass, 11 Dec): an icosahedron pushed out by smooth 3D noise, then cut by
 * three to five planes so it has the flat split faces of real rubble. Fixed seed per shape. Small rocks
 * (under 0.3 m, drawn by the hundred) stay at the coarse mesh; bigger ones get more faces, boulders and
 * wall blocks most (their ledges and hollows show in the outline). Instanced rocks ask for less.
 */
export function rockGeometry(radius: number, seed = 1, detail = radius < 0.3 ? 1 : radius < 0.85 ? 2 : 3): THREE.BufferGeometry {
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
}

const MAX_RINGS = EARTH.rings

export class EarthVisuals {
  private tier: EarthTier = 'medium'
  private time = 0
  private readonly marks: GroundFractures
  /** dust and pebbles, moved on the graphics card (earth-debris.ts) */
  private readonly debris: EarthDebris
  private readonly chunkMesh: THREE.InstancedMesh
  private readonly tintCol = new THREE.Color()
  private readonly chunks = new VfxPool<Chunk>(EARTH.chunks.high, () => ({
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, ax: 0, ay: 0, az: 0,
    spin: 0, angle: 0, size: 0, t: 0, resting: false, tint: 0, sx: 1, sy: 1, sz: 1,
  }))
  private readonly spikeMesh: THREE.InstancedMesh
  private readonly spot = { angle: 0, dist: 0 }
  private readonly rebound = { vy: 0, keep: 0, rest: false }
  private readonly rings = new VfxPool<SpikeRing>(MAX_RINGS, () => ({
    x: 0, z: 0, n: 0, t: 0,
    ground: new Array(EARTH.spikes.count), angles: new Array(EARTH.spikes.count),
    dists: new Array(EARTH.spikes.count), tilt: new Array(EARTH.spikes.count), size: new Array(EARTH.spikes.count),
  }))
  private readonly m4 = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly q2 = new THREE.Quaternion()
  private readonly ax = new THREE.Vector3()
  private readonly up = new THREE.Vector3(0, 1, 0)
  private readonly p = new THREE.Vector3()
  private readonly s = new THREE.Vector3()
  /** Counts for the test hook. */
  readonly made = { chunks: 0, spikes: 0, cracks: 0, craters: 0, dust: 0 }

  constructor(scene: THREE.Scene, _bus: FxBus) {
    this.marks = new GroundFractures(scene, EARTH.mark.max)
    this.debris = new EarthDebris(scene)
    const most = Math.max(EARTH.chunks.low, EARTH.chunks.medium, EARTH.chunks.high)
    this.chunkMesh = new THREE.InstancedMesh(rockGeometry(1, 3, 2), rockMaterial(), most)
    this.chunkMesh.castShadow = true
    // per-chunk colour from the start (white), so the program never changes when the first tint arrives
    for (let i = 0; i < most; i++) this.chunkMesh.setColorAt(i, this.tintCol.setHex(0xffffff))
    const spikeMat = rockMaterial().clone()
    spikeMat.color.setHex(0xa29c92)
    patchRock(spikeMat)
    this.spikeMesh = new THREE.InstancedMesh(spikeGeometry(), spikeMat, EARTH.spikes.count * MAX_RINGS)
    this.spikeMesh.castShadow = true
    this.spikeMesh.userData.construct = 'spike-ring'
    for (const mesh of [this.chunkMesh, this.spikeMesh]) {
      mesh.count = 0
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.frustumCulled = false
      scene.add(mesh)
    }
  }

  setTier(tier: EarthTier): void {
    this.tier = tier
    this.marks.setTier(tier)
    this.debris.setTier(tier)
  }

  /** How many of a burst to draw on this tier. */
  count(n: number): number {
    // Tim, 13 Dec: every earth move draws more (move-power.ts)
    return share(powerCount('earth', n), this.tier)
  }

  clear(): void {
    this.chunks.length = 0
    this.rings.length = 0
    this.marks.clear()
    this.debris.clear()
    this.chunkMesh.count = this.spikeMesh.count = 0
  }

  // ---------------- marks on the ground ----------------

  /** A crack in the ground `size` m across, its long side along `yaw`. */
  crack(x: number, z: number, size: number, yaw: number): void {
    this.marks.add(x, z, size * 1.25, 0, this.time, this.groundTint(x, z), size * 1.6, yaw)
    this.made.cracks++
  }

  /** A crater `size` m across. */
  crater(x: number, z: number, size: number): void {
    this.marks.add(x, z, size * 1.3, 1, this.time, this.groundTint(x, z))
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
      this.debris.dust(x + Math.cos(a) * 0.3, g + 0.2 + Math.random() * 0.4, z + Math.sin(a) * 0.3, Math.cos(a) * sp, 0.5 + Math.random() * 1.6, Math.sin(a) * sp,
        1.5 + Math.random() * 1.4, (26 + Math.random() * 22) * size, col, g)
    }
    this.made.dust += k
  }

  /** One dust puff (a trail, a kick off a foot or a blade). */
  puff(x: number, y: number, z: number, vx: number, vy: number, vz: number, size = 1): void {
    const g = surfaceAt(x, z)
    this.cloud(x, y, z, vx, vy, vz, 1 + Math.random() * 0.8, (18 + Math.random() * 14) * size, dustFromGround(this.groundTint(x, z)), g)
  }

  /** One billow of dust as asked (Trial 2's stones throw theirs through this): `size` in the particles' own units, 60 a metre. */
  cloud(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, hex: number, floor: number): void {
    this.debris.dust(x, y, z, vx, vy, vz, life, size, hex, floor)
    this.made.dust++
  }

  /** Pebbles and crumbs of soil thrown out of the ground: they fly, bounce once and lie where they stop. */
  grit(x: number, y: number, z: number, n: number, speed: number, up = 3): void {
    const g = surfaceAt(x, z)
    const ground = this.groundTint(x, z)
    for (let i = 0; i < this.count(n); i++) {
      const a = Math.random() * Math.PI * 2
      const sp = speed * (0.4 + Math.random() * 0.8)
      const soil = Math.random() < 0.55
      this.debris.pebble(x, y, z, Math.cos(a) * sp, up * (0.5 + Math.random()), Math.sin(a) * sp, 0.02 + Math.random() ** 2 * 0.055, soil ? gritFromGround(ground, Math.random()) : rockTint(ground), g, !soil)
    }
  }

  // ---------------- rock chunks ----------------

  /**
   * Rock chunks thrown from (x, y, z): `n` of them (before the tier), about `size` m across, flying out
   * at about `speed` m/s and `up` m/s upward; aimed along (dirX, dirZ) when given, else all round.
   */
  chunksAt(x: number, y: number, z: number, n: number, size: number, speed: number, up: number, dirX = 0, dirZ = 0): void {
    const k = Math.min(EARTH.chunks[this.tier], Math.max(1, Math.round(n * EARTH.tierShare[this.tier])))
    const tint = rockTint(this.groundTint(x, z))
    for (let i = 0; i < k; i++) {
      const a = Math.random() * Math.PI * 2
      const sp = speed * (0.4 + Math.random() * 0.8)
      const c = this.chunks.acquire(EARTH.chunks[this.tier])
      c.x = x
      c.y = y
      c.z = z
      c.vx = Math.cos(a) * sp + dirX * speed
      c.vy = up * (0.6 + Math.random() * 0.7)
      c.vz = Math.sin(a) * sp + dirZ * speed
      c.ax = Math.random() - 0.5
      c.ay = Math.random() - 0.5
      c.az = Math.random() - 0.5
      c.spin = 4 + Math.random() * 8
      c.angle = Math.random() * 6
      c.size = size * (0.45 + Math.random() * 0.6)
      c.t = 0
      c.resting = false
      c.tint = tint
      chunkShape(Math.random(), Math.random(), c)
    }
    // each stone brings a spray of its own splinters
    const g = surfaceAt(x, z)
    for (let i = this.count(n * 1.5); i > 0; i--) {
      const a = Math.random() * Math.PI * 2
      const sp = speed * (0.5 + Math.random() * 1.1)
      this.debris.pebble(x, y, z, Math.cos(a) * sp + dirX * speed, up * (0.6 + Math.random()), Math.sin(a) * sp + dirZ * speed, size * (0.07 + Math.random() ** 2 * 0.16), tint, g, true)
    }
    this.made.chunks += k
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
    const ring = this.rings.acquire()
    ring.x = x
    ring.z = z
    ring.n = n
    ring.t = 0
    for (let i = 0; i < n; i++) {
      const s = spikeSpot(i, n, radius, Math.random(), this.spot)
      ring.angles[i] = s.angle
      ring.dists[i] = s.dist
      ring.ground[i] = surfaceAt(x + Math.sin(s.angle) * s.dist, z + Math.cos(s.angle) * s.dist)
      // spikes lean outward, away from the slam
      ring.tilt[i] = 0.25 + Math.random() * 0.25
      ring.size[i] = scale * (0.75 + Math.random() * 0.5)
    }
    this.made.spikes += n
  }

  // ---------------- every frame ----------------

  update(dt: number, time: number): void {
    this.time = time
    this.updateChunks(dt)
    this.updateSpikes(dt)
    this.marks.update(time)
    this.debris.update(dt)
  }

  private updateChunks(dt: number): void {
    if (this.chunks.length === 0 && this.chunkMesh.count === 0) return
    for (let i = this.chunks.length - 1; i >= 0; i--) {
      const c = this.chunks.slots[i]
      c.t += dt
      if (c.t >= EARTH.chunk.life) {
        this.chunks.release(i)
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
        const b = bounce(c.vy, this.rebound)
        c.vy = b.vy
        c.vx *= b.keep
        c.vz *= b.keep
        c.spin *= 0.6
        if (b.rest && Math.hypot(c.vx, c.vz) < 0.8) c.resting = true
        // a small puff of dust where it lands hard
        if (!b.rest && Math.random() < 0.5) this.puff(c.x, floor, c.z, c.vx * 0.2, 0.3, c.vz * 0.2, 0.5)
      }
    }
    for (let i = 0; i < this.chunks.length; i++) {
      const c = this.chunks.slots[i]
      this.ax.set(c.ax, c.ay, c.az).normalize()
      this.q.setFromAxisAngle(this.ax, c.angle)
      const k = chunkScale(c.t)
      this.p.set(c.x, c.y - (1 - k) * c.size * 0.6, c.z)
      const sc = c.size * (0.4 + 0.6 * k)
      this.s.set(sc * c.sx, sc * c.sy, sc * c.sz)
      this.chunkMesh.setMatrixAt(i, this.m4.compose(this.p, this.q, this.s))
      this.chunkMesh.setColorAt(i, this.tintCol.setHex(c.tint))
    }
    this.chunkMesh.instanceMatrix.needsUpdate = true
    if (this.chunkMesh.instanceColor) this.chunkMesh.instanceColor.needsUpdate = true
    this.chunkMesh.count = this.chunks.length
  }

  private updateSpikes(dt: number): void {
    if (this.rings.length === 0 && this.spikeMesh.count === 0) return
    for (let i = this.rings.length - 1; i >= 0; i--) {
      this.rings.slots[i].t += dt
      if (this.rings.slots[i].t >= spikeLife(this.rings.slots[i].n)) this.rings.release(i)
    }
    // a one-on-one (construct-look.ts): the spikes stand far taller and thicker, and part toward a close camera
    const big = constructOn()
    const kh = tall('ring')
    const kw = wide('ring')
    let k = 0
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings.slots[i]
      const view = big ? Math.atan2(this.viewX - r.x, this.viewZ - r.z) : 0
      const viewD = big ? Math.hypot(this.viewX - r.x, this.viewZ - r.z) : 0
      for (let j = 0; j < r.n; j++, k++) {
        const h = spikeHeight(r.t, j)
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
    this.spikeMesh.count = k
    this.spikeMesh.instanceMatrix.needsUpdate = true
  }

  /** Live counts (test hook). */
  info(): { chunks: number; spikes: number; puffs: number; pebbles: number; fractures: number } {
    let spikes = 0
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings.slots[i]
      for (let j = 0; j < r.n; j++) if (spikeHeight(r.t, j) > 0) spikes++
    }
    return { chunks: this.chunks.length, spikes, ...this.debris.live(), fractures: this.marks.live() }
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

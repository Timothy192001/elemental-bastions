// The Drowned Field's look (Trial mode; layout in trial-field.ts). Built by world.ts on a map with `trial`, all in
// one group at world height (`userData.onTerrain`), so a map switch frees it with the rest of the world:
// - Fogline's field kit (public/trial/fl_field.glb, CC0): shattered trees, broken fence runs,
//   merged per material (a few draw calls), loaded after the field is up (its farmhouses are not used any more)
// - flooded craters: clear shallow water that mirrors the sky and thins out to nothing at the shore (the wet ground round
//   it is the ground's own, arena-set.ts `dampAt`)
// - the samurai duelling ground: the sacred rope (shimenawa) on posts round the ring with paper zigzags (shide),
//   two red torii, nobori banners in the four elements' colours, iron braziers with flickering flames, stone lanterns
// Since 17 Dec the field stands under a clear midday sun (Tim: the misty look read grey and dim on his phone): the
// mist sheets, the ring's black mud floor and the hollows' mud are gone; the grass is painted by world.ts.
import * as THREE from 'three'
import { buildArenaAir } from './arena-air.ts'
import { SKIES, sunDirection } from './sky.ts'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { weathered } from './arena-set-visuals.ts'
import { meadowSolids, toriiPosts } from './arena-set.ts'
import { rockDetail, useScannedRock } from './nature.ts'
import { heightAt, surfaceAt } from './terrain.ts'
import { TRIAL, meadowRocks, ropeDrop, ropePosts, trialLayout, type Crater, type TrialProp } from './trial-field.ts'

export interface TrialLooks {
  group: THREE.Group
  /** what stands in the way: the torii's pillars, the outcrops */
  solids: { x: number; z: number; r: number }[]
  update(time: number): void
  info(): { kit: number; craters: number; flames: number }
}

const BASE = (): string => (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? './'

/** Element colours for the banners (fire, water, earth, air). */
const BANNER = [0xb8321e, 0x2a5f9e, 0x3f7a35, 0xd9d6c8]

/** Trial 2's meadow: rocky outcrops where the ruined farmhouses stood, clear of the pools and of the fight. */
function addMeadowRocks(group: THREE.Group): void {
  const list = meadowRocks()
  const rocks = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(1),
    new THREE.MeshStandardMaterial({ color: 0x82796a, roughness: 0.95 }),
    list.length,
  )
  const stone = new THREE.Object3D()
  list.forEach((r, i) => {
    stone.position.set(r.x, heightAt(r.x, r.z), r.z)
    stone.rotation.set(0, r.yaw, r.tip)
    stone.scale.set(r.r, r.r * r.tall, r.r * 0.85)
    stone.updateMatrix()
    rocks.setMatrixAt(i, stone.matrix)
  })
  rocks.name = 'trial-outcrops'
  rocks.castShadow = rocks.receiveShadow = true
  useScannedRock(rocks, 'rock_09', 1.7)
  group.add(rocks)
}

/**
 * The craters' water as one mesh: a grid of rings per pool whose vertices know how deep the water is there (over the
 * ground as it is drawn), so it thins out to nothing at the shore: no hard line where water meets land. It blends as
 * `one, one minus alpha`: the sky's reflection stays whole however clear the water under it is.
 */
function craterWater(craters: readonly Crater[]): { mesh: THREE.Mesh; time: { value: number } } {
  const RINGS = 9
  const SEGS = 36
  const pos: number[] = []
  const deep: number[] = []
  const idx: number[] = []
  for (const k of craters) {
    const y = heightAt(k.x, k.z) + k.water
    const first = pos.length / 3
    for (let i = 0; i <= RINGS; i++) {
      for (let j = 0; j < SEGS; j++) {
        const a = (j / SEGS) * Math.PI * 2
        const r = (i / RINGS) * k.r * 1.25
        const x = k.x + Math.sin(a) * r
        const z = k.z + Math.cos(a) * r
        pos.push(x, y, z)
        deep.push(y - surfaceAt(x, z))
        if (i === RINGS) continue
        const p = first + i * SEGS + j
        const q = first + i * SEGS + ((j + 1) % SEGS)
        idx.push(p, p + SEGS, q + SEGS, p, q + SEGS, q)
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
  g.setAttribute('aDeep', new THREE.Float32BufferAttribute(deep, 1))
  g.setIndex(idx)
  const time = { value: 0 }
  const mat = new THREE.MeshStandardMaterial({ color: 0x1b2a22, roughness: 0.07, metalness: 0, envMapIntensity: 1.7, transparent: true, depthWrite: false, premultipliedAlpha: true })
  const noise = rockDetail().tPatch
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = time
    sh.uniforms.tPatch = noise
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aDeep;\nvarying float vDeep;\nvarying vec3 vTrialW;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvDeep = aDeep;\nvTrialW = (modelMatrix * vec4(transformed, 1.0)).xyz;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform sampler2D tPatch;\nvarying float vDeep;\nvarying vec3 vTrialW;\nfloat gWater;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        if (vDeep < 0.0) discard;
        gWater = smoothstep(0.0, 0.05, vDeep);
        // silt where it laps at the bank
        diffuseColor.rgb = mix(vec3(0.07, 0.06, 0.042), diffuseColor.rgb, smoothstep(0.01, 0.14, vDeep));
        diffuseColor.a = gWater * mix(0.42, 0.95, smoothstep(0.0, 0.2, vDeep));`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          // cat's-paws: two drifting layers of soft noise, stilled near the bank
          vec2 a = vTrialW.xz * 0.21 + vec2(uTime * 0.013, uTime * 0.009);
          vec2 b = vTrialW.zx * 0.37 - vec2(uTime * 0.011, uTime * 0.017);
          float h = texture2D(tPatch, a).r + texture2D(tPatch, b).r * 0.6;
          float hx = texture2D(tPatch, a + vec2(0.012, 0.0)).r + texture2D(tPatch, b + vec2(0.0, 0.012)).r * 0.6;
          float hz = texture2D(tPatch, a + vec2(0.0, 0.012)).r + texture2D(tPatch, b + vec2(0.012, 0.0)).r * 0.6;
          normal = normalize(normal + (viewMatrix * vec4(vec3(h - hx, 0.0, h - hz) * 0.45 * smoothstep(0.0, 0.2, vDeep), 0.0)).xyz);
        }`,
      )
      .replace(
        '#include <opaque_fragment>',
        `// seen flat along the surface it is all sky; looking down you see the bed
        float fres = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 2.0);
        diffuseColor.a = max(diffuseColor.a, gWater * min(0.96, fres * 1.3));
        #include <opaque_fragment>`,
      )
  }
  mat.customProgramCacheKey = () => 'eb-trial-water'
  const mesh = new THREE.Mesh(g, mat)
  mesh.receiveShadow = true
  mesh.renderOrder = 1
  mesh.name = 'trial-water'
  return { mesh, time }
}

/** `meadow`: only the ground, its pools and the outcrops (Trial 2); else the whole samurai duelling ground. */
export function buildTrialField(scene: THREE.Scene, meadow = false): TrialLooks {
  const group = new THREE.Group()
  group.name = 'trial-field'
  group.userData.onTerrain = true
  scene.add(group)
  const layout = trialLayout()

  // ---- crater water: shallow and clear at its edge, dark in the middle, a mirror for the sky ----
  const water = craterWater(layout.craters)
  group.add(water.mesh)

  // Trial 2's meadow stops here: no ring to build and no field kit to fetch
  if (meadow) {
    addMeadowRocks(group)
    const sky = SKIES.canyon
    const air = buildArenaAir(group, sunDirection(sky), new THREE.Color(sky.sunColor))
    return {
      group,
      solids: meadowSolids(),
      update(time) {
        water.time.value = time
        air(time)
      },
      info: () => ({ kit: 0, craters: layout.craters.length, flames: 0 }),
    }
  }

  // ---- the samurai duelling ground (vertex-coloured parts merged into one mesh) ----
  const parts: THREE.BufferGeometry[] = []
  const add = (g: THREE.BufferGeometry, color: number, m: THREE.Matrix4): void => {
    const geo = (g.index ? g.toNonIndexed() : g).applyMatrix4(m)
    const c = new THREE.Color(color)
    const n = geo.getAttribute('position').count
    const cols = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      // a little grime towards the ground
      const y = geo.getAttribute('position').getY(i)
      const k = 0.78 + 0.22 * Math.min(1, Math.max(0, (y - m.elements[13]) / 1.5))
      cols[i * 3] = c.r * k
      cols[i * 3 + 1] = c.g * k
      cols[i * 3 + 2] = c.b * k
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3))
    for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'color'].includes(k)) geo.deleteAttribute(k)
    parts.push(geo)
  }
  const at = (x: number, y: number, z: number, yaw = 0, sx = 1, sy = 1, sz = 1, tilt = 0): THREE.Matrix4 =>
    new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, yaw, 0, 'YXZ')), new THREE.Vector3(sx, sy, sz))
  const post = new THREE.CylinderGeometry(0.09, 0.11, 1, 7)
  const box = new THREE.BoxGeometry(1, 1, 1)
  const WOOD = 0x5a4632
  const ROPE = 0xc9b27a
  const PAPER = 0xf0ede2
  const LACQUER = 0xa8281c
  const BLACK = 0x1d1a18

  // the rope ring: posts, then a twisted straw rope sagging between them, paper zigzags hanging off it
  const posts = ropePosts()
  for (const p of posts) add(post, WOOD, at(p.x, heightAt(p.x, p.z) + 0.55, p.z, 0, 1, 1.4, 1))
  for (let i = 0; i < posts.length; i++) {
    const a = posts[i]
    const b = posts[(i + 1) % posts.length]
    const pts: THREE.Vector3[] = []
    for (let u = 0; u <= 1.0001; u += 0.1) {
      const x = a.x + (b.x - a.x) * u
      const z = a.z + (b.z - a.z) * u
      pts.push(new THREE.Vector3(x, heightAt(x, z) + ropeDrop(u), z))
    }
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.065, 5, false), ROPE, new THREE.Matrix4())
    // one zigzag of paper in the middle of each span
    const m = pts[5]
    const yaw = Math.atan2(b.x - a.x, b.z - a.z) + Math.PI / 2
    for (let s = 0; s < 3; s++) add(box, PAPER, at(m.x + Math.sin(yaw) * 0.02, m.y - 0.12 - s * 0.13, m.z + Math.cos(yaw) * 0.02, yaw + (s % 2 ? 0.25 : -0.25), 0.16, 0.12, 0.01))
  }

  // torii: two pillars, the tie beam (nuki) and the curved top beam (kasagi) over a black cap
  for (const t of TRIAL.torii) {
    const y = heightAt(t.x, t.z)
    const cx = Math.cos(t.yaw)
    const sx = Math.sin(t.yaw)
    for (const side of [-1, 1]) add(new THREE.CylinderGeometry(0.24, 0.3, 5.2, 10), LACQUER, at(t.x + cx * side * 2.6, y + 2.6, t.z - sx * side * 2.6, t.yaw))
    for (const side of [-1, 1]) add(new THREE.CylinderGeometry(0.36, 0.4, 0.5, 10), BLACK, at(t.x + cx * side * 2.6, y + 0.25, t.z - sx * side * 2.6, t.yaw))
    add(box, LACQUER, at(t.x, y + 4.1, t.z, t.yaw, 6.4, 0.32, 0.28))
    // the top beam: a few boxes stepping up at the ends, the classic upswept line
    for (let s = -4; s <= 4; s++) {
      const u = s / 4
      add(box, LACQUER, at(t.x + cx * u * 3.6, y + 4.95 + 0.18 * u * u, t.z - sx * u * 3.6, t.yaw, 0.92, 0.36, 0.5))
      add(box, BLACK, at(t.x + cx * u * 3.7, y + 5.2 + 0.2 * u * u, t.z - sx * u * 3.7, t.yaw, 0.95, 0.14, 0.62))
    }
    add(box, LACQUER, at(t.x, y + 4.55, t.z, t.yaw, 0.3, 0.75, 0.24))
  }

  // nobori banners round the ring: a pole and a tall cloth, the four elements in turn
  const clothParts: THREE.BufferGeometry[] = []
  for (let i = 0; i < TRIAL.banners; i++) {
    const a = ((i + 0.5) / TRIAL.banners) * Math.PI * 2
    const x = Math.sin(a) * TRIAL.bannerR
    const z = Math.cos(a) * TRIAL.bannerR
    const y = heightAt(x, z)
    add(new THREE.CylinderGeometry(0.05, 0.06, 4.6, 6), BLACK, at(x, y + 2.3, z))
    add(box, BLACK, at(x + Math.cos(a) * 0.35, y + 4.45, z - Math.sin(a) * 0.35, -a + Math.PI / 2, 0.75, 0.05, 0.05))
    const cloth = new THREE.PlaneGeometry(0.7, 3.2, 1, 6)
    const g = cloth.applyMatrix4(at(x + Math.cos(a) * 0.38, y + 2.85, z - Math.sin(a) * 0.38, a))
    const col = new THREE.Color(BANNER[i % 4])
    const n = g.getAttribute('position').count
    const cols = new Float32Array(n * 3)
    for (let v = 0; v < n; v++) {
      // a pale band at the top, the element's colour below
      const top = g.getAttribute('position').getY(v) > y + 4.1
      const c = top ? new THREE.Color(PAPER) : col
      cols.set([c.r, c.g, c.b], v * 3)
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3))
    g.deleteAttribute('uv')
    clothParts.push(g.toNonIndexed())
  }

  // braziers: three iron legs and a bowl; the flame is its own mesh (flickered in update)
  const flames: THREE.Mesh[] = []
  // a flame: white-yellow at the bowl to deep orange, licking and fading to the tip (own shader, no fog,
  // normal blend so the pale mist does not wash it out)
  const flameU = { uTime: { value: 0 } }
  const flameMat = new THREE.ShaderMaterial({
    uniforms: flameU,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `varying vec2 vUv; varying float vSide; uniform float uTime;
      void main() { vUv = uv; vec3 p = position;
        float t = uv.y; float w = sin(uTime * 9.0 + uv.x * 18.85) * 0.06 * t + sin(uTime * 5.3 + p.y * 6.0) * 0.05 * t;
        p.x += w; p.z += cos(uTime * 7.1 + uv.x * 12.57) * 0.05 * t;
        vec4 mv = modelViewMatrix * vec4(p, 1.0); vSide = abs(normalize(normalMatrix * normal).z);
        gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec2 vUv; varying float vSide; uniform float uTime;
      void main() { float t = vUv.y;
        float lick = 0.5 + 0.5 * sin(vUv.x * 25.13 + uTime * 11.0 - t * 9.0);
        float a = (1.0 - smoothstep(0.35 + 0.35 * lick, 1.0, t)) * (0.45 + 0.55 * vSide);
        vec3 c = mix(vec3(1.0, 0.93, 0.6), vec3(1.0, 0.45, 0.08), smoothstep(0.0, 0.45, t));
        c = mix(c, vec3(0.75, 0.16, 0.03), smoothstep(0.5, 0.95, t));
        if (a < 0.02) discard;
        gl_FragColor = vec4(c * 1.4, a * 0.92); }`,
  })
  flameMat.customProgramCacheKey = () => 'eb-trial-flame'
  for (const b of TRIAL.braziers) {
    const y = heightAt(b.x, b.z)
    for (let l = 0; l < 3; l++) {
      const a = (l / 3) * Math.PI * 2
      add(box, BLACK, at(b.x + Math.sin(a) * 0.3, y + 0.55, b.z + Math.cos(a) * 0.3, a, 0.06, 1.1, 0.06, 0.25))
    }
    add(new THREE.CylinderGeometry(0.55, 0.3, 0.38, 12, 1, true), 0x2a2622, at(b.x, y + 1.2, b.z))
    add(new THREE.CylinderGeometry(0.45, 0.45, 0.08, 12), 0x8a3a12, at(b.x, y + 1.3, b.z))
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.4, 1.2, 16, 6, true), flameMat)
    f.position.set(b.x, y + 1.85, b.z)
    f.userData.base = f.position.y
    f.name = 'trial-flame'
    group.add(f)
    flames.push(f)
  }
  // two warm lights from the braziers at the torii ends (always on, so no shader rebuilds)
  for (const z of [28, -28]) {
    const l = new THREE.PointLight(0xff8a3a, 9, 16, 2)
    l.position.set(0, heightAt(0, z) + 2.2, z)
    group.add(l)
  }

  // stone lanterns between the banners, outside the rope
  for (let i = 0; i < TRIAL.lanterns; i++) {
    const a = (i / TRIAL.lanterns) * Math.PI * 2 + 0.3
    const x = Math.sin(a) * TRIAL.lanternR
    const z = Math.cos(a) * TRIAL.lanternR
    if (TRIAL.torii.some((t) => Math.hypot(t.x - x, t.z - z) < 4)) continue
    const y = heightAt(x, z)
    const STONE = 0x7d7a72
    add(new THREE.CylinderGeometry(0.42, 0.5, 0.25, 8), STONE, at(x, y + 0.12, z))
    add(new THREE.CylinderGeometry(0.12, 0.14, 0.9, 8), STONE, at(x, y + 0.7, z))
    add(box, STONE, at(x, y + 1.25, z, a, 0.55, 0.2, 0.55))
    add(box, 0xffd79a, at(x, y + 1.55, z, a, 0.34, 0.4, 0.34))
    add(new THREE.ConeGeometry(0.55, 0.35, 4), STONE, at(x, y + 1.95, z, a + Math.PI / 4))
  }

  const groundMat = weathered(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 }), 0.25, 0.55)
  const dressing = new THREE.Mesh(mergeGeometries(parts, false)!, groundMat)
  for (const p of parts) p.dispose()
  dressing.castShadow = true
  dressing.receiveShadow = true
  dressing.name = 'trial-dressing'
  group.add(dressing)
  const clothMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide })
  const cloth = new THREE.Mesh(mergeGeometries(clothParts, false)!, clothMat)
  for (const p of clothParts) p.dispose()
  cloth.castShadow = true
  cloth.name = 'trial-banners'
  group.add(cloth)

  // ---- Fogline's field kit: loaded after the field stands, merged per material ----
  let kitMeshes = 0
  void new GLTFLoader()
    .loadAsync(`${BASE()}trial/fl_field.glb`)
    .then((g) => {
      if (!group.parent) return // the map was left while it loaded
      g.scene.updateMatrixWorld(true)
      const kinds = new Map<string, Map<THREE.Material, THREE.BufferGeometry[]>>()
      for (const node of g.scene.children) {
        const inv = new THREE.Matrix4().makeTranslation(-node.position.x, -node.position.y, -node.position.z)
        const by = new Map<THREE.Material, THREE.BufferGeometry[]>()
        node.traverse((n) => {
          const m = n as THREE.Mesh
          if (!m.isMesh) return
          const geo = m.geometry.clone().applyMatrix4(inv.clone().multiply(m.matrixWorld))
          for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k)
          const l = by.get(m.material as THREE.Material) ?? []
          l.push(geo.index ? geo.toNonIndexed() : geo)
          by.set(m.material as THREE.Material, l)
        })
        kinds.set(node.name, by)
      }
      const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>()
      for (const p of layout.props) {
        // the farmhouses gave way to the shrine's precinct wall (arena-set.ts)
        if (p.kind.startsWith('ruin')) continue
        const kind: TrialProp = p.kind
        const snag = kind.startsWith('snag')
        const m4 = at(p.x, heightAt(p.x, p.z) - (snag ? 0.15 : 0.05), p.z, p.yaw, p.s, p.s, p.s, p.tipX)
        for (const [mat, l] of kinds.get(kind) ?? []) {
          const list = byMat.get(mat) ?? []
          for (const geo of l) list.push(geo.clone().applyMatrix4(m4))
          byMat.set(mat, list)
        }
      }
      for (const [mat, list] of byMat) {
        const geo = mergeGeometries(list, false)
        for (const x of list) x.dispose()
        if (!geo) continue
        const sm = mat as THREE.MeshStandardMaterial
        sm.envMapIntensity = 0.5
        const mesh = new THREE.Mesh(geo, sm)
        mesh.name = 'trial-kit'
        mesh.castShadow = true
        mesh.receiveShadow = true
        mesh.matrixAutoUpdate = false
        group.add(mesh)
        kitMeshes++
      }
      for (const by of kinds.values()) for (const l of by.values()) for (const x of l) x.dispose()
    })
    .catch((e) => console.warn('trial field kit', e))

  return {
    group,
    solids: toriiPosts(),
    update(time: number) {
      water.time.value = time
      flameU.uTime.value = time
      for (let i = 0; i < flames.length; i++) {
        const f = flames[i]
        const k = 0.85 + 0.15 * Math.sin(time * 13 + i * 2.1) * Math.sin(time * 7.3 + i)
        f.scale.set(1, k, 1)
        f.position.y = (f.userData.base as number) + (k - 1) * 0.3
      }
    },
    info() {
      return { kit: kitMeshes, craters: layout.craters.length, flames: flames.length }
    },
  }
}

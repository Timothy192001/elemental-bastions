// The Drowned Field's look (Trial mode; layout in trial-field.ts). Built by world.ts on a map with `trial`, all in
// one group at world height (`userData.onTerrain`), so a map switch frees it with the rest of the world:
// - Fogline's field kit (public/trial/fl_field.glb, CC0): shattered trees, broken fence runs, burnt farmhouses,
//   merged per material (a few draw calls), loaded after the field is up
// - flooded craters: still water in each crater that mirrors the sky, its edge traced where the ground rises over it
// - torn earth (Poly Haven mud_forest, CC0) round each crater's lip, faded at the edge
// - the samurai duelling ground: the sacred rope (shimenawa) on posts round the ring with paper zigzags (shide),
//   two red torii, nobori banners in the four elements' colours, iron braziers with flickering flames, stone lanterns
// Since 17 Dec the field stands under a clear midday sun (Tim: the misty look read grey and dim on his phone): the
// mist sheets, the ring's black mud floor and the hollows' mud are gone; the grass is painted by world.ts.
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { useScannedRock } from './nature.ts'
import { heightAt } from './terrain.ts'
import { TRIAL, mulberry, ropeDrop, ropePosts, trialLayout, type TrialProp } from './trial-field.ts'

export interface TrialLooks {
  group: THREE.Group
  update(time: number): void
  info(): { kit: number; craters: number; flames: number }
}

const BASE = (): string => (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? './'

/** Element colours for the banners (fire, water, earth, air). */
const BANNER = [0xb8321e, 0x2a5f9e, 0x3f7a35, 0xd9d6c8]

/** The old farmhouse sites are clear of pools and well outside the fight. */
function addMeadowRocks(group: THREE.Group): void {
  const random = mulberry(TRIAL.seed)
  const sizes = [1, 0.58, 0.32]
  const rocks = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(1),
    new THREE.MeshStandardMaterial({ color: 0x82796a, roughness: 0.95 }),
    TRIAL.ruins.length * sizes.length,
  )
  const stone = new THREE.Object3D()
  let index = 0
  for (const site of TRIAL.ruins) {
    const radius = 1.7 + random() * 1.2
    for (const scale of sizes) {
      const angle = site.yaw + random() * Math.PI * 2
      const offset = scale === 1 ? 0 : radius * (1 + random() * 0.5)
      const x = site.x + Math.sin(angle) * offset
      const z = site.z + Math.cos(angle) * offset
      const r = radius * scale
      stone.position.set(x, heightAt(x, z), z)
      stone.rotation.set(0, angle, random() * 0.4 - 0.2)
      stone.scale.set(r, r * (0.65 + random() * 0.45), r * 0.85)
      stone.updateMatrix()
      rocks.setMatrixAt(index++, stone.matrix)
    }
  }
  rocks.name = 'trial-outcrops'
  rocks.castShadow = rocks.receiveShadow = true
  useScannedRock(rocks, 'rock_09', 1.7)
  group.add(rocks)
}

export function buildTrialField(scene: THREE.Scene, openMeadow = false): TrialLooks {
  const group = new THREE.Group()
  group.name = 'trial-field'
  group.userData.onTerrain = true
  scene.add(group)
  const layout = trialLayout()
  const tex = new THREE.TextureLoader()
  const wetCol = tex.load(`${BASE()}trial/tr_wet_col.jpg`)
  wetCol.colorSpace = THREE.SRGBColorSpace
  const wetNor = tex.load(`${BASE()}trial/tr_wet_nor.jpg`)
  for (const t of [wetCol, wetNor]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.anisotropy = 4
  }

  // ---- wet mud: a disc of ground-following grid per hollow and per crater lip, alpha fading at the edge ----
  const mudParts: THREE.BufferGeometry[] = []
  const disc = (cx: number, cz: number, r: number, lift: number): THREE.BufferGeometry => {
    const rings = 7
    const segs = 28
    const pos: number[] = []
    const uv: number[] = []
    const col: number[] = []
    const idx: number[] = []
    for (let i = 0; i <= rings; i++) {
      const rr = (i / rings) * r
      for (let j = 0; j < segs; j++) {
        const a = (j / segs) * Math.PI * 2
        // a ragged edge, so the patches never read as circles
        const wob = i === rings ? 0.82 + 0.3 * Math.abs(Math.sin(a * 3 + cx) * Math.cos(a * 2 + cz)) : 1
        const x = cx + Math.sin(a) * rr * wob
        const z = cz + Math.cos(a) * rr * wob
        pos.push(x, heightAt(x, z) + lift, z)
        uv.push(x / 5, z / 5)
        const edge = i / rings
        const k = edge < 0.6 ? 1 : 1 - (edge - 0.6) / 0.4
        col.push(1, 1, 1, k * 0.95)
        if (i === 0) break
      }
    }
    // centre is vertex 0, then rings of `segs`
    for (let j = 0; j < segs; j++) idx.push(0, 1 + j, 1 + ((j + 1) % segs))
    for (let i = 1; i < rings; i++) {
      const a0 = 1 + (i - 1) * segs
      const b0 = 1 + i * segs
      for (let j = 0; j < segs; j++) {
        const j1 = (j + 1) % segs
        idx.push(a0 + j, b0 + j, b0 + j1, a0 + j, b0 + j1, a0 + j1)
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4))
    g.setIndex(idx)
    g.computeVertexNormals()
    return g
  }
  // torn brown earth round each crater's lip (the hollows are grass dips; the ring's floor is the painted ground)
  for (const k of layout.craters) mudParts.push(disc(k.x, k.z, k.r * 1.3, 0.05))
  const mudGeo = mergeGeometries(mudParts, false)!
  for (const p of mudParts) p.dispose()
  const mudMat = new THREE.MeshStandardMaterial({
    map: wetCol,
    normalMap: wetNor,
    normalScale: new THREE.Vector2(0.8, 0.8),
    // the photo is very dark (it was a black mirror under the old grey sky): lifted to read as dry brown earth
    color: new THREE.Color(2.6, 2.6, 2.4),
    roughness: 0.8,
    metalness: 0,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
  const mud = new THREE.Mesh(mudGeo, mudMat)
  mud.receiveShadow = true
  mud.renderOrder = 1
  mud.name = 'trial-mud'
  group.add(mud)

  // ---- crater water: still, clear and dark, a mirror for the blue sky ----
  const waterParts: THREE.BufferGeometry[] = []
  for (const k of layout.craters) {
    const floor = heightAt(k.x, k.z)
    const y = floor + k.water
    const segs = 32
    const pos = [k.x, y, k.z]
    for (let j = 0; j < segs; j++) {
      const a = (j / segs) * Math.PI * 2
      // walk out until the ground rises over the water, then a little further (the edge tucks under the bank)
      let d = 0.2
      while (d < k.r * 1.2 && heightAt(k.x + Math.sin(a) * d, k.z + Math.cos(a) * d) < y) d += 0.1
      d += 0.25
      pos.push(k.x + Math.sin(a) * d, y, k.z + Math.cos(a) * d)
    }
    const idx: number[] = []
    for (let j = 0; j < segs; j++) idx.push(0, 1 + j, 1 + ((j + 1) % segs))
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setIndex(idx)
    g.computeVertexNormals()
    // faces must point up
    const n = g.getAttribute('normal')
    for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0)
    waterParts.push(g)
  }
  const waterMat = new THREE.MeshStandardMaterial({ color: 0x24403c, roughness: 0.06, metalness: 0.1, envMapIntensity: 1.1 })
  const waterU = { uTime: { value: 0 } }
  waterMat.onBeforeCompile = (sh) => {
    // a slow ripple in the reflection, so the water lives
    sh.uniforms.uTime = waterU.uTime
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTrialW;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvTrialW = (modelMatrix * vec4(transformed, 1.0)).xyz;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying vec3 vTrialW;')
      .replace(
        '#include <normal_fragment_maps>',
        '#include <normal_fragment_maps>\n  normal = normalize(normal + vec3(sin(vTrialW.x * 3.1 + uTime * 1.3) * 0.025, 0.0, cos(vTrialW.z * 2.7 - uTime * 1.1) * 0.025));',
      )
  }
  waterMat.customProgramCacheKey = () => 'eb-trial-water'
  const water = new THREE.Mesh(mergeGeometries(waterParts, false)!, waterMat)
  for (const p of waterParts) p.dispose()
  water.receiveShadow = true
  water.name = 'trial-water'
  group.add(water)

  // Trial 2 keeps the flooded hollows. Skip building the ring and fetching the ruined field kit.
  if (openMeadow) {
    addMeadowRocks(group)
    return {
      group,
      update(time) { waterU.uTime.value = time },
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

  const groundMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.05 })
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
        if (sm.name === 'brick') {
          // the brick photo is a strong orange in full sun: weathered and soot-stained instead (burnt farmhouses)
          sm.onBeforeCompile = (sh) => {
            sh.fragmentShader = sh.fragmentShader.replace(
              '#include <map_fragment>',
              '#include <map_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), 0.35) * vec3(0.8, 0.72, 0.64);',
            )
          }
          sm.customProgramCacheKey = () => 'eb-trial-brick'
        }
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
    update(time: number) {
      waterU.uTime.value = time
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

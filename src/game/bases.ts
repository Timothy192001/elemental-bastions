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
import { RING, STONE_LOOK, at, hugSpots, landmarks, ringBlocks } from './base-plan.ts'
import { heightAt } from './terrain.ts'
import { STORM, WIND_GLSL } from './wind.ts'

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
  return new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map,
    normalMap: normal,
    roughness: look.rough,
    metalness: 0,
    vertexColors: true,
  })
}

function glowTexture(): THREE.CanvasTexture {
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

// ---------- geometry helpers (all in the base's own frame, y = 0 on the courtyard) ----------

/** A box whose texture repeats once every `tile` metres on every face (BoxGeometry stretches it). */
function box(w: number, h: number, d: number, tile = 1.6): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d)
  const uv = g.getAttribute('uv') as THREE.BufferAttribute
  // face order: +x, -x (d x h), +y, -y (w x d), +z, -z (w x h); 4 vertices each
  const dims: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]
  for (let f = 0; f < 6; f++) {
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k
      uv.setXY(i, (uv.getX(i) * dims[f][0]) / tile, (uv.getY(i) * dims[f][1]) / tile)
    }
  }
  return g
}

/** Set a vertex colour on every vertex (for tinting parts of one merged mesh). Top-facing
 *  vertices above `mossY` can get a second colour (moss on the tops of the walls). */
function tint(g: THREE.BufferGeometry, c: number, moss?: { color: number; y: number; k: number }): THREE.BufferGeometry {
  const pos = g.getAttribute('position') as THREE.BufferAttribute
  const nrm = g.getAttribute('normal') as THREE.BufferAttribute
  const col = new Float32Array(pos.count * 3)
  const a = new THREE.Color(c)
  const b = new THREE.Color(moss ? moss.color : c)
  const t = new THREE.Color()
  for (let i = 0; i < pos.count; i++) {
    let k = 0
    if (moss) k = moss.k * THREE.MathUtils.smoothstep(nrm.getY(i), 0.2, 0.9) * (pos.getY(i) > moss.y ? 1 : 0)
    t.copy(a).lerp(b, k)
    col[i * 3] = t.r
    col[i * 3 + 1] = t.g
    col[i * 3 + 2] = t.b
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  return g
}

function place(g: THREE.BufferGeometry, x: number, y: number, z: number, rotY = 0): THREE.BufferGeometry {
  g.rotateY(rotY)
  g.translate(x, y, z)
  return g
}

/** Only the attributes every part has (so the parts merge). */
function clean(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g
  for (const name of Object.keys(ng.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(name)) ng.deleteAttribute(name)
  if (!ng.getAttribute('color')) tint(ng, 0xffffff)
  return ng
}

class Parts {
  private list: THREE.BufferGeometry[] = []
  add(g: THREE.BufferGeometry): void {
    this.list.push(clean(g))
  }
  mesh(mat: THREE.Material, shadow = true): THREE.Mesh | null {
    if (!this.list.length) return null
    const merged = mergeGeometries(this.list, false)
    if (!merged) return null
    merged.computeBoundingSphere()
    const m = new THREE.Mesh(merged, mat)
    m.castShadow = shadow
    m.receiveShadow = true
    return m
  }
}

/** A square curved roof (pagoda, lantern caps): a 4-sided lathe with flared eaves. */
function roof(r: number, h: number, lip = 0.18): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = []
  for (let i = 0; i <= 6; i++) {
    const t = i / 6
    // eaves turn up at the edge, then the roof curves in to the top
    const rr = r * (1 - t) + 0.05 * r
    const y = h * Math.pow(t, 0.6) + (i === 0 ? lip : 0)
    pts.push(new THREE.Vector2(rr, y))
  }
  pts.unshift(new THREE.Vector2(r * 0.82, 0))
  const g = new THREE.LatheGeometry(pts, 4)
  g.rotateY(Math.PI / 4)
  return g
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
}

/** Build every base's walls and props into the scene. Static meshes sit at y = 0 at the base
 *  centre (world.ts lifts them onto the plateau); moving ones are placed at their world height. */
export function buildBases(scene: THREE.Scene): BaseDecor {
  const colliders: { x: number; z: number; r: number }[] = []
  const wind = { value: 0 }
  const flames: { mesh: THREE.Object3D; phase: number; base: number }[] = []
  const lavaMats: THREE.MeshBasicMaterial[] = []
  const chimes: { obj: THREE.Object3D; phase: number }[] = []
  const falls: THREE.Texture[] = []
  const glints: { mesh: THREE.Mesh; phase: number }[] = []
  const glow = glowTexture()
  const flameMat = new THREE.MeshBasicMaterial({
    map: flameTexture(),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  })

  for (const id of ['earth', 'fire', 'air', 'water'] as ElementId[]) {
    const lay = LAYOUTS[id]
    const look = STONE_LOOK[id]
    const groundY = heightAt(lay.x, lay.z)
    const root = new THREE.Group()
    root.position.set(lay.x, 0, lay.z)
    scene.add(root)
    const stone = new Parts()
    const wood = new Parts()
    const dark = new Parts()
    const mossy = look.moss > 0 ? { color: 0x4f6b2c, y: 0.6, k: look.moss } : undefined

    // --- the wall ring: same spots as before, now the element's stone with a coping on top ---
    for (const b of ringBlocks(lay.yaw)) {
      const p = at(b.a, RING.radius)
      if (b.tall) {
        // gate pillar: a stepped plinth, the shaft and a capital
        stone.add(tint(place(box(1.5, 0.5, 1.5), p.x, 0.25, p.z, b.a), look.color))
        stone.add(tint(place(box(1.15, 2.1, 1.15), p.x, 1.55, p.z, b.a), look.color, mossy))
        stone.add(tint(place(box(1.45, 0.3, 1.45), p.x, 2.75, p.z, b.a), look.cap, mossy))
      } else {
        const heavy = id === 'earth'
        const w = heavy ? 3.25 : 3.05
        const h = heavy ? 1.45 : 1.2
        const d = heavy ? 1.05 : 0.7
        stone.add(tint(place(box(w, h, d), p.x, h / 2, p.z, b.a), look.color, mossy))
        stone.add(tint(place(box(w + 0.16, 0.16, d + 0.2), p.x, h + 0.08, p.z, b.a), look.cap, mossy))
        if (heavy) {
          // granite: big boulders lean on the wall's outer foot
          const q = at(b.a, RING.radius + 0.85)
          const rock = new THREE.DodecahedronGeometry(0.55 + ((b.a * 7) % 0.3), 0)
          rock.scale(1.3, 0.8, 1)
          stone.add(tint(place(rock, q.x, 0.25, q.z, b.a * 3), look.color, { color: 0x4f6b2c, y: 0.2, k: 0.8 }))
        }
      }
    }

    const fwd = lay.yaw

    if (id === 'fire') {
      // lava channels across the courtyard, avoiding the line from the gate to the core
      const lavaGeo = new Parts()
      for (const da of [Math.PI / 4, -Math.PI / 4, (3 * Math.PI) / 4, (-3 * Math.PI) / 4]) {
        const a = fwd + da
        const mid = at(a, 6.3)
        const ch = box(0.42, 0.04, 7.4, 1)
        ch.rotateY(a)
        ch.translate(mid.x, 0.08, mid.z)
        lavaGeo.add(tint(ch, 0xffffff))
        for (const side of [-1, 1]) {
          const e = box(0.18, 0.12, 7.6)
          e.translate(side * 0.3, 0.06, 0)
          e.rotateY(a)
          e.translate(mid.x, 0, mid.z)
          dark.add(tint(e, 0x231c1b))
        }
      }
      const lavaMat = new THREE.MeshBasicMaterial({ color: 0xff6a1a, vertexColors: true })
      lavaMats.push(lavaMat)
      const lm = lavaGeo.mesh(lavaMat, false)
      if (lm) {
        lm.receiveShadow = false
        root.add(lm)
      }
      // braziers hugging the wall, with flames and embers
      const emberSrc: THREE.Vector3[] = []
      for (const s of hugSpots(lay.yaw).filter((_, i) => i % 2 === 0)) {
        stone.add(tint(place(new THREE.CylinderGeometry(0.22, 0.3, 0.9, 8), s.x, 0.45, s.z), 0x2c2524))
        dark.add(tint(place(new THREE.CylinderGeometry(0.5, 0.28, 0.32, 10), s.x, 1.05, s.z), 0x3a2a22))
        dark.add(tint(place(new THREE.CylinderGeometry(0.44, 0.44, 0.06, 10), s.x, 1.2, s.z), 0x200d06))
        const q1 = new THREE.PlaneGeometry(0.85, 1.4)
        const q2 = new THREE.PlaneGeometry(0.85, 1.4).rotateY(Math.PI / 2)
        const fg = mergeGeometries([q1, q2]) as THREE.BufferGeometry
        fg.translate(0, 0.62, 0)
        const fl = new THREE.Mesh(fg, flameMat)
        fl.position.set(lay.x + s.x, groundY + 1.18, lay.z + s.z)
        fl.userData.onTerrain = true
        fl.userData.noAO = true
        scene.add(fl)
        flames.push({ mesh: fl, phase: s.a * 5, base: 1 })
        emberSrc.push(new THREE.Vector3(lay.x + s.x, groundY + 1.5, lay.z + s.z))
      }
      // the forge behind the base: a squat basalt kiln with a glowing mouth and a chimney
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
        emberSrc.push(new THREE.Vector3(lay.x + l.x + Math.sin(l.a) * 0.6, groundY + 5.8, lay.z + l.z + Math.cos(l.a) * 0.6))
        for (const c of l.colliders) colliders.push({ x: lay.x + c.x, z: lay.z + c.z, r: c.r })
      }
      // embers rise from the braziers, the chimney and the banners at the gate
      const f = at(fwd, 12.5)
      const r = at(fwd + Math.PI / 2, 3.2)
      for (const side of [-1, 1]) emberSrc.push(new THREE.Vector3(lay.x + f.x + r.x * side, groundY + 2.4, lay.z + f.z + r.z * side))
      scene.add(risers('embers', emberSrc, 160, 0xff7a2a, { life: 2.6, rise: 4.5, spread: 0.6, size: 0.09, drift: 1.6 }, wind))
    }

    if (id === 'earth') {
      // two low stone terraces stepping down behind the base (flat enough to walk over)
      const back = fwd + Math.PI
      const terrace = (r0: number, r1: number, h: number, span: number) => {
        // flat top (a ring sector) and the outer step face; angles match the base frame
        const top = new THREE.RingGeometry(r0, r1, 24, 1, back - span / 2 - Math.PI / 2, span)
        top.rotateX(-Math.PI / 2)
        top.translate(0, h, 0)
        const uv = top.getAttribute('uv') as THREE.BufferAttribute
        const tp = top.getAttribute('position') as THREE.BufferAttribute
        for (let i = 0; i < uv.count; i++) uv.setXY(i, tp.getX(i) / 1.6, tp.getZ(i) / 1.6)
        stone.add(tint(top, look.color, { color: 0x4f6b2c, y: h * 0.5, k: 0.55 }))
        const edge = new THREE.CylinderGeometry(r1, r1, h, 24, 1, true, back - span / 2, span)
        edge.translate(0, h / 2, 0)
        stone.add(tint(edge, look.cap))
      }
      terrace(13.2, 15.6, 0.22, 2.6)
      terrace(15.6, 17.4, 0.11, 2.4)
      // bamboo groves behind the terraces
      const bamboo = new Parts()
      for (const l of landmarks(id, lay.yaw)) {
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
        // five-storey pagoda on a stone plinth
        stone.add(tint(place(box(6.4, 0.6, 6.4), l.x, 0.3, l.z, l.a), look.color))
        stone.add(tint(place(box(5.4, 0.5, 5.4), l.x, 0.85, l.z, l.a), look.color))
        let y = 1.1
        for (let k = 0; k < 5; k++) {
          const w = 3.6 - k * 0.42
          const h = 1.7 - k * 0.12
          wood.add(tint(place(box(w, h, w), l.x, y + h / 2, l.z, l.a), k % 2 ? 0xa8362a : 0xb8402e))
          y += h
          const rf = roof(w * 0.95 + 0.9, 0.75)
          rf.rotateY(l.a)
          rf.translate(l.x, y - 0.12, l.z)
          dark.add(tint(rf, 0x3a3f46))
          y += 0.35
        }
        const spire = new THREE.CylinderGeometry(0.05, 0.12, 2.6, 6)
        dark.add(tint(place(spire, l.x, y + 1.3, l.z), 0xb08d3a))
        for (let k = 0; k < 6; k++) dark.add(tint(place(new THREE.TorusGeometry(0.22 - k * 0.02, 0.04, 4, 10).rotateX(Math.PI / 2), l.x, y + 0.4 + k * 0.3, l.z), 0xb08d3a))
        for (const c of l.colliders) colliders.push({ x: lay.x + c.x, z: lay.z + c.z, r: c.r })
        // prayer flags: strings from the pagoda top out to the wall's back corners
        const top = new THREE.Vector3(lay.x + l.x, groundY + y + 0.5, lay.z + l.z)
        const ends = hugSpots(lay.yaw, 11.4).filter((s) => Math.cos(s.a - (fwd + Math.PI)) > 0.8)
        const flagPts: { p: THREE.Vector3; d: THREE.Vector3 }[] = []
        const lines: number[] = []
        for (const e of ends) {
          const end = new THREE.Vector3(lay.x + e.x, groundY + 2.9, lay.z + e.z)
          const n = 14
          let prev = top
          for (let i = 1; i <= n; i++) {
            const t = i / n
            const p = top.clone().lerp(end, t)
            p.y -= Math.sin(t * Math.PI) * 0.7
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
      // stone lanterns (toro) hugging the wall, their light reflected on the water
      const lights = new Parts()
      for (const s of hugSpots(lay.yaw, 12.6).filter((_, i) => i % 2 === 1)) {
        stone.add(tint(place(box(0.6, 0.18, 0.6), s.x, 0.09, s.z, s.a), look.cap))
        stone.add(tint(place(new THREE.CylinderGeometry(0.13, 0.16, 0.9, 6), s.x, 0.63, s.z), look.color))
        stone.add(tint(place(box(0.55, 0.12, 0.55), s.x, 1.14, s.z, s.a), look.cap))
        const rf = roof(0.62, 0.32, 0.05)
        rf.rotateY(s.a)
        rf.translate(s.x, 1.62, s.z)
        stone.add(tint(rf, look.cap))
        lights.add(place(new THREE.BoxGeometry(0.36, 0.36, 0.36), s.x, 1.38, s.z, s.a))
        // the reflection: a soft streak lying on the water, turned toward the camera each frame
        const glint = new THREE.Mesh(
          new THREE.PlaneGeometry(0.7, 3.2),
          new THREE.MeshBasicMaterial({ map: glow, color: 0xffb860, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55 }),
        )
        glint.rotation.x = -Math.PI / 2
        const out = at(s.a, 1.2)
        glint.position.set(lay.x + s.x + out.x, groundY + 0.07, lay.z + s.z + out.z)
        glint.userData.onTerrain = true
        glint.userData.noAO = true
        scene.add(glint)
        glints.push({ mesh: glint, phase: s.a * 3 })
      }
      const lm = lights.mesh(new THREE.MeshBasicMaterial({ color: 0xffc677, vertexColors: true }), false)
      if (lm) root.add(lm)
      // the waterfall: a rock cliff behind the base, water pouring off it into the lagoon
      const spray: THREE.Vector3[] = []
      for (const l of landmarks(id, lay.yaw)) {
        for (let k = 0; k < 7; k++) {
          const off = (k - 3) * 1.25
          const p = at(l.a + off / 21, 21 + (k % 2) * 0.8 + 0.8)
          const r = new THREE.DodecahedronGeometry(1.6 + (k % 3) * 0.4, 0)
          r.scale(1, 2.4 + (3 - Math.abs(k - 3)) * 0.5, 1)
          stone.add(tint(place(r, p.x, 2.2, p.z, k * 1.7), 0x5b6a70, { color: 0x3f5a35, y: 3.5, k: 0.5 }))
        }
        const ftex = fallsTexture()
        falls.push(ftex)
        const sheet = new THREE.Mesh(
          new THREE.PlaneGeometry(2.6, 6.4, 1, 6),
          new THREE.MeshBasicMaterial({ map: ftex, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
        )
        const fp = at(l.a, 19.6)
        sheet.position.set(lay.x + fp.x, groundY + 3.1, lay.z + fp.z)
        sheet.rotation.y = l.a
        // lean the bottom out a little, like water leaving a lip
        const sp = sheet.geometry.getAttribute('position') as THREE.BufferAttribute
        for (let i = 0; i < sp.count; i++) sp.setZ(i, -Math.pow((3.2 - sp.getY(i)) / 6.4, 2) * 0.9)
        sheet.geometry.computeVertexNormals()
        sheet.userData.onTerrain = true
        sheet.userData.noAO = true
        scene.add(sheet)
        const foam = new THREE.Mesh(
          new THREE.CircleGeometry(2.2, 16),
          new THREE.MeshBasicMaterial({ map: glow, color: 0xe8f6ff, transparent: true, depthWrite: false, opacity: 0.8 }),
        )
        foam.rotation.x = -Math.PI / 2
        const bp = at(l.a, 18.7)
        foam.position.set(lay.x + bp.x, groundY + 0.09, lay.z + bp.z)
        foam.userData.onTerrain = true
        foam.userData.noAO = true
        scene.add(foam)
        for (let k = 0; k < 5; k++) spray.push(new THREE.Vector3(lay.x + bp.x + (k - 2) * 0.4, groundY + 0.2, lay.z + bp.z))
        for (const c of l.colliders) colliders.push({ x: lay.x + c.x, z: lay.z + c.z, r: c.r })
      }
      scene.add(risers('spray', spray, 90, 0x9fc6d8, { life: 1.8, rise: 2.4, spread: 1.8, size: 0.6, drift: 0.8 }, wind))
    }

    const stoneMat = elementStone(id)
    const woodMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 })
    const darkMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: id === 'air' ? 0.25 : 0 })
    for (const [parts, mat] of [
      [stone, stoneMat],
      [wood, woodMat],
      [dark, darkMat],
    ] as [Parts, THREE.Material][]) {
      const m = parts.mesh(mat)
      if (m) root.add(m)
    }
  }

  const camDir = new THREE.Vector3()
  return {
    colliders,
    update(time: number, cam: { x: number; y: number; z: number }) {
      wind.value = time
      for (const f of flames) {
        const k = 0.85 + Math.sin(time * 11 + f.phase) * 0.08 + Math.sin(time * 17.3 + f.phase * 2) * 0.06
        f.mesh.scale.set(1 + Math.sin(time * 7 + f.phase) * 0.06, k, 1)
        f.mesh.rotation.y = time * 0.3 + f.phase
      }
      for (const m of lavaMats) m.color.setRGB(1, 0.42 + Math.sin(time * 2.1) * 0.08, 0.1)
      for (const c of chimes) {
        c.obj.rotation.z = Math.sin(time * 2.3 + c.phase) * 0.18
        c.obj.rotation.x = Math.sin(time * 1.7 + c.phase * 1.3) * 0.12
      }
      for (const t of falls) t.offset.y = (time * 1.4) % 1
      for (const g of glints) {
        // a reflection stretches from the light toward the viewer
        camDir.set(cam.x - g.mesh.position.x, 0, cam.z - g.mesh.position.z)
        g.mesh.rotation.set(-Math.PI / 2, 0, Math.atan2(camDir.x, camDir.z) + Math.PI)
        ;(g.mesh.material as THREE.MeshBasicMaterial).opacity = 0.45 + Math.sin(time * 3 + g.phase) * 0.1
      }
    },
  }
}

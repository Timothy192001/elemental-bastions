// What the hub adds to the drawn city (three.js): light rings on the ground, wooden signposts on stone feet, the market,
// the forge, the yard, the war table, the arena's arch, the stairs and the walk on the wall. Everything of one material is
// one mesh: about ten draw calls in all, built once.
import * as THREE from 'three'
import { STONE_LOOK } from '../../../game/base-plan.ts'
import { PALETTE, bannerCloth, createGate } from '../../../game/cities.ts'
import { Parts, box, roof, tint } from '../../../game/city-geo.ts'
import { woodLook } from '../../../game/city-look.ts'
import { FACTION_COLORS, type FactionId, toElement } from '../../core/index.ts'
import { ARCH, type HubProp, type HubSite } from './site.ts'
import { STATIONS, STATION_IDS, type StationId } from './stations.ts'

const WOOD = 0x6d4a2c
const DARK = 0x46301e
const STRAW = 0xc3a663
const IRON = 0x565b63

/** The city's own stone, nearer to what its walls look like: Tide builds in ice, and steps of Flame's basalt would be
 *  lost in the shadow under them. */
function stoneOf(faction: FactionId): { color: number; cap: number; rough: number } {
  const { color, cap, rough } = STONE_LOOK[toElement(faction)]
  const to = faction === 'flame' ? 0xb39a8c : faction === 'tide' ? 0xf2fbff : null
  if (to === null) return { color, cap, rough }
  const pale = (c: number): number => new THREE.Color(c).lerp(new THREE.Color(to), faction === 'tide' ? 0.7 : 0.45).getHex()
  return { color: pale(color), cap: pale(cap), rough }
}

type Kind = 'stone' | 'wood' | 'metal' | 'cloth' | 'glow' | 'board' | 'flag'

const cyl = (rt: number, rb: number, h: number, seg = 10): THREE.CylinderGeometry => new THREE.CylinderGeometry(rt, rb, h, seg)

/** Texture coordinates by the metre, on whichever way a face looks: shaped blocks keep their stones the same size. */
function byTheMetre(g: THREE.BufferGeometry, tile = 1.6): THREE.BufferGeometry {
  const flat = g.index ? g.toNonIndexed() : g
  flat.computeVertexNormals()
  const p = flat.getAttribute('position')
  const n = flat.getAttribute('normal')
  const uv = new Float32Array(p.count * 2)
  for (let i = 0; i < p.count; i++) {
    const [ax, ay, az] = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))]
    const top = ay > ax && ay > az
    uv[i * 2] = (top || az > ax ? p.getX(i) : p.getZ(i)) / tile
    uv[i * 2 + 1] = (top ? p.getZ(i) : p.getY(i)) / tile
  }
  flat.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return flat
}

/** A block `w` wide from z = 0 to `len`, its floor and its top each running evenly from one height to another. */
function sloped(w: number, len: number, low0: number, high0: number, low1: number, high1: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, 1, len, 1, 1, Math.max(1, Math.round(len / 3)))
  const p = g.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const t = p.getZ(i) / len + 0.5
    const up = p.getY(i) > 0
    p.setXYZ(i, p.getX(i), (up ? high0 : low0) * (1 - t) + (up ? high1 : low1) * t, t * len)
  }
  return byTheMetre(g)
}

/** The boards' words, two columns of four: burnt into dark planks. */
const ATLAS = { w: 1024, h: 512, cols: 2, rows: 4 }
function boardTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = ATLAS.w
  c.height = ATLAS.h
  const g = c.getContext('2d') as CanvasRenderingContext2D
  const w = ATLAS.w / ATLAS.cols
  const h = ATLAS.h / ATLAS.rows
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  STATION_IDS.forEach((id, i) => {
    const x = (i % ATLAS.cols) * w
    const y = Math.floor(i / ATLAS.cols) * h
    g.fillStyle = '#4b321f'
    g.fillRect(x, y, w, h)
    // the grain
    for (let k = 0; k < 26; k++) {
      const v = (Math.sin(i * 37.7 + k * 12.9) * 43758.5) % 1
      g.fillStyle = `rgba(${v > 0 ? '255, 214, 160' : '20, 10, 4'}, ${0.03 + Math.abs(v) * 0.07})`
      g.fillRect(x, y + (k / 26) * h, w, 1 + Math.abs(v) * 4)
    }
    g.strokeStyle = 'rgba(240, 214, 160, 0.55)'
    g.lineWidth = 4
    g.strokeRect(x + 9, y + 9, w - 18, h - 18)
    g.fillStyle = '#f4e3bd'
    g.font = '700 66px Georgia, "Times New Roman", serif'
    g.fillText(STATIONS[id].board, x + w / 2, y + h / 2 + 3, w - 52)
  })
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

/** A plane that shows one station's board. */
function board(id: StationId, w: number, h: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h)
  const i = STATION_IDS.indexOf(id)
  const uv = g.getAttribute('uv')
  for (let k = 0; k < uv.count; k++) uv.setXY(k, ((i % ATLAS.cols) + uv.getX(k)) / ATLAS.cols, 1 - (Math.floor(i / ATLAS.cols) + 1 - uv.getY(k)) / ATLAS.rows)
  return g
}

const RING_VERT = `
attribute vec4 aRing;
varying vec2 vAt; varying vec3 vTone; varying float vK;
void main() {
  vAt = position.xz; vTone = aRing.rgb; vK = aRing.a;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}`
const RING_FRAG = `
uniform float uTime;
varying vec2 vAt; varying vec3 vTone; varying float vK;
void main() {
  float r = length(vAt);
  float a = atan(vAt.y, vAt.x);
  float line = smoothstep(0.045, 0.0, abs(r - 0.86));
  float dash = smoothstep(0.03, 0.0, abs(r - 0.73)) * smoothstep(0.1, 0.35, sin(a * 12.0 + uTime * 0.6)) * 0.6;
  float fill = smoothstep(0.2, 0.86, r) * step(r, 0.86) * 0.16;
  float halo = exp(-pow((r - 0.86) * 9.0, 2.0)) * 0.24;
  float wave = smoothstep(0.1, 0.0, abs(r - fract(uTime * 0.35) * 0.86)) * vK * 0.22;
  float k = (line + dash + fill + halo + wave) * (0.34 + 0.66 * vK) * (0.93 + 0.07 * sin(uTime * 1.7));
  gl_FragColor = vec4(vTone * k, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

export interface DressingOptions {
  /** hang a door in the war gate (the game's world leaves the doorway empty between matches) */
  gate?: boolean
}

export class HubDressing {
  readonly root = new THREE.Group()
  private readonly site: HubSite
  private readonly parts: Record<Kind, Parts> = { stone: new Parts(), wood: new Parts(), metal: new Parts(), cloth: new Parts(), glow: new Parts(), board: new Parts(), flag: new Parts() }
  private readonly rings: THREE.InstancedMesh
  private readonly level: THREE.InstancedBufferAttribute
  private readonly time = { value: 0 }
  private readonly textures: THREE.Texture[] = []

  constructor(site: HubSite, o: DressingOptions = {}) {
    this.site = site
    this.root.name = 'walkable-hub'
    this.root.position.y = site.floorY
    // the world lifts what it finds in the scene onto the ground; this stands there already
    this.root.userData.onTerrain = true
    for (const p of site.props) this.prop(p)
    this.stairs()
    this.walk()
    const el = toElement(site.faction)
    const load = (url: string): THREE.Texture => {
      const t = new THREE.TextureLoader().load(url)
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      t.anisotropy = 4
      this.textures.push(t)
      return t
    }
    const map = load('./textures/japanese_stone_wall_col.jpg')
    map.colorSpace = THREE.SRGBColorSpace
    const boards = boardTexture()
    const flags = bannerCloth(el)
    this.textures.push(boards, flags)
    const vertexColors = true
    const mats: Record<Kind, THREE.Material> = {
      stone: new THREE.MeshStandardMaterial({ vertexColors, map, normalMap: load('./textures/japanese_stone_wall_nor.jpg'), roughness: stoneOf(site.faction).rough }),
      wood: woodLook(new THREE.MeshStandardMaterial({ vertexColors, roughness: 0.72 })),
      metal: new THREE.MeshStandardMaterial({ vertexColors, roughness: 0.38, metalness: 0.8 }),
      cloth: new THREE.MeshStandardMaterial({ vertexColors, roughness: 0.88, side: THREE.DoubleSide }),
      glow: new THREE.MeshBasicMaterial({ vertexColors }),
      board: new THREE.MeshStandardMaterial({ map: boards, roughness: 0.8, emissive: 0xffffff, emissiveMap: boards, emissiveIntensity: 0.16 }),
      flag: new THREE.MeshStandardMaterial({ map: flags, roughness: 0.85, side: THREE.DoubleSide }),
    }
    for (const kind of Object.keys(mats) as Kind[]) {
      const m = this.parts[kind].mesh(mats[kind], kind !== 'glow' && kind !== 'board')
      if (m) {
        m.name = `hub-${kind}`
        this.root.add(m)
      }
    }
    if (o.gate !== false && site.gate) {
      const door = createGate(el)
      door.position.set(site.gate.x, 0, site.gate.z)
      door.rotation.y = site.gate.yaw
      this.root.add(door)
    }

    // the light rings: one mesh, one draw call
    const plate = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
    const n = site.spots.length
    const tone = new THREE.Color(FACTION_COLORS[site.faction].accent)
    // (as bright in every city: Gale's near-white would glare where Flame's orange glows)
    tone.multiplyScalar(Math.min(1, 0.5 / (0.3 * tone.r + 0.59 * tone.g + 0.11 * tone.b)))
    const level = new Float32Array(n * 4)
    this.level = new THREE.InstancedBufferAttribute(level, 4)
    plate.setAttribute('aRing', this.level)
    this.rings = new THREE.InstancedMesh(
      plate,
      new THREE.ShaderMaterial({ vertexShader: RING_VERT, fragmentShader: RING_FRAG, uniforms: { uTime: this.time }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2 }),
      n,
    )
    const m = new THREE.Matrix4()
    site.spots.forEach((s, i) => {
      const r = s.ring / 0.86
      m.makeScale(r, 1, r).setPosition(s.x, s.y + 0.1, s.z)
      this.rings.setMatrixAt(i, m)
      tone.toArray(level, i * 4)
    })
    this.rings.name = 'hub-rings'
    this.rings.computeBoundingSphere()
    this.root.add(this.rings)
    this.root.updateMatrixWorld(true)
    this.root.traverse((c) => (c.matrixAutoUpdate = false))
  }

  /** Once a frame: `near` is the station whose prompt is up (its ring brightens). */
  update(dt: number, near: string | null): void {
    this.time.value += dt
    const a = this.level.array as Float32Array
    const k = 1 - Math.exp(-7 * dt)
    this.site.spots.forEach((s, i) => {
      a[i * 4 + 3] += ((s.key === near ? 1 : 0) - a[i * 4 + 3]) * k
    })
    this.level.needsUpdate = true
  }

  dispose(): void {
    this.root.removeFromParent()
    this.root.traverse((c) => {
      if (!(c instanceof THREE.Mesh)) return
      c.geometry.dispose()
      for (const m of Array.isArray(c.material) ? c.material : [c.material]) (m as THREE.Material).dispose()
    })
    this.rings.dispose()
    for (const t of this.textures) t.dispose()
  }

  // ---------- the pieces ----------

  private prop(p: HubProp): void {
    const add = (kind: Kind, g: THREE.BufferGeometry, color: number, x: number, y: number, z: number, turn = 0): void => {
      if (turn) g.rotateY(turn)
      this.parts[kind].add(tint(g.translate(x, y, z).rotateY(p.yaw).translate(p.x, 0, p.z), color))
    }
    const el = toElement(this.site.faction)
    const pal = PALETTE[el]
    const look = stoneOf(this.site.faction)
    const tone = FACTION_COLORS[this.site.faction].main
    switch (p.kind) {
      case 'sign': {
        add('stone', box(0.62, 0.3, 0.62), look.color, 0, 0.15, 0)
        add('stone', box(0.42, 0.24, 0.42), look.cap, 0, 0.4, 0)
        add('wood', box(0.15, 2.3, 0.15), DARK, 0, 1.5, 0)
        add('wood', box(1.62, 0.5, 0.09), WOOD, 0, 2.18, 0.06)
        // a small roof keeps the rain off the letters
        for (const s of [-1, 1]) add('wood', box(1.84, 0.05, 0.3).rotateX(s * 0.55), DARK, 0, 2.58, 0.06 + s * 0.12)
        if (p.station) {
          add('board', board(p.station, 1.52, 0.42), 0xffffff, 0, 2.18, 0.11)
          add('board', board(p.station, 1.52, 0.42).rotateY(Math.PI), 0xffffff, 0, 2.18, 0.01)
        }
        break
      }
      case 'guide': {
        add('stone', cyl(0.42, 0.55, 0.36, 8), look.color, 0, 0.18, 0)
        add('wood', cyl(0.09, 0.11, 3.0, 8), DARK, 0, 1.75, 0)
        add('metal', new THREE.SphereGeometry(0.13, 10, 8), pal.gold, 0, 3.32, 0)
        STATION_IDS.forEach((id, i) => {
          const s = this.site.spots.find((q) => q.station === id)
          if (!s) return
          // each arm points at its station, words on both sides
          const turn = Math.atan2(s.x - p.x, s.z - p.z) - p.yaw
          const y = 3.05 - i * 0.27
          const arm = (g: THREE.BufferGeometry, kind: Kind, color: number, out: number, off: number): void => add(kind, g.translate(off, 0, out).rotateY(turn), color, 0, y, 0)
          arm(box(0.05, 0.24, 1.0), 'wood', WOOD, 0.62, 0)
          arm(new THREE.CylinderGeometry(0.17, 0.17, 0.05, 3).rotateZ(Math.PI / 2).rotateX(Math.PI / 2), 'wood', WOOD, 1.16, 0)
          for (const side of [-1, 1]) arm(board(id, 0.94, 0.23).rotateY((side * Math.PI) / 2), 'board', 0xffffff, 0.62, side * 0.03)
        })
        break
      }
      case 'stall': {
        for (const x of [-1.05, 1.05]) {
          add('wood', box(0.1, 2.5, 0.1), DARK, x, 1.25, -0.55)
          add('wood', box(0.1, 2.15, 0.1), DARK, x, 1.08, 0.55)
        }
        add('wood', box(2.2, 0.08, 0.95), WOOD, 0, 0.92, 0.1)
        add('wood', box(2.1, 0.78, 0.06), DARK, 0, 0.5, 0.5)
        // a striped awning, falling to the front
        const cloth = [tone, 0xeadfc6]
        for (let i = 0; i < 8; i++) {
          add('cloth', new THREE.PlaneGeometry(0.32, 1.75).rotateX(-Math.PI / 2 + 0.24), cloth[(i + p.n) % 2], -1.12 + i * 0.32, 2.38, 0.08)
          add('cloth', new THREE.PlaneGeometry(0.32, 0.24), cloth[(i + p.n) % 2], -1.12 + i * 0.32, 2.05, 0.94)
        }
        if (p.n === 0) {
          // fruit and gourds in baskets
          for (let b = 0; b < 3; b++) {
            add('wood', cyl(0.28, 0.22, 0.2, 10), STRAW, -0.7 + b * 0.7, 1.05, 0.15)
            for (let k = 0; k < 7; k++) add('cloth', new THREE.SphereGeometry(0.09, 8, 6), [0xc8452e, 0xd99a2b, 0x7f9b3a][b], -0.7 + b * 0.7 + Math.sin(k * 0.9 + b) * 0.15 * Math.sign(k), 1.17 + (k ? 0 : 0.08), 0.15 + Math.cos(k * 0.9 + b) * 0.15 * Math.sign(k))
          }
        } else if (p.n === 1) {
          // rolls of cloth, robes on a line
          for (let k = 0; k < 7; k++) add('cloth', cyl(0.08, 0.08, 0.8, 10).rotateX(Math.PI / 2), [tone, 0xeadfc6, 0x7a3d5b, 0x2f5f7a][k % 4], -0.78 + k * 0.26, 1.04, 0.1)
          for (const x of [-0.6, 0, 0.6]) add('cloth', new THREE.PlaneGeometry(0.46, 0.95), [0x7a3d5b, tone, 0x2f5f7a][Math.round(x / 0.6) + 1], x, 1.75, -0.5)
        } else {
          // jars, flasks and lamps
          for (let k = 0; k < 5; k++) {
            add('stone', cyl(0.09, 0.13, 0.3, 10), [0x9a5b3b, 0x5d7f86, 0xcdbb96][k % 3], -0.8 + k * 0.4, 1.11, 0.02)
            add('stone', cyl(0.05, 0.07, 0.08, 8), DARK, -0.8 + k * 0.4, 1.3, 0.02)
          }
          for (const x of [-0.75, 0.75]) {
            add('glow', new THREE.SphereGeometry(0.12, 10, 8), 0xffc777, x, 1.86, 0.5)
            add('metal', cyl(0.07, 0.09, 0.05, 8), IRON, x, 1.99, 0.5)
          }
        }
        break
      }
      case 'forge': {
        add('stone', box(1.8, 0.95, 1.3), look.color, 0, 0.48, 0)
        add('stone', box(1.9, 0.12, 1.4), look.cap, 0, 1.0, 0)
        add('glow', box(1.1, 0.05, 0.62), 0xff7a24, 0, 1.07, 0.1)
        for (let k = 0; k < 14; k++) add(k % 3 ? 'stone' : 'glow', new THREE.DodecahedronGeometry(0.07 + (k % 3) * 0.02), k % 3 ? 0x2a2422 : 0xffa347, -0.48 + ((k * 7) % 14) * 0.075, 1.1, -0.14 + ((k * 5) % 9) * 0.06)
        // hood and chimney
        for (const x of [-0.78, 0.78]) add('stone', box(0.2, 1.0, 1.1), look.color, x, 1.5, -0.05)
        add('stone', roof(1.32, 0.75, 0.02).scale(1, 1, 0.72), look.cap, 0, 1.98, -0.05)
        add('stone', box(0.55, 1.15, 0.5), look.color, 0, 2.95, -0.05)
        // the quenching tub and the bellows
        add('wood', cyl(0.3, 0.26, 0.55, 12), WOOD, 1.3, 0.28, 0.2)
        add('metal', cyl(0.31, 0.31, 0.05, 12), IRON, 1.3, 0.42, 0.2)
        add('wood', box(0.5, 0.16, 0.7).rotateX(-0.3), DARK, -1.25, 0.75, 0.1)
        break
      }
      case 'anvil':
        add('wood', cyl(0.28, 0.32, 0.52, 10), DARK, 0, 0.26, 0)
        add('metal', box(0.3, 0.14, 0.22), IRON, 0, 0.6, 0)
        add('metal', box(0.66, 0.16, 0.24), IRON, 0, 0.75, 0)
        add('metal', new THREE.ConeGeometry(0.1, 0.34, 8).rotateZ(Math.PI / 2), IRON, 0.48, 0.77, 0)
        // the hammer lies on it
        add('metal', box(0.11, 0.09, 0.2), 0x8d929a, -0.12, 0.88, 0)
        add('wood', box(0.42, 0.035, 0.035), WOOD, 0.1, 0.88, 0)
        break
      case 'weapon-rack':
        for (const x of [-0.78, 0.78]) add('wood', box(0.09, 1.6, 0.09), DARK, x, 0.8, 0)
        for (const y of [0.55, 1.3]) add('wood', box(1.7, 0.08, 0.1), WOOD, 0, y, 0)
        for (let k = 0; k < 5; k++) {
          const x = -0.58 + k * 0.29
          add('metal', box(0.045, 1.02, 0.014), 0xb9c0c9, x, 1.18, 0.1)
          add('metal', box(0.17, 0.035, 0.05), pal.gold, x, 0.66, 0.1)
          add('wood', box(0.035, 0.24, 0.035), 0x2b1c14, x, 0.52, 0.1)
        }
        break
      case 'dummy':
        add('wood', box(0.7, 0.08, 0.12), DARK, 0, 0.04, 0)
        add('wood', box(0.12, 0.08, 0.7), DARK, 0, 0.04, 0)
        add('wood', cyl(0.055, 0.065, 1.55, 8), WOOD, 0, 0.8, 0)
        add('wood', cyl(0.045, 0.045, 1.15, 8).rotateZ(Math.PI / 2), WOOD, 0, 1.32, 0)
        add('cloth', cyl(0.2, 0.16, 0.62, 12), STRAW, 0, 1.12, 0)
        add('cloth', new THREE.SphereGeometry(0.135, 12, 10), STRAW, 0, 1.63, 0)
        for (const y of [0.96, 1.28]) add('cloth', cyl(0.205, 0.205, 0.045, 12), p.n === 1 ? tone : 0x7a2f24, 0, y, 0)
        break
      case 'arch': {
        const x = ARCH.half + ARCH.post / 2
        for (const s of [-1, 1]) {
          add('stone', box(ARCH.post + 0.3, 0.5, ARCH.post + 0.3), look.cap, s * x, 0.25, 0)
          add('stone', box(ARCH.post, 4.5, ARCH.post), look.color, s * x, 2.5, 0)
          add('stone', box(ARCH.post + 0.24, 0.24, ARCH.post + 0.24), look.cap, s * x, 4.72, 0)
          add('flag', new THREE.PlaneGeometry(0.72, 2.3), 0xffffff, s * x, 3.1, ARCH.post / 2 + 0.05)
          add('glow', new THREE.SphereGeometry(0.17, 12, 10), pal.glow, s * (ARCH.half - 0.3), 3.9, 0)
        }
        add('wood', box(x * 2 + 1.5, 0.42, 0.62), pal.pillar, 0, 5.05, 0)
        add('wood', box(x * 2 + 2.1, 0.16, 0.95), DARK, 0, 5.36, 0)
        add('wood', box(x * 2 - ARCH.post, 0.24, 0.4), pal.pillar, 0, 4.42, 0)
        add('wood', box(1.9, 0.6, 0.12), WOOD, 0, 4.72, 0.4)
        add('board', board('arena', 1.8, 0.5), 0xffffff, 0, 4.72, 0.47)
        break
      }
      case 'war-table': {
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) add('wood', box(0.13, 0.82, 0.13), DARK, sx * 0.9, 0.41, sz * 0.48)
        add('wood', box(2.15, 0.1, 1.25), WOOD, 0, 0.86, 0)
        // the city on parchment, and the squads on it
        add('cloth', box(1.8, 0.012, 0.98), 0xdcc79a, 0, 0.918, 0)
        for (let k = 0; k < 4; k++) add('cloth', box(k % 2 ? 0.9 : 0.02, 0.004, k % 2 ? 0.02 : 0.6), 0x7a5a34, -0.3 + k * 0.18, 0.927, -0.1 + (k % 2) * 0.24)
        for (let k = 0; k < 7; k++) add('wood', cyl(0.028, 0.045, 0.11, 8), k < 4 ? tone : 0x2a2624, -0.68 + (k % 4) * 0.2 + (k > 3 ? 0.85 : 0), 0.98, k > 3 ? -0.2 + (k % 3) * 0.16 : 0.2 - (k % 2) * 0.15)
        break
      }
      case 'army-banner':
        add('stone', box(0.7, 0.35, 0.7), look.color, 0, 0.18, 0)
        add('wood', cyl(0.055, 0.075, 5.1, 8), DARK, 0, 2.7, 0)
        add('wood', cyl(0.035, 0.035, 1.5, 6).rotateZ(Math.PI / 2), DARK, 0, 5.0, 0.07)
        add('flag', new THREE.PlaneGeometry(1.35, 3.1), 0xffffff, 0, 3.42, 0.08)
        add('metal', new THREE.ConeGeometry(0.09, 0.34, 8), pal.gold, 0, 5.42, 0)
        break
      case 'spears':
        for (const x of [-0.62, 0.62]) add('wood', box(0.08, 1.15, 0.08), DARK, x, 0.58, 0)
        add('wood', box(1.4, 0.07, 0.09), WOOD, 0, 1.05, 0)
        for (let k = 0; k < 5; k++) {
          add('wood', cyl(0.02, 0.022, 2.05, 6).rotateX(-0.1), WOOD, -0.5 + k * 0.25, 1.02, 0.1)
          add('metal', new THREE.ConeGeometry(0.045, 0.26, 4).rotateX(-0.1), 0xb9c0c9, -0.5 + k * 0.25, 2.16, -0.015)
        }
        break
      case 'crates':
        add('wood', box(0.62, 0.56, 0.62), WOOD, -0.2, 0.28, 0, 0.1)
        add('wood', box(0.44, 0.42, 0.44), 0x7d5836, -0.16, 0.77, 0, 0.5)
        add('wood', box(0.42, 0.4, 0.42), 0x7d5836, 0.36, 0.2, 0.12, -0.3)
        break
    }
  }

  /** Low steps between two rails, solid down to the street. */
  private stairs(): void {
    const s = this.site.stairs
    if (!s) return
    const look = stoneOf(this.site.faction)
    const yaw = Math.atan2(s.dir[0], s.dir[1])
    const add = (g: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0): void =>
      this.parts.stone.add(tint(g.translate(x, y, z).rotateY(yaw).translate(s.from[0], 0, s.from[1]), color))
    const n = Math.round(s.rise / 0.17)
    const tread = s.run / n
    const up = s.rise / n
    add(sloped(s.half * 2, s.run, 0, 0.001, 0, s.rise - 0.12), look.color)
    // the feet run on the slope's own line: it passes through the middle of every tread
    for (let i = 0; i < n; i++) add(byTheMetre(new THREE.BoxGeometry(s.half * 2, 0.24, tread + 0.05)), i % 2 ? look.cap : look.color, 0, (i + 0.5) * up - 0.12, (i + 0.5) * tread)
    for (const side of [-1, 1]) {
      const x = side * (s.half + s.rail / 2)
      add(sloped(s.rail, s.run, 0, 0.78, 0, s.rise + 0.78), look.color, x)
      add(sloped(s.rail + 0.14, s.run, 0.78, 0.95, s.rise + 0.78, s.rise + 0.95), look.cap, x)
      const posts = Math.round(s.run / 4.2)
      for (let i = 0; i <= posts; i++) {
        // (the last one stands on the wall's edge)
        const z = Math.min(s.run - 0.2, (i / posts) * s.run)
        const y = (z / s.run) * s.rise
        add(byTheMetre(new THREE.BoxGeometry(s.rail + 0.22, 1.5, s.rail + 0.22)), look.color, x, y + 0.45, z)
        add(roof(0.42, 0.22, 0.02), look.cap, x, y + 1.2, z)
      }
    }
  }

  private walk(): void {
    const look = stoneOf(this.site.faction)
    for (const w of this.site.walks) {
      const put = (kind: Kind, g: THREE.BufferGeometry, color: number, y: number): void => this.parts[kind].add(tint(g.translate(0, y, 0).rotateY(w.yaw).translate(w.x, 0, w.z), color))
      put('stone', box(w.len, 1.6, w.depth - 0.1), look.color, w.y - 0.92)
      const planks = 9
      for (let i = 0; i < planks; i++) put('wood', box(w.len, 0.12, w.depth / planks - 0.03).translate(0, 0, ((i + 0.5) / planks - 0.5) * w.depth), i % 2 ? WOOD : 0x7a5535, w.y - 0.06)
    }
    for (const r of this.site.rails) {
      const put = (g: THREE.BufferGeometry, color: number, x: number, y: number): void => this.parts.wood.add(tint(g.translate(x, r.y + y, 0).rotateY(r.yaw).translate(r.x, 0, r.z), color))
      for (const y of [0.45, 0.9]) put(box(r.len, y > 0.5 ? 0.09 : 0.07, y > 0.5 ? 0.14 : 0.07), WOOD, 0, y)
      for (const x of [-r.len / 2, 0]) put(box(0.12, 0.98, 0.12), DARK, x, 0.49)
    }
  }
}

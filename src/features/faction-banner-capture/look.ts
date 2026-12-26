// What is seen: one tall banner whose cloth goes down and up its pole, and the ring on the ground that fills as it is held.
// Two draw calls, no light; both are in the scene from the siege's start, so their shaders are made behind the loading
// screen.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { emblemShapes } from '../../bases/city-details/banners-emblems-water/index.ts'
import { FACTION_COLORS, type FactionId } from '../../bases/core/index.ts'
import { BANNER, type BannerClock } from './rules.ts'

export const LOOK = {
  /** m */
  pole: 8,
  cloth: [2.1, 3],
  /** the cloth's top when it is all the way down */
  low: 3.7,
  ring: { width: 0.34, over: 0.09, sides: 64 },
  /** px of one cloth in the picture */
  px: [256, 368],
} as const

const css = (c: number): string => `#${c.toString(16).padStart(6, '0')}`

/** Both cloths side by side: theirs on the left, ours on the right. */
export function paintCloths(theirs: FactionId, ours: FactionId): THREE.Texture {
  const [w, h] = LOOK.px
  const canvas = document.createElement('canvas')
  canvas.width = w * 2
  canvas.height = h
  const c = canvas.getContext('2d')!
  ;[theirs, ours].forEach((f, i) => {
    const { main, dark, accent } = FACTION_COLORS[f]
    const x = i * w
    c.fillStyle = css(accent)
    c.fillRect(x, 0, w, h)
    c.fillStyle = css(dark)
    c.fillRect(x + 12, 12, w - 24, h - 24)
    c.fillStyle = css(main)
    c.fillRect(x + 20, 20, w - 40, h - 40)
    // (cream with a dark edge, and the other way round on a pale cloth, Gale's: to be read from the breach)
    const pale = new THREE.Color(main).getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace).l > 0.7
    c.beginPath()
    const s = 84
    for (const { outline, holes = [] } of emblemShapes(f)) for (const ring of [outline, ...holes]) {
      ring.forEach(([u, v], k) => (k ? c.lineTo(x + w / 2 + u * s, h / 2 - v * s) : c.moveTo(x + w / 2 + u * s, h / 2 - v * s)))
      c.closePath()
    }
    c.lineWidth = 12
    c.lineJoin = 'round'
    c.strokeStyle = pale ? '#fff1cf' : css(dark)
    c.stroke()
    c.fillStyle = pale ? '#33475c' : '#fff1cf'
    c.fill('evenodd')
  })
  const t = new THREE.CanvasTexture(canvas)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

const VERT_HEAD = /* glsl */ `#include <common>
attribute float aCloth;
uniform float uDrop; // m under the top
uniform float uOurs;
uniform float uTime;
varying float vCloth;`
// (the picture's place is worked out here: which of the two cloths it is changes)
const VERT = /* glsl */ `#include <begin_vertex>
vCloth = aCloth;
{
  float k = aCloth * uv.x;
  float a = uTime * 3.1 - uv.x * 4.2 + uv.y * 1.3;
  transformed.y -= aCloth * uDrop;
  transformed.z += sin(a) * 0.2 * k;
  vMapUv = vec2((uv.x + uOurs) * 0.5, uv.y);
}`
const FRAG = /* glsl */ `if (vCloth > 0.5) {
  #include <map_fragment>
}`

/** A shape in one colour, darker toward its foot and on one side. */
function part(g: THREE.BufferGeometry, color: number, cloth: boolean): THREE.BufferGeometry {
  const c = new THREE.Color(color)
  const normal = g.getAttribute('normal')
  const n = normal.count
  const out = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    const k = cloth ? 1 : 0.72 + 0.2 * normal.getY(i) + 0.16 * normal.getX(i)
    out.set([c.r * k, c.g * k, c.b * k], i * 3)
  }
  g.setAttribute('color', new THREE.BufferAttribute(out, 3))
  return g.setAttribute('aCloth', new THREE.BufferAttribute(new Float32Array(n).fill(cloth ? 1 : 0), 1))
}

function bannerShape(): THREE.BufferGeometry {
  const [w, h] = LOOK.cloth
  const top = LOOK.pole
  const parts = [
    part(new THREE.CylinderGeometry(0.85, 1.05, 0.34, 8).translate(0, 0.1, 0), 0x8d867a, false),
    part(new THREE.CylinderGeometry(0.5, 0.62, 0.34, 8).translate(0, 0.43, 0), 0xa59d8e, false),
    part(new THREE.CylinderGeometry(0.07, 0.1, top, 7).translate(0, top / 2, 0), 0x5b432c, false),
    part(new THREE.OctahedronGeometry(0.2).scale(0.8, 1.6, 0.8).translate(0, top + 0.26, 0), 0xe2b84a, false),
    part(new THREE.PlaneGeometry(w, h, 10, 4).translate(w / 2 + 0.07, top - 0.1 - h / 2, 0), 0xffffff, true),
  ].map((g) => (g.index ? g.toNonIndexed() : g))
  const all = mergeGeometries(parts)
  for (const p of parts) p.dispose()
  return all
}

const RING = /* glsl */ `#include <color_fragment>
{
  float done = step(vRing.x, uShare);
  float edge = smoothstep(0.0, 0.22, vRing.y) * smoothstep(1.0, 0.78, vRing.y);
  diffuseColor = vec4(mix(uBack, uFill, done), edge * mix(0.5, 0.95, done));
}`

export type Floor = (x: number, z: number) => number

export class BannerLook {
  readonly group = new THREE.Group()
  readonly banner: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  readonly ring: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  readonly drop = { value: 0 }
  readonly ours = { value: 0 }
  readonly share = { value: 0 }
  private readonly time = { value: 0 }
  private readonly fill: { value: THREE.Color }
  private readonly back = { value: new THREE.Color(0xf3e6c8) }
  private readonly own: THREE.Color
  private readonly stop = new THREE.Color(0xff6a3d)
  private readonly map: THREE.Texture

  constructor(ours: FactionId, at: { x: number; z: number }, floor: Floor, map: THREE.Texture) {
    this.map = map
    this.own = new THREE.Color(FACTION_COLORS[ours].accent).lerp(new THREE.Color(0xffd27a), 0.4).multiplyScalar(1.5)
    this.fill = { value: this.own }

    const cloth = new THREE.MeshBasicMaterial({ map, vertexColors: true, side: THREE.DoubleSide })
    cloth.name = 'banner-capture-cloth'
    cloth.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uDrop: this.drop, uOurs: this.ours, uTime: this.time })
      sh.vertexShader = sh.vertexShader.replace('#include <common>', VERT_HEAD).replace('#include <begin_vertex>', VERT)
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vCloth;').replace('#include <map_fragment>', FRAG)
    }
    cloth.customProgramCacheKey = () => 'eb-banner-capture-cloth'
    this.banner = new THREE.Mesh(bannerShape(), cloth)
    this.banner.name = 'banner-capture'
    this.banner.position.set(at.x, floor(at.x, at.z), at.z)
    // (its face to those who come in through the gate)
    this.banner.rotation.y = Math.PI

    const { sides, width, over } = LOOK.ring
    const spots = new Float32Array((sides + 1) * 6)
    const uv = new Float32Array((sides + 1) * 4)
    const index: number[] = []
    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * Math.PI * 2
      for (let k = 0; k < 2; k++) {
        const r = BANNER.reach - (1 - k) * width
        const x = at.x + Math.sin(a) * r
        const z = at.z - Math.cos(a) * r
        spots.set([x, floor(x, z) + over, z], (i * 2 + k) * 3)
        uv.set([i / sides, k], (i * 2 + k) * 2)
      }
      if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(spots, 3))
    g.setAttribute('aRing', new THREE.BufferAttribute(uv, 2))
    g.setIndex(index)
    g.setDrawRange(0, 0)
    const line = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true })
    line.name = 'banner-capture-ring'
    line.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uShare: this.share, uFill: this.fill, uBack: this.back })
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aRing;\nvarying vec2 vRing;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRing = aRing;')
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uShare;\nuniform vec3 uFill;\nuniform vec3 uBack;\nvarying vec2 vRing;').replace('#include <color_fragment>', RING)
    }
    line.customProgramCacheKey = () => 'eb-banner-capture-ring'
    this.ring = new THREE.Mesh(g, line)
    this.ring.name = 'banner-capture-ring'
    this.ring.renderOrder = 2
    this.group.name = 'faction-banner-capture'
    this.group.add(this.banner, this.ring)
  }

  /** Once a frame; `dt` 0 while the game is paused. `still`: Reduce motion, the cloth does not wave. */
  draw(clock: BannerClock, dt: number, still: boolean): void {
    if (!still) this.time.value += dt
    this.drop.value = (1 - clock.height) * (LOOK.pole - LOOK.low)
    this.ours.value = clock.taken ? 1 : 0
    this.share.value = clock.share
    this.fill.value = clock.state === 'fought' ? this.stop : this.own
    // (there while it can be held, and while the morale runs)
    const count = clock.taken ? clock.left > 0 : clock.open
    if (count !== this.ring.geometry.drawRange.count > 0) this.ring.geometry.setDrawRange(0, count ? Infinity : 0)
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const m of [this.banner, this.ring]) {
      m.geometry.dispose()
      m.material.dispose()
    }
    this.map.dispose()
  }
}

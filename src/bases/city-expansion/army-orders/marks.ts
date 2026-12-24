// What an order leaves on the ground: a planted standard with the city's mark, a ring that runs out from it, and a chalk
// circle on every place a soldier is still on the way to. Three draw calls for all of it, none while no order runs.
import * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import { ARMY_THEMES } from './soldier/look.ts'
import { Mesher, only, type Paint } from './soldier/mesher.ts'

type Line = readonly (readonly [number, number])[]
const sweep = (n: number, f: (t: number) => readonly [number, number]): Line => Array.from({ length: n + 1 }, (_, i) => f(i / n))

/** Each city's own mark, drawn in a square of -1..1. */
const EMBLEM: Readonly<Record<FactionId, readonly Line[]>> = {
  // three set courses under a capstone
  stone: [[[-0.75, -0.7], [0.75, -0.7]], [[-0.55, -0.22], [0.55, -0.22]], [[-0.35, 0.26], [0.35, 0.26]], [[-0.3, -0.7], [-0.3, -0.22]], [[0.3, -0.7], [0.3, -0.22]], [[0, -0.22], [0, 0.26]], [[-0.35, 0.26], [0, 0.78], [0.35, 0.26]]],
  // tongues rising from one ember
  flame: [
    sweep(10, (t) => [-0.62 * Math.sin(t * 2.7) * (1 - t * 0.2), -0.8 + t * 1.25]), sweep(10, (t) => [0.62 * Math.sin(t * 2.7) * (1 - t * 0.2), -0.8 + t * 1.25]),
    sweep(10, (t) => [0.2 * Math.sin(t * 5.4), -0.45 + t * 1.35]),
  ],
  // long gusts sweeping round a still middle
  gale: [0, 1, 2, 3].map((i) => sweep(10, (t) => {
    const a = (i * Math.PI) / 2 + t * 1.9, r = 0.24 + t * 0.6
    return [Math.cos(a) * r, Math.sin(a) * r]
  })),
  // swell over swell under a full moon
  tide: [...[0, 1, 2].map((i) => sweep(14, (t) => [(t - 0.5) * (1.7 - i * 0.3), -0.7 + i * 0.32 + Math.sin(t * 9.4 + i) * 0.09])), sweep(14, (t) => [Math.cos(t * 6.2832) * 0.24, 0.5 + Math.sin(t * 6.2832) * 0.24])],
}

/** The standard's cloth, 1 wide and 2 high: dyed field, border, the mark. sRGB bytes, first row at the foot. Pure. */
export function bannerBytes(faction: FactionId, wide: number): Uint8Array<ArrayBuffer> {
  const high = wide * 2, out = new Uint8Array(wide * high * 4), theme = ARMY_THEMES[faction]
  const rgb = (c: number): number[] => [(c >> 16) & 255, (c >> 8) & 255, c & 255]
  const field = rgb(theme.cape), light = rgb(theme.shieldFace), trim = rgb(theme.trim)
  for (let j = 0; j < high; j++) for (let i = 0; i < wide; i++) {
    const u = ((i + 0.5) / wide) * 2 - 1, v = ((j + 0.5) / high) * 4 - 2
    let d = Infinity
    for (const line of EMBLEM[faction]) for (let k = 1; k < line.length; k++) {
      const [ax, ay] = line[k - 1], [bx, by] = line[k], px = u / 0.68, py = (v - 0.55) / 0.68
      const t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1)))
      d = Math.min(d, Math.hypot(px - ax - (bx - ax) * t, py - ay - (by - ay) * t))
    }
    const px = 2 / wide, edge = Math.min(1 - Math.abs(u), 2 - Math.abs(v))
    const cover = (x: number): number => Math.max(0, Math.min(1, x / px + 0.5))
    const mark = cover(0.075 - d * 0.68), rim = cover(edge - 0.07) * cover(0.13 - edge), band = cover(0.045 - Math.abs(v + 1.05)) * cover(edge - 0.13)
    const gold = Math.max(mark, rim, band)
    // A dye that took unevenly, and threads.
    const wear = 0.9 + 0.07 * Math.sin(u * 5 + v * 3) * Math.sin(v * 4.1 - u) + ((i * 7 + j * 13) % 5) * 0.012, deep = Math.max(0, Math.min(1, (v + 2) / 4))
    for (let k = 0; k < 3; k++) {
      const cloth = field[k] * (1 - deep * 0.45) + light[k] * deep * 0.45
      out[(j * wide + i) * 4 + k] = Math.min(255, (cloth * (1 - gold) + trim[k] * gold) * wear)
    }
    out[(j * wide + i) * 4 + 3] = 255
  }
  return out
}

/** A plain weave's tilt, one tile. */
function weaveTexture(): THREE.DataTexture {
  const n = 32, out = new Uint8Array(n * n * 4)
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const over = ((i >> 3) + (j >> 3)) % 2 === 0, a = (((over ? i : j) % 8) / 8 - 0.4375) * 1.1
    out.set([128 + (over ? a : 0) * 127, 128 + (over ? 0 : a) * 127, 235, 255], (j * n + i) * 4)
  }
  const t = new THREE.DataTexture(out, n, n)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(7, 14)
  finish(t)
  return t
}

function finish(t: THREE.DataTexture): void {
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
}

/** Metres: how tall the pole is, and the cloth on it. */
export const STANDARD = { pole: 3.5, wide: 0.78, high: 1.56 } as const

/** Pole, foot, cross-bar, finial and cords, with their colours baked in. */
function poleGeometry(faction: FactionId): THREE.BufferGeometry {
  const theme = ARMY_THEMES[faction], m = new Mesher(), at = only('pelvis'), top = STANDARD.pole
  const WOOD: Paint = { slot: 'wood', layer: 'grain', rough: 0.68 }, IRON: Paint = { slot: 'metal', layer: 'metal', rough: 0.42, metal: 0.8 }, GOLD: Paint = { slot: 'trim', layer: 'metal', rough: 0.36, metal: 0.8 }
  m.tube([[0, 0, 0], [0, 0.8, 0], [0, 1.8, 0], [0, 2.8, 0], [0, top, 0]], (v) => 0.03 - v * 0.007, 10, WOOD, at)
  // An iron shoe in a ring of packed stones.
  m.loft([[0.2, 0.034, 0.034], [0.19, 0.04, 0.04], [0.03, 0.055, 0.055], [0.0, 0.075, 0.075]], 12, { paint: IRON, skin: at })
  for (let i = 0; i < 7; i++) {
    const a = i * 0.8976 + 0.2, r = 0.15 + (i % 3) * 0.02
    m.ball([Math.cos(a) * r, 0.03, Math.sin(a) * r], [0.085, 0.055 + (i % 2) * 0.02, 0.07], 5, 7, { slot: 'dark', layer: 'grain', rough: 0.95 }, at, i)
  }
  const bar = top - 0.24, w = STANDARD.wide / 2 + 0.07
  m.tube([[-w, bar, 0.04], [0, bar, 0.04], [w, bar, 0.04]], 0.016, 8, WOOD, at)
  for (const s of [1, -1]) {
    m.ball([w * s, bar, 0.04], [0.026, 0.026, 0.026], 6, 8, GOLD, at)
    m.tube([[w * s * 0.93, bar, 0.04], [w * s * 0.5, bar + 0.09, 0.03], [0, top - 0.03, 0.02]], 0.006, 5, { slot: 'trim', layer: 'weave', rough: 0.85 }, at)
    // A tassel at each end.
    m.loft([[bar - 0.03, 0.007, 0.007, 0.04], [bar - 0.06, 0.02, 0.02, 0.04], [bar - 0.17, 0.024, 0.024, 0.04], [bar - 0.18, 0.004, 0.004, 0.04]], 8, { x: w * s, paint: { slot: 'trim', layer: 'grain', rough: 0.9 }, skin: at })
  }
  m.tube([[0, bar - 0.05, 0.02], [0, bar, 0.02], [0, bar + 0.05, 0.02]], 0.034, 8, IRON, at)
  m.loft([[top + 0.24, 0, 0], [top + 0.2, 0.012, 0.008], [top + 0.1, 0.045, 0.014], [top + 0.05, 0.024, 0.02], [top + 0.02, 0.036, 0.036], [top - 0.03, 0.03, 0.03]], 10, { paint: GOLD, skin: at })
  const g = m.build()
  // Dyes per vertex instead of per soldier: a plain material can read them.
  const slot = g.getAttribute('aPart'), surf = g.getAttribute('aSurf'), color = new Float32Array(slot.count * 3), c = new THREE.Color()
  const dyes = [[9, theme.wood], [8, theme.metal], [6, theme.trim], [11, 0x6a655c]] as const
  for (let i = 0; i < slot.count; i++) {
    c.setHex(dyes.find(([s]) => s === slot.getX(i))?.[1] ?? 0x808080)
    c.toArray(color, i * 3)
  }
  const look = new Float32Array(slot.count * 2)
  for (let i = 0; i < slot.count; i++) look.set([surf.getX(i), surf.getY(i)], i * 2)
  g.setAttribute('color', new THREE.BufferAttribute(color, 3))
  g.setAttribute('aLook', new THREE.BufferAttribute(look, 2))
  for (const name of ['aBone', 'aPart', 'aSurf']) g.deleteAttribute(name)
  return g
}

export interface MarkView {
  x: number
  y: number
  z: number
  yaw: number
  /** seconds since it was planted */
  age: number
  /** 1 standing, 0 gone */
  up: number
}

const STANDARDS = 8

export class OrderMarks {
  readonly group = new THREE.Group()
  private readonly poles: THREE.InstancedMesh
  private readonly cloths: THREE.InstancedMesh
  private readonly rings: THREE.InstancedMesh
  private readonly look: THREE.InstancedBufferAttribute
  private readonly time = { value: 0 }
  private readonly textures: THREE.Texture[]
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly at = new THREE.Vector3()
  private readonly size = new THREE.Vector3()
  private readonly up = new THREE.Vector3(0, 1, 0)
  private n = 0

  constructor(faction: FactionId, glow: number, slots: number, quality: 'low' | 'high', shadow: boolean) {
    this.group.name = 'army-marks'
    const wide = quality === 'high' ? 128 : 64, map = new THREE.DataTexture(bannerBytes(faction, wide), wide, wide * 2)
    map.colorSpace = THREE.SRGBColorSpace
    finish(map)
    const weave = weaveTexture()
    this.textures = [map, weave]
    const pole = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, side: THREE.DoubleSide })
    pole.customProgramCacheKey = () => 'eb-army-pole'
    pole.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aLook; varying vec2 vLook; varying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLook = aLook; vRest = position;')
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vLook; varying vec3 vRest;')
        .replace('#include <color_fragment>', '#include <color_fragment>\nfloat ebG = sin(vRest.x * 420. + sin(vRest.y * 9.) * 3.) * sin(vRest.y * 14. + vRest.z * 260.);\ndiffuseColor.rgb *= .92 + .13 * ebG;')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vLook.x + ebG * .08, .05, 1.);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vLook.y;')
    }
    this.poles = new THREE.InstancedMesh(poleGeometry(faction), pole, STANDARDS)

    // The cloth hangs from the bar and moves more the lower it is, in ripples that run down and across.
    const sheet = new THREE.PlaneGeometry(STANDARD.wide, STANDARD.high, quality === 'high' ? 14 : 8, quality === 'high' ? 24 : 12)
    sheet.translate(0, STANDARD.pole - 0.255 - STANDARD.high / 2, 0.062)
    const cloth = new THREE.MeshStandardMaterial({ map, normalMap: weave, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.86, side: THREE.DoubleSide })
    cloth.customProgramCacheKey = () => 'eb-army-cloth'
    cloth.onBeforeCompile = (s) => {
      s.uniforms.uTime = this.time
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
uniform float uTime;
vec3 ebWave(vec2 at, float seed) {
  float low = 1. - at.y, t = uTime * 1.9 + seed;
  float z = low * (.05 + .075 * sin(t * .53) ) + low * (.055 * sin(at.x * 5.2 - t * 1.7 + low * 2.6) + .032 * sin(at.x * 9.1 + low * 7.4 - t * 2.6));
  return vec3(low * .02 * sin(t + low * 4.), low * low * .035, z);
}`)
        .replace('#include <beginnormal_vertex>', `float ebSeed = instanceMatrix[3].x * 1.7 + instanceMatrix[3].z;
vec3 ebW = ebWave(uv, ebSeed), ebX = ebWave(uv + vec2(.02, 0.), ebSeed) - ebW, ebY = ebWave(uv + vec2(0., .02), ebSeed) - ebW;
vec3 objectNormal = normalize(cross(vec3(${(STANDARD.wide * 0.02).toFixed(5)}, 0., 0.) + ebX, vec3(0., ${(STANDARD.high * 0.02).toFixed(5)}, 0.) + ebY));`)
        .replace('#include <begin_vertex>', 'vec3 transformed = position + ebW;')
    }
    this.cloths = new THREE.InstancedMesh(sheet, cloth, STANDARDS)

    const quad = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
    const count = slots + STANDARDS
    // x: 0 a chalk circle, 1 a running ring; y: how visible; z: its age
    this.look = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage)
    quad.setAttribute('aMark', this.look)
    const ring = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      uniforms: { uColor: { value: new THREE.Color(glow) } },
      vertexShader: `attribute vec3 aMark; varying vec3 vMark; varying vec2 vAt;
void main() { vMark = aMark; vAt = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }`,
      fragmentShader: `uniform vec3 uColor; varying vec3 vMark; varying vec2 vAt;
float chalk(vec2 p) { return fract(sin(dot(floor(p * 34.), vec2(12.99, 78.23))) * 43758.5); }
void main() {
  float r = length(vAt), w = fwidth(r) + .004, a;
  if (vMark.x < .5) {
    // A chalked circle.
    a = smoothstep(.13 + w, .13, abs(r - .78)) * (.55 + .45 * chalk(vAt));
  } else {
    // Two rings run out from the standard and die, a thin one stays.
    a = smoothstep(.012 + w, .012, abs(r - .5)) * .5;
    for (int i = 0; i < 2; i++) {
      float t = clamp(vMark.z * .8 - float(i) * .32, 0., 1.), q = t * .96;
      a = max(a, smoothstep(.05 + w, 0., abs(r - q)) * (1. - t) * step(.001, t) * 1.2);
    }
    a = max(a, smoothstep(.62, 0., r) * .1);
  }
  gl_FragColor = vec4(uColor, a * vMark.y * step(r, 1.));
  #include <colorspace_fragment>
}`,
    })
    this.rings = new THREE.InstancedMesh(quad, ring, count)
    this.rings.renderOrder = 2
    for (const mesh of [this.poles, this.cloths, this.rings]) {
      mesh.frustumCulled = false
      mesh.visible = false
      mesh.count = 0
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      this.group.add(mesh)
    }
    this.poles.castShadow = this.cloths.castShadow = shadow
    this.poles.receiveShadow = this.cloths.receiveShadow = true
    this.poles.name = 'army-standard-poles'
    this.cloths.name = 'army-standard-cloths'
    this.rings.name = 'army-order-rings'
  }

  begin(time: number): void {
    this.time.value = time % 3600
    this.poles.count = this.cloths.count = 0
    this.n = 0
  }

  standard(v: MarkView): void {
    if (v.up <= 0.001 || this.poles.count >= STANDARDS) return
    // Driven into the ground: drops the last hand's breadth and shivers.
    const k = Math.min(1, v.age / 0.42), drop = (1 - k * k) * 0.9, shake = Math.exp(-Math.max(0, v.age - 0.42) * 7) * Math.sin(v.age * 46) * 0.018 * (k < 1 ? 0 : 1)
    this.q.setFromAxisAngle(this.up, v.yaw)
    this.m.compose(this.at.set(v.x + shake, v.y + drop - (1 - v.up) * (STANDARD.pole + 0.4), v.z), this.q, this.size.set(1, 1, 1))
    this.poles.setMatrixAt(this.poles.count++, this.m)
    this.cloths.setMatrixAt(this.cloths.count++, this.m)
    this.ring(v.x, v.y, v.z, 5.2, 1, v.up * Math.min(1, v.age * 3) * (0.35 + 0.65 * Math.exp(-Math.max(0, v.age - 2.2))), v.age)
  }

  slot(x: number, y: number, z: number, shown: number): void {
    if (shown > 0.01) this.ring(x, y, z, 0.72, 0, shown * 0.8, 0)
  }

  private ring(x: number, y: number, z: number, size: number, kind: 0 | 1, shown: number, age: number): void {
    if (this.n >= this.look.count) return
    this.m.makeScale(size, 1, size).setPosition(x, y + 0.03, z)
    this.rings.setMatrixAt(this.n, this.m)
    this.look.setXYZ(this.n++, kind, shown, age)
  }

  end(): void {
    this.rings.count = this.n
    this.look.needsUpdate = true
    for (const mesh of [this.poles, this.cloths, this.rings]) {
      mesh.visible = mesh.count > 0
      mesh.instanceMatrix.needsUpdate = true
    }
  }

  dispose(): void {
    for (const mesh of [this.poles, this.cloths, this.rings]) {
      mesh.geometry.dispose()
      ;(mesh.material as THREE.Material).dispose()
      mesh.dispose()
    }
    for (const t of this.textures) t.dispose()
    this.group.removeFromParent()
  }
}

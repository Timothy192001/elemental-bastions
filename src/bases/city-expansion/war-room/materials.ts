// The War Room's materials. Scanned-looking pictures are worked out once and shared by every War Room on the page (the
// paving once a faction, the banner sheet once for all); each room has its own few materials, so one can go while
// another stands. No lights are added: near the braziers the lamplight is worked out per corner (`aLamp`).
import * as THREE from 'three'
import { FACTION_IDS, type FactionId } from '../../core/index.ts'
import { crestDistance } from './crest.ts'
import { surfacePixels, type SurfaceId } from './surfaces.ts'
import { WAR_ROOM_THEMES } from './theme.ts'

export function picture(data: Uint8Array<ArrayBuffer>, w: number, h: number, seen: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(data, w, h)
  t.colorSpace = seen ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}

type Pictures = Record<string, THREE.DataTexture>
const shared = new Map<string, { pictures: Pictures; users: number }>()

function take(key: string, make: () => Pictures): Pictures {
  let s = shared.get(key)
  if (!s) shared.set(key, (s = { pictures: make(), users: 0 }))
  s.users++
  return s.pictures
}
function give(key: string): void {
  const s = shared.get(key)
  if (!s || --s.users > 0) return
  shared.delete(key)
  for (const t of Object.values(s.pictures)) t.dispose()
}
/** How many sets of pictures are held right now (0 once every War Room is disposed). */
export const picturesHeld = (): number => shared.size

// ---- the banners ----

/** Tall over wide. */
export const BANNER_RATIO = 2.6
export const BANNER_VARIANTS = 3
/** Four factions across, three patterns up. */
function bannerSheet(column: number): THREE.DataTexture {
  const tall = Math.round(column * BANNER_RATIO), w = column * FACTION_IDS.length, h = tall * BANNER_VARIANTS
  const data = new Uint8Array(w * h * 4)
  const rgb = (hex: number): [number, number, number] => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255]
  const edge = (d: number, px: number): number => Math.min(1, Math.max(0, 0.5 - d / px))
  FACTION_IDS.forEach((f, col) => {
    const th = WAR_ROOM_THEMES[f]
    const cloth = rgb(th.cloth), border = rgb(th.border), thread = rgb(th.thread)
    // (one crest for all three patterns)
    const crest = new Float32Array(column * column)
    for (let y = 0; y < column; y++) for (let x = 0; x < column; x++) crest[y * column + x] = crestDistance(f, ((x + 0.5) / column - 0.5) * 2.9, ((y + 0.5) / column - 0.5) * 2.9)
    for (let v = 0; v < BANNER_VARIANTS; v++) for (let y = 0; y < tall; y++) for (let x = 0; x < column; x++) {
      const u = (x + 0.5) / column, down = (tall - y - 0.5) / column // 0 at the top, in banner widths
      const side = Math.min(u, 1 - u), px = 1.2 / column
      let field = 0, gold = 0
      field = edge(side - 0.085, px) // border
      gold = Math.max(edge(Math.abs(side - 0.1) - 0.011, px), edge(Math.abs(down - 0.12) - 0.011, px))
      if (down < 0.12) field = 1
      const low = down - 1.42
      if (v === 0) gold = Math.max(gold, edge(Math.abs(low - Math.abs(u - 0.5) * 0.7) - 0.018, px), edge(Math.abs(low - 0.13 - Math.abs(u - 0.5) * 0.7) - 0.01, px))
      if (v === 1) { field = Math.max(field, low > 0 ? 1 : 0); gold = Math.max(gold, edge(Math.abs(low) - 0.014, px), low > 0.05 ? edge(Math.abs(((u * 5 + low * 5) % 1) - 0.5) / 5 - 0.012, px) : 0) }
      if (v === 2) { field = Math.max(field, low > 0 && Math.floor(u * 6) % 2 === 0 ? 1 : 0); gold = Math.max(gold, edge(Math.abs(low) - 0.014, px), edge(Math.abs(low + 0.06) - 0.007, px)) }
      const cy = Math.round((0.77 - down + 0.5) * column)
      if (cy >= 0 && cy < column) gold = Math.max(gold, edge(crest[cy * column + x] / 2.9 - 0.021, px))
      // weave, wash and the grey of weather towards the hem
      const weave = 1 + (((x + y) & 1) ? 0.045 : -0.045) + (((x * 7919 + y * 104729 + v * 31) % 97) / 97 - 0.5) * 0.09
      const wash = (0.95 + 0.07 * Math.sin(u * 9 + down * 2.3 + v)) * (1 - 0.13 * Math.max(0, down / BANNER_RATIO - 0.55) * 2)
      const i = ((v * tall + y) * w + col * column + x) * 4
      for (let k = 0; k < 3; k++) {
        const base = cloth[k] + (border[k] - cloth[k]) * field
        data[i + k] = Math.max(0, Math.min(255, (base + (thread[k] - base) * gold) * weave * wash))
      }
      data[i + 3] = 255
    }
  })
  const t = picture(data, w, h, true)
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping
  return t
}
/** Where a faction's banner is in the sheet: `s` across and `t` down, both 0-1. */
export function bannerUv(f: FactionId, variant: number, s: number, t: number): [number, number] {
  const inset = 0.004
  return [(FACTION_IDS.indexOf(f) + inset + s * (1 - inset * 2)) / FACTION_IDS.length, (variant + inset + (1 - t) * (1 - inset * 2)) / BANNER_VARIANTS]
}

// ---- the materials ----

export type RoomMat = 'wood' | 'stone' | 'metal' | 'banner' | 'gem' | 'glow' | 'paving' | 'trophy' | 'map'

const FLAME_VERTEX = `
attribute float aSeed;
varying vec2 vUv;
varying float vSeed;
void main() {
  vUv = uv;
  vSeed = aSeed;
  vec4 o = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float s = length(instanceMatrix[0].xyz);
  vec2 to = cameraPosition.xz - o.xz;
  to /= max(length(to), 0.001);
  o.xyz += vec3(to.y, 0.0, -to.x) * position.x * s + vec3(0.0, position.y * s, 0.0);
  gl_Position = projectionMatrix * viewMatrix * o;
}`
const FLAME_FRAGMENT = `
uniform float uTime;
uniform vec3 uFire;
varying vec2 vUv;
varying float vSeed;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  float up = vUv.y;
  vec2 p = vec2(vUv.x * 3.2 + vSeed * 17.0, up * 2.6 - uTime * 2.3 + vSeed * 9.0);
  float n = noise(p) * 0.6 + noise(p * 2.3 + 4.0) * 0.4;
  float x = (vUv.x - 0.5) * 2.0 + (n - 0.5) * up * 1.3;
  float width = 0.62 * pow(max(1.0 - up, 0.0), 0.75) * smoothstep(-0.12, 0.2, up);
  float body = smoothstep(width, width * 0.35, abs(x)) * smoothstep(1.0, 0.55, up + (n - 0.5) * 0.7);
  if (body < 0.01) discard;
  vec3 hot = mix(uFire, vec3(1.0, 0.93, 0.72), smoothstep(0.35, 1.0, body) * (1.0 - up * 0.8));
  gl_FragColor = vec4(hot * body * 1.05, body * 0.6);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

export class WarRoomMaterials {
  readonly of: Readonly<Record<RoomMat, THREE.Material>>
  readonly flame: THREE.ShaderMaterial
  /** The land on the War Table; its picture is the table's own. */
  readonly map: THREE.MeshStandardMaterial
  private readonly time = { value: 0 }
  /** 1 by day, 0 at night. */
  readonly daylight = { value: 1 }
  private readonly lamp = { value: new THREE.Color() }
  private readonly keys: string[] = []
  private readonly glow: THREE.MeshBasicMaterial

  constructor(faction: FactionId, low: boolean) {
    const th = WAR_ROOM_THEMES[faction]
    this.lamp.value.setHex(th.fire)
    const hold = (key: string, make: () => Pictures): Pictures => { this.keys.push(key); return take(key, make) }
    const surface = (id: SurfaceId, size: number): Pictures => hold(`${id}|${size}|${id === 'paving' ? faction : ''}`, () => {
      const p = surfacePixels(id, size, faction)
      return { map: picture(p.color, size, size, true), normalMap: picture(p.normal, size, size, false), orm: picture(p.orm, size, size, false) }
    })
    const standard = (id: SurfaceId, size: number, bump: number, o: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial => {
      const s = surface(id, size)
      const m = new THREE.MeshStandardMaterial({ vertexColors: true, map: s.map, normalMap: s.normalMap, roughnessMap: s.orm, aoMap: s.orm, roughness: 1, metalness: 0, name: `war-${id}`, ...o })
      if (m.metalness > 0) m.metalnessMap = s.orm
      m.normalScale.setScalar(bump)
      return this.lit(m)
    }
    const size = low ? 256 : 512
    const banner = new THREE.MeshStandardMaterial({ vertexColors: true, map: hold(`banner|${low}`, () => ({ map: bannerSheet(low ? 96 : 160) })).map, side: THREE.DoubleSide, roughness: 0.94, metalness: 0, name: 'war-banner' })
    this.map = this.lit(new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, name: 'war-map' }))
    this.glow = new THREE.MeshBasicMaterial({ vertexColors: true, name: 'war-glow' })
    const gem = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.14, metalness: 0, transparent: true, opacity: 0.86, emissive: 0xffffff, emissiveIntensity: 0.12, envMapIntensity: 1.5, name: 'war-gem' })
    gem.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance *= vColor;')
    }
    gem.customProgramCacheKey = () => 'eb-war-gem'
    const metal = standard('metal', 256, 0.5, { metalness: 0.92 })
    const trophy = this.lit(new THREE.MeshStandardMaterial({ vertexColors: true, normalMap: metal.normalMap, metalness: 0.95, roughness: 0.27, envMapIntensity: 1.25, name: 'war-trophy' }))
    trophy.normalScale.setScalar(0.16)
    this.of = {
      wood: standard('wood', size, 0.9), stone: standard('stone', size, 1.1), paving: standard('paving', size, 1.1),
      metal, trophy, gem, banner: this.lit(banner, true), glow: this.glow, map: this.map,
    }
    this.flame = new THREE.ShaderMaterial({
      uniforms: { uTime: this.time, uFire: { value: new THREE.Color(th.fire) } }, vertexShader: FLAME_VERTEX, fragmentShader: FLAME_FRAGMENT,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, name: 'war-flame',
    })
    this.update(0)
  }

  /** Lamplight at night; loose cloth moves in the wind and lets the sun through. */
  private lit(m: THREE.MeshStandardMaterial, cloth = false): THREE.MeshStandardMaterial {
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uWarTime = this.time
      sh.uniforms.uWarDay = this.daylight
      sh.uniforms.uWarLamp = this.lamp
      sh.vertexShader = `attribute float aLamp;\nvarying float vLampLit;\n${cloth ? 'attribute float aLoose;\nuniform float uWarTime;\n' : ''}` + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  vLampLit = aLamp;
${cloth ? `{
  float gust = 0.6 + 0.4 * sin(uWarTime * 0.43 + position.x * 0.12);
  float w = sin(uWarTime * 1.6 + position.x * 1.1 + position.z * 0.9 - position.y * 1.4) * 0.05 + sin(uWarTime * 2.9 + position.x * 3.1 - position.y * 2.2) * 0.014;
  transformed += normal * (w * aLoose * gust);
}` : ''}`)
      sh.fragmentShader = 'uniform float uWarDay;\nuniform vec3 uWarLamp;\nvarying float vLampLit;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  totalEmissiveRadiance += diffuseColor.rgb * uWarLamp * (vLampLit * (1.0 - 0.94 * uWarDay));
${cloth ? '  if (!gl_FrontFacing) totalEmissiveRadiance += diffuseColor.rgb * diffuseColor.rgb * (0.5 * uWarDay);' : ''}`)
    }
    m.customProgramCacheKey = () => (cloth ? 'eb-war-cloth' : 'eb-war-lit')
    return m
  }

  update(time: number): void {
    this.time.value = time
    this.glow.color.setScalar(1.9 + 0.2 * Math.sin(time * 9.1) * Math.sin(time * 5.3 + 1) + 0.1 * Math.sin(time * 17.7))
  }

  dispose(): void {
    for (const m of Object.values(this.of)) m.dispose()
    this.flame.dispose()
    for (const k of this.keys.splice(0)) give(k)
  }
}

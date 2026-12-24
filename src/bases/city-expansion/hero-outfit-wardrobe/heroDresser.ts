// Puts an outfit on a hero who is already standing there, at once and as often as asked. The fighter's scanned weaves,
// normal maps and leather all stay: the robe is dyed under its weave, the sash apart from whatever else shares its cloth,
// and the metal goes on the buckles and on the embroidered thread of the hems only. Capes and shoulder plates are the
// fighter's own from character-forge's gear file, fetched the first time one is worn.
import * as THREE from 'three'
import { dressGear, type Captain } from '../../../game/captain.ts'
import { kitParts, type GearItem, type KitPart } from '../../../game/forge-gear.ts'
import { pickCharacter } from '../../../game/motion-cast.ts'
import { forgeGear, forgeStatus } from '../../../game/motion-loader.ts'
import type { FactionId } from '../../core/index.ts'
import { emblemSvg } from '../../factions/picker/index.ts'
import { leaveOff, linear, type HeroLook, type Rgb } from '../../hero/index.ts'
import { crestGeometry, crestTexture, type Cloth, type Patch } from './crestDecal.ts'
import { normalizeOutfit, optionOf, shownColor, type DyeOption, type Outfit } from './outfitCatalog.ts'

/** What a hero has to have: a `BaseHero` is one. */
export interface Dressable {
  readonly captain: Captain
  readonly look: HeroLook
}

/** The hem ribbons on each trim picture, linear: the band, and its thread (none: a plain band, which is all braid). */
interface Ribbon {
  band: Rgb
  thread: Rgb | null
}
const RIBBONS: Readonly<Record<FactionId, { robe: Ribbon; gear: Ribbon }>> = {
  stone: { robe: { band: [0.223, 0.156, 0.093], thread: null }, gear: { band: [0.034, 0.031, 0.023], thread: [0.413, 0.31, 0.159] } },
  flame: { robe: { band: [0.008, 0.005, 0.005], thread: [0.366, 0.205, 0.036] }, gear: { band: [0.011, 0.006, 0.007], thread: [0.565, 0.25, 0.04] } },
  tide: { robe: { band: [0.004, 0.007, 0.017], thread: [0.133, 0.216, 0.279] }, gear: { band: [0.005, 0.01, 0.027], thread: [0.323, 0.474, 0.546] } },
  gale: { robe: { band: [0.209, 0.082, 0.01], thread: [0.521, 0.456, 0.319] }, gear: { band: [0.611, 0.533, 0.397], thread: [0.407, 0.212, 0.032] } },
}

/** Where there is room for a crest: clear of the hood's hem and the sash (Gale's hood comes down so far that it is sewn on that). */
const CHEST: Readonly<Record<FactionId, Patch>> = {
  stone: { x: 0.1, y: 1.262, size: 0.085, side: 1 },
  flame: { x: 0.098, y: 1.29, size: 0.085, side: 1 },
  tide: { x: 0.098, y: 1.262, size: 0.085, side: 1 },
  gale: { x: 0.092, y: 1.345, size: 0.085, side: 1 },
}
const BACK: Readonly<Record<FactionId, Patch>> = {
  stone: { x: 0, y: 1.217, size: 0.17, side: -1 },
  flame: { x: 0, y: 1.25, size: 0.2, side: -1 },
  tide: { x: 0, y: 1.202, size: 0.15, side: -1 },
  gale: { x: 0, y: 1.35, size: 0.19, side: -1 },
}
const CAPE_BACK: Patch = { x: 0, y: 1.22, size: 0.24, side: -1 }

type Mat = THREE.MeshPhysicalMaterial
type Dye = { value: THREE.Color }
type Num = { value: number }

const set = (c: THREE.Color, [r, g, b]: Rgb, k = 1): THREE.Color => c.setRGB(r * k, g * k, b * k, THREE.LinearSRGBColorSpace)
const under = (dye: Rgb, tint: Rgb): Rgb => [dye[0] / tint[0], dye[1] / tint[1], dye[2] / tint[2]]

/** Adds to a material's shader after whatever has been added before. */
function patch(mat: THREE.Material, key: string, add: (sh: THREE.WebGLProgramParametersWithUniforms) => void): void {
  const before = mat.onBeforeCompile
  const was = mat.customProgramCacheKey()
  mat.onBeforeCompile = (sh, r) => {
    before.call(mat, sh, r)
    add(sh)
  }
  mat.customProgramCacheKey = () => `${was}|${key}`
  mat.needsUpdate = true
}

/** Another colour under the weave for the marked part (`aWdPart`) of a cloth. */
function partColor(sh: THREE.WebGLProgramParametersWithUniforms, color: string, on: string): void {
  sh.vertexShader = 'attribute float aWdPart;\nvarying float vWdPart;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWdPart = aWdPart;')
  sh.fragmentShader = `uniform vec3 ${color};\n${on === '1.0' ? '' : `uniform float ${on};\n`}varying float vWdPart;\n` + sh.fragmentShader.replace('#include <map_fragment>', `diffuseColor.rgb = mix(diffuseColor.rgb, ${color}, step(0.5, vWdPart) * ${on});\n#include <map_fragment>`)
}

/** One hero's dyes: every patched material reads the same few. */
class Dyes {
  readonly sash: Dye = { value: new THREE.Color() }
  readonly sashOn: Num = { value: 0 }
  readonly edge: Dye = { value: new THREE.Color() }
  readonly edgeOn: Num = { value: 0 }
  readonly metal: Dye = { value: new THREE.Color() }
  readonly metalOn: Num = { value: 0 }

  /** The cloth that the sash is cut from: only the marked part is dyed. */
  patchSash(mat: THREE.Material): void {
    patch(mat, 'wardrobe-sash', (sh) => {
      sh.uniforms.uWdSash = this.sash
      sh.uniforms.uWdSashOn = this.sashOn
      partColor(sh, 'uWdSash', 'uWdSashOn')
    })
  }

  /** The robe's cloth also lines the trousers and the tunic: those stay as they are, whatever the robe is dyed. */
  patchCoat(mat: Mat): void {
    const lining = { value: mat.color.clone() }
    patch(mat, 'wardrobe-coat', (sh) => {
      sh.uniforms.uWdLining = lining
      partColor(sh, 'uWdLining', '1.0')
    })
  }

  /** The trim's picture: ribbons on its upper half, leather straps (left alone) below. */
  patchTrim(mat: THREE.Material, r: Ribbon): void {
    const band = { value: set(new THREE.Color(), r.band) }
    const thread = { value: set(new THREE.Color(), r.thread ?? r.band) }
    patch(mat, r.thread ? 'wardrobe-trim' : 'wardrobe-braid', (sh) => {
      Object.assign(sh.uniforms, { uWdBand: band, uWdThread: thread, uWdEdge: this.edge, uWdEdgeOn: this.edgeOn, uWdMetal: this.metal, uWdMetalOn: this.metalOn })
      sh.fragmentShader = 'uniform vec3 uWdBand;\nuniform vec3 uWdThread;\nuniform vec3 uWdEdge;\nuniform float uWdEdgeOn;\nuniform vec3 uWdMetal;\nuniform float uWdMetalOn;\n' + sh.fragmentShader
        .replace('#include <map_fragment>', `#include <map_fragment>
float wdThread = 0.0;
#ifdef USE_MAP
if (fract(vMapUv.y) < 0.555) {
  vec3 wdC = diffuseColor.rgb;
  ${r.thread ? 'vec3 wdD = uWdThread - uWdBand;\n  wdThread = smoothstep(0.25, 0.75, dot(wdC - uWdBand, wdD) / dot(wdD, wdD));' : 'wdThread = 1.0;'}
  float wdShade = clamp(dot(wdC, vec3(0.333)) / dot(uWdBand, vec3(0.333)), 0.35, 1.25);
  vec3 wdBand = mix(wdC, uWdEdge * wdShade, uWdEdgeOn);
  diffuseColor.rgb = mix(wdBand, mix(wdC, uWdMetal${r.thread ? '' : ' * wdShade'}, uWdMetalOn), wdThread);
}
#endif`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.45, wdThread * uWdMetalOn);')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.6, wdThread * uWdMetalOn);')
    })
  }
}

interface OwnLook {
  color: THREE.Color
  sheen: THREE.Color | null
  rough: number
  tint: Rgb
}

const PLAIN: Rgb = [1, 1, 1]
/**
 * Some cloths of the fighters have their colour in the vertices (Gale's orange sash, Flame's cape), where others have only
 * grey shading. That colour, 1 a channel where there is none: a dye is divided by it, and comes out as it was picked.
 */
export function bakedTint(geo: THREE.BufferGeometry, is: (vertex: number) => boolean = () => true): Rgb {
  const c = geo.getAttribute('color')
  if (!c) return PLAIN
  const sum = [0, 0, 0]
  let n = 0
  for (let i = 0; i < c.count; i++) if (is(i)) {
    sum[0] += c.getX(i)
    sum[1] += c.getY(i)
    sum[2] += c.getZ(i)
    n++
  }
  if (!n || Math.max(...sum) < Math.min(...sum) * 1.1) return PLAIN
  const [r, g, b] = sum.map((v) => Math.max(0.02, v / n / SHADING))
  return [r, g, b]
}
/** how bright the plain shading is in the middle */
const SHADING = 0.77

/** Parts that do not go with the rest of their cloth: the sash, and linings (no cloth has both). */
const APART = /^Sash|Lining$/
interface Marks {
  names: readonly string[]
  of: ArrayLike<number>
}
const marked = new WeakMap<THREE.BufferGeometry, THREE.BufferAttribute>()
/** Which vertices are of such a part; null for a shape without one. */
function partMarks(full: THREE.BufferGeometry): THREE.BufferAttribute | null {
  const p = full.userData.parts as Marks | undefined
  if (!p?.names.some((n) => APART.test(n))) return null
  let a = marked.get(full)
  if (!a) {
    const is = p.names.map((n) => (APART.test(n) ? 1 : 0))
    marked.set(full, (a = new THREE.BufferAttribute(Float32Array.from({ length: full.getAttribute('position').count }, (_, i) => is[p.of[i]]), 1)))
  }
  return a
}

export class HeroDresser {
  outfit: Outfit = normalizeOutfit()
  private readonly hero: Dressable
  private readonly dyes = new Dyes()
  private readonly own = new Map<Mat, OwnLook>()
  private readonly mats: Mat[] = []
  private sashTint: Rgb = PLAIN
  /** the body mesh with the whole skeleton: what is added hangs on it too */
  private readonly first: THREE.SkinnedMesh
  private readonly gear: THREE.SkinnedMesh[] = []
  private readonly gearMats = new Map<string, Mat>()
  private readonly crests: THREE.SkinnedMesh[] = []
  private crestMat: THREE.MeshStandardMaterial | null = null
  private crestKey = ''
  private worn = 'none'
  /** counts up with each outfit: a gear file that comes late for one taken off again is not put on */
  private turn = 0
  private gone = false

  constructor(hero: Dressable) {
    this.hero = hero
    const { captain, look } = hero
    const parts = captain.lod.parts()
    if (!parts.length) throw new Error('this body has no parts to dress')
    this.first = parts.reduce((a, b) => (b.mesh.skeleton.bones.length > a.mesh.skeleton.bones.length ? b : a)).mesh
    for (const m of new Set(parts.map((p) => p.mesh.material as Mat))) {
      this.mats.push(m)
      this.remember(m)
      if (/^(wrap|under)$/.test(m.name)) this.dyes.patchSash(m)
      if (m.name === 'coat') this.dyes.patchCoat(m)
      if (m.name === 'trim') this.dyes.patchTrim(m, RIBBONS[look.faction].robe)
    }
    for (const { geo } of parts) {
      const p = geo.userData.parts as Marks | undefined
      const sash = p?.names.findIndex((n) => /^Sash$/.test(n)) ?? -1
      if (p && sash >= 0 && Array.prototype.includes.call(p.of, sash)) this.sashTint = bakedTint(geo, (v) => p.of[v] === sash)
    }
    // (the body has one such door for its shapes: what the starter outfit leaves off goes through it as well)
    const off = this.off()
    captain.lod.through((g, full) => {
      const shown = off ? off(g, full) : g
      const a = partMarks(full)
      if (a && shown.getAttribute('aWdPart') !== a) shown.setAttribute('aWdPart', a)
      return shown
    })
  }

  private off(): ReturnType<typeof leaveOff> | null {
    const { leaveOff: list } = this.hero.look.outfit
    return list.length ? leaveOff(list) : null
  }

  private remember(m: Mat, tint = PLAIN): void {
    this.own.set(m, { color: m.color.clone(), sheen: m.sheenColor?.clone() ?? null, rough: m.roughness, tint })
  }

  /** A dye on a whole material, or its own colours back. */
  private dye(m: Mat, d: DyeOption): void {
    const was = this.own.get(m)!
    m.color.copy(was.color)
    m.roughness = was.rough
    if (was.sheen) m.sheenColor.copy(was.sheen)
    if (d.hex === null) return
    const c = linear(d.hex)
    set(m.color, under(c, was.tint))
    m.roughness = was.rough * d.rough
    // (the fuzz of a cloth is a paler breath of its dye, as on the fighters' own)
    if (was.sheen) set(m.sheenColor, c, 0.25).addScalar(0.02)
  }

  /**
   * Wear this. Dyes and crest show with the next frame; the promise tells when a cape or plates are on too, and is false
   * if they could not be had (the rest is worn all the same). Never rejects.
   */
  async apply(next: Outfit): Promise<boolean> {
    if (this.gone) return false
    const outfit = (this.outfit = normalizeOutfit(next))
    const turn = ++this.turn
    this.paint()
    const mantle = optionOf('mantle', outfit.mantle)
    if (this.worn !== mantle.id) this.takeOff()
    this.sewCrests()
    if (this.worn === mantle.id) return true
    const { element } = this.hero.look.outfit
    const list = forgeStatus().characters
    const id = pickCharacter(list, element, 'foe') ?? pickCharacter(list, element, 'player')
    const kit = id === null ? null : await forgeGear(id).catch(() => null)
    if (this.gone || turn !== this.turn) return true // (something else is worn by now)
    const piece = (item: GearItem): KitPart[] | null => (kit ? kitParts(kit, [item], 'robes', this.first.skeleton, false) : null)
    const cape = mantle.cape ? piece('cape') : []
    const plates = mantle.plates ? piece('pauldrons') : []
    if (!cape || !plates) return false
    for (const { mat, geo } of cape) this.putOn(mat, geo)
    for (const { mat, geo } of plates) {
      if (mantle.plates === 1) geo.setIndex(leftHalf(geo))
      this.putOn(mat, geo)
    }
    this.worn = mantle.id
    this.paint()
    this.sewCrests()
    return true
  }

  /** The hero's own colours were set again (`BaseHero.customize`): dye them anew. */
  refresh(): Promise<boolean> {
    return this.apply(this.outfit)
  }

  private paint(): void {
    const { dyes: d, outfit, hero } = this
    const fabric = optionOf('fabric', outfit.fabric)
    const metal = optionOf('metal', outfit.metal)
    const sash = optionOf('sash', outfit.sash)
    d.sashOn.value = sash.hex === null ? 0 : 1
    if (sash.hex !== null) set(d.sash.value, under(linear(sash.hex), this.sashTint))
    d.edgeOn.value = fabric.hex === null ? 0 : 1
    set(d.edge.value, linear(fabric.edge))
    d.metalOn.value = metal.hex === null ? 0 : 1
    if (metal.hex !== null) set(d.metal.value, linear(metal.hex))
    for (const m of [...this.mats, ...this.gearMats.values()]) {
      if (m.name === 'coat') this.dye(m, fabric)
      else if (m.name === 'metal') this.dye(m, metal)
      else if (m.name === 'wrap' && !this.mats.includes(m)) this.dye(m, sash) // (a cape goes with the sash)
    }
    if (this.crestMat) set(this.crestMat.color, linear(shownColor(hero.look.faction, 'metal', outfit.metal)))
  }

  private hang(name: string, geo: THREE.BufferGeometry, mat: THREE.Material): THREE.SkinnedMesh {
    const { first } = this
    const m = new THREE.SkinnedMesh(geo, mat)
    m.name = name
    m.castShadow = m.receiveShadow = true
    m.frustumCulled = false
    m.position.copy(first.position)
    m.quaternion.copy(first.quaternion)
    m.scale.copy(first.scale)
    first.parent!.add(m)
    m.bind(first.skeleton, first.bindMatrix)
    return m
  }

  private putOn(from: THREE.MeshStandardMaterial, geo: THREE.BufferGeometry): void {
    let mat = this.gearMats.get(from.uuid)
    if (!mat) {
      // (the pictures are shared with every fighter of this kind; the colours are this hero's)
      this.gearMats.set(from.uuid, (mat = from.clone() as Mat))
      dressGear(this.hero.captain.root, [mat])
      if (mat.name === 'trim') this.dyes.patchTrim(mat, RIBBONS[this.hero.look.faction].gear)
      this.remember(mat, mat.name === 'wrap' ? bakedTint(geo) : PLAIN)
    }
    this.gear.push(this.hang(`wardrobe_${from.name}`, geo, mat))
  }

  private takeOff(): void {
    for (const m of this.gear.splice(0)) {
      m.removeFromParent()
      m.geometry.dispose()
    }
    this.worn = 'none'
  }

  /** The crests, on whatever is outermost now: a cape has the one on the back. */
  private sewCrests(): void {
    const crest = optionOf('crest', this.outfit.crest)
    const caped = optionOf('mantle', this.worn).cape
    const key = `${crest.id}|${caped}`
    if (key === this.crestKey) return
    this.crestKey = key
    this.unpick()
    if (!crest.chest && !crest.back) return
    const { faction } = this.hero.look
    this.crestMat ??= new THREE.MeshStandardMaterial({
      name: 'wardrobe_crest', map: crestTexture(emblemSvg(faction)), transparent: true, alphaTest: 0.02, depthWrite: false,
      roughness: 0.5, metalness: 0.45, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    })
    this.paint()
    const names = (m: THREE.SkinnedMesh): string[] => m.skeleton.bones.map((b) => b.name)
    const cloths: Cloth[] = this.hero.captain.lod.parts().flatMap(({ mesh, geo }) => {
      const p = geo.userData.parts as Marks | undefined
      if (!p) return []
      const is = p.names.map((n) => /^(Coat|Tunic|Hood)/.test(n))
      return [{ geo, bones: names(mesh), only: (v: number) => is[p.of[v]] }]
    })
    // (shoulder plates and buckles are no place for a needle)
    for (const m of this.gear) if (m.name === 'wardrobe_wrap') cloths.push({ geo: m.geometry, bones: names(m) })
    for (const place of [...(crest.chest ? [CHEST[faction]] : []), ...(crest.back ? [caped ? CAPE_BACK : BACK[faction]] : [])]) {
      const geo = crestGeometry(place, cloths, names(this.first))
      if (!geo) continue
      const m = this.hang('wardrobe_crest', geo, this.crestMat)
      m.castShadow = false
      this.crests.push(m)
    }
  }

  private unpick(): void {
    for (const m of this.crests.splice(0)) {
      m.removeFromParent()
      m.geometry.dispose()
    }
  }

  /** What is on, for a lab or a test hook. */
  info(): { outfit: Outfit; mantle: string; meshes: number; triangles: number; crests: number } {
    const on = [...this.gear, ...this.crests]
    return { outfit: this.outfit, mantle: this.worn, meshes: on.length, triangles: on.reduce((n, m) => n + m.geometry.index!.count / 3, 0), crests: this.crests.length }
  }

  /** Everything off again, the robe as tailored. Before the hero's own `dispose`, or to let the hero live on without it. */
  dispose(): void {
    if (this.gone) return
    this.outfit = normalizeOutfit()
    this.paint()
    this.gone = true
    this.takeOff()
    this.unpick()
    this.hero.captain.lod.through(this.off())
    for (const m of this.gearMats.values()) m.dispose()
    this.crestMat?.map?.dispose()
    this.crestMat?.dispose()
  }
}

/** The triangles on the hero's left (+x). */
function leftHalf(geo: THREE.BufferGeometry): THREE.BufferAttribute {
  const pos = geo.getAttribute('position')
  const from = geo.index!.array
  const kept: number[] = []
  for (let i = 0; i < from.length; i += 3) if (pos.getX(from[i]) > 0) kept.push(from[i], from[i + 1], from[i + 2])
  return new THREE.BufferAttribute(new Uint32Array(kept), 1)
}

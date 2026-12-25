// Lays the detail over the floors one walkable city already has. Nothing is added to the scene: each ground material keeps
// its pictures and whatever shader another feature gave it, and gets a few lines more at places in three.js's own shader
// that nobody else writes to. All of it is laid out in world metres, so it runs on from one floor to the next.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import type { CityWorld } from '../../bases/integration/city-details/city.ts'
import { zoneOf } from '../../bases/layout/index.ts'
import { buildShapes } from '../../bases/walker/index.ts'
import { FLOOR, contactMap, standing } from './contact.ts'
import { DETAIL, LOOKS, type GroundLook } from './looks.ts'
import { paintDetail, type Detail } from './paint.ts'

/** 'court': the yard, which knows where its streets run · 'paving' · 'road' · 'earth': ground with no stone on it */
export type FloorKind = 'court' | 'paving' | 'road' | 'earth'

const NAMES: Readonly<Record<string, FloorKind>> = {
  'city-paving': 'paving', 'city-road': 'road', 'city-ground': 'earth', 'city-field': 'earth',
  'cd-cobble': 'road', 'cd-field': 'paving',
}

export function kindOf(mesh: THREE.Mesh, faction: FactionId): FloorKind | null {
  const m = mesh.material
  if (!(m instanceof THREE.MeshStandardMaterial)) return null
  if (mesh.geometry.hasAttribute('aPaved')) return 'court'
  return NAMES[m.name] ?? (m.name === `${faction}-paver` ? 'paving' : null)
}

const vec3 = (v: readonly number[]): THREE.Vector3 => new THREE.Vector3(v[0], v[1], v[2])

type Uniforms = Record<string, THREE.IUniform>

function uniformsOf(look: GroundLook, mask: THREE.Texture, relief: THREE.Texture | null, contact: THREE.Texture, yard: THREE.Vector2): Uniforms {
  const soil = new THREE.Color(look.soil)
  return {
    pvMask: { value: mask },
    ...(relief && { pvRelief: { value: relief } }),
    pvContact: { value: contact },
    pvSoil: { value: soil },
    pvCrack: { value: vec3(look.crack) },
    pvStain: { value: vec3(look.stain) },
    pvShade: { value: vec3(look.shade) },
    // cover, broken, stained, swing
    pvWear: { value: new THREE.Vector4(look.cover, look.broken, look.stained, look.swing) },
    pvRough: { value: look.rough },
    pvYard: { value: yard },
  }
}

const f = (x: number): string => x.toFixed(5)

/** How much earth may lie on each kind of floor: a share of the look's own, and what is there at least. */
const OPEN: Readonly<Record<FloorKind, string>> = {
  court: 'mix(1.0, 0.3, smoothstep(0.2, 0.62, vPvPaved))', paving: '0.12', road: '0.3', earth: '1.0',
}

/** The shader's few lines, put in after everything other features have done to it. */
export function wearShader(s: { vertexShader: string; fragmentShader: string }, kind: FloorKind, relief: boolean): void {
  const court = kind === 'court'
  const put = (code: string, chunk: string, lines: string): string => code.replace(chunk, `${chunk}\n${lines}`)
  const declared = /attribute\s+float\s+aPaved\s*;/.test(s.vertexShader)
  s.vertexShader = put(put(s.vertexShader, '#include <common>', `
    varying vec4 vPv;
    ${court ? `${declared ? '' : 'attribute float aPaved;'}\nvarying float vPvPaved;` : ''}`),
  '#include <fog_vertex>', `
    vPv = vec4((modelMatrix * vec4(transformed, 1.0)).xyz, normalize(mat3(modelMatrix) * objectNormal).y);
    ${court ? 'vPvPaved = aPaved;' : ''}`)

  let g = put(s.fragmentShader, '#include <common>', `
    varying vec4 vPv;
    ${court ? 'varying float vPvPaved;' : ''}
    uniform sampler2D pvMask, pvContact${relief ? ', pvRelief' : ''};
    uniform vec3 pvSoil, pvCrack, pvStain, pvShade;
    uniform vec4 pvWear;
    uniform float pvRough;
    uniform vec2 pvYard;`)
  // Colour. `pvUp` keeps all of it off the sides of steps and kerbs.
  g = put(g, '#include <alphamap_fragment>', `
    float pvUp = smoothstep(0.6, 0.95, vPv.w);
    vec2 pvUv = vPv.xz * ${f(1 / DETAIL.tile)};
    vec4 pvM = texture2D(pvMask, pvUv);
    float pvTone = texture2D(pvMask, vec2(pvUv.y, -pvUv.x) * ${f(DETAIL.broad)} + 0.37).a;
    float pvEarth = smoothstep(0.44, 0.6, pvTone * 0.72 + pvM.a * 0.2 + pvM.g * 0.16 + (pvWear.x - 0.5) * 0.7 ${kind === 'earth' ? '+ 0.3' : ''});
    pvEarth *= ${OPEN[kind]};
    ${court ? 'pvEarth = max(pvEarth, 1.0 - smoothstep(0.92, 1.0, length((vPv.xz - pvYard) / vec2(9.9, 8.25)) + (pvM.g - 0.5) * 0.06));' : ''}
    pvEarth *= 0.92 * pvUp;
    float pvSplit = pvM.r * smoothstep(0.78 - pvWear.y * 0.6, 0.92 - pvWear.y * 0.5, 1.0 - pvTone + pvM.a * 0.3) * pvUp;
    vec3 pvStone = diffuseColor.rgb * (1.0 + ((pvTone - 0.5) + (pvM.a - 0.5) * 0.6) * pvWear.w * pvUp);
    pvStone *= mix(vec3(1.0), pvStain, smoothstep(0.56, 0.24, pvTone) * pvWear.z * pvUp);
    pvStone *= mix(vec3(1.0), pvCrack, pvSplit * 0.85);
    vec3 pvClay = pvSoil * (0.5 + pvM.g) * (0.86 + pvM.a * 0.28) * (1.0 - pvM.b * 0.55);
    ${court ? 'pvClay *= clamp(vColor.r * 1.7, 0.5, 1.2);' : ''}
    diffuseColor.rgb = mix(pvStone, pvClay, pvEarth);
    vec2 pvAt = (vPv.xz - vec2(${f(FLOOR.minX)}, ${f(FLOOR.minZ)})) / vec2(${f(FLOOR.maxX - FLOOR.minX)}, ${f(FLOOR.maxZ - FLOOR.minZ)});
    float pvFoot = texture2D(pvContact, pvAt).r * smoothstep(0.9, 0.2, vPv.y);
    diffuseColor.rgb *= mix(vec3(1.0), pvShade, pvFoot * 0.72);`)
  // (a glow in the joints lies under the earth too)
  g = put(g, '#include <metalnessmap_fragment>', `
    roughnessFactor = mix(roughnessFactor + pvSplit * 0.15, pvRough, pvEarth);
    metalnessFactor *= 1.0 - pvEarth;
    totalEmissiveRadiance *= 1.0 - pvEarth;`)
  // The slabs' own relief is buried where earth lies, with or without the earth's.
  g = put(g, '#include <clearcoat_normal_fragment_maps>', `
    normal = normalize(mix(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), pvEarth * 0.9));
    ${relief ? `vec4 pvR = texture2D(pvRelief, pvUv) * 2.0 - 1.0;
    vec2 pvLean = mix(pvR.xy * pvSplit, pvR.zw, pvEarth) * 1.3 * pvUp;
    normal = normalize(normal + (viewMatrix * vec4(pvLean.x, 0.0, pvLean.y, 0.0)).xyz);` : ''}`)
  g = put(g, '#include <aomap_fragment>', `
    float pvSky = 1.0 - pvFoot * 0.6;
    reflectedLight.indirectDiffuse *= pvSky;
    reflectedLight.indirectSpecular *= pvSky * (1.0 - pvEarth * 0.5);`)
  s.fragmentShader = g
}

function picture(data: Uint8Array<ArrayBuffer>, size: number, anisotropy: number): THREE.DataTexture {
  const t = new THREE.DataTexture(data, size, size)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = anisotropy
  t.needsUpdate = true
  return t
}

export type World = Pick<CityWorld, 'scene' | 'plan' | 'quality' | 'colliders' | 'switchView' | 'place' | 'dispose'>

export const paintFor = (world: Pick<CityWorld, 'plan' | 'quality'>): Promise<Detail> => {
  const { faction, seed } = world.plan
  return paintDetail(LOOKS[faction], seed * 131 + faction.charCodeAt(0), DETAIL.size[world.quality], () => new Promise((go) => setTimeout(go, 0)))
}

/** One city's floors, worn. */
export class WornFloor {
  /** the materials that were changed, by kind (for checks) */
  readonly worn = new Map<THREE.MeshStandardMaterial, FloorKind>()
  readonly contact: THREE.DataTexture
  private readonly world: World
  private readonly faction: FactionId
  private readonly uniforms: Uniforms
  private readonly pictures: THREE.Texture[]
  private readonly undo: (() => void)[] = []
  private readonly ended: () => void
  private gone = false

  /** `ended`: told once when it is over, also when the city itself goes. */
  constructor(world: World, detail: Detail, ended: () => void = () => undefined) {
    this.world = world
    this.ended = ended
    this.faction = world.plan.faction
    const low = world.quality === 'low'
    const mask = picture(detail.mask, detail.size, low ? 2 : 4)
    const relief = low ? null : picture(detail.relief, detail.size, 4)
    const [w, h] = low ? [256, 400] : [512, 800]
    this.contact = new THREE.DataTexture(new Uint8Array(w * h), w, h, THREE.RedFormat)
    this.contact.magFilter = this.contact.minFilter = THREE.LinearFilter
    this.pictures = relief ? [mask, relief, this.contact] : [mask, this.contact]
    const yard = zoneOf(world.plan.layout, 'training-ground').centre
    this.uniforms = uniformsOf(LOOKS[this.faction], mask, relief, this.contact, new THREE.Vector2(yard.x, yard.z))
    this.shade()
    this.wear(world.scene)
    this.follow()
  }

  /** The contact shade again: something was built, or another view has other things in it. */
  shade(): void {
    const { data, width, height } = this.contact.image as { data: Uint8Array; width: number; height: number }
    contactMap(standing(buildShapes(this.world.colliders()), this.world.plan.layout.walls.gateOpening), width, height, data)
    this.contact.needsUpdate = true
  }

  wear(root: THREE.Object3D): void {
    root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      const kind = kindOf(o, this.faction)
      const m = o.material as THREE.MeshStandardMaterial
      if (kind && !this.worn.has(m)) this.dress(m, kind)
    })
  }

  private dress(m: THREE.MeshStandardMaterial, kind: FloorKind): void {
    const { uniforms } = this
    const relief = !!uniforms.pvRelief
    const { onBeforeCompile: before, customProgramCacheKey: key } = m
    const id = `${key.call(m)}|paving-detail-${kind}${relief ? '' : '-low'}`
    const compile: THREE.Material['onBeforeCompile'] = (s, renderer) => {
      before.call(m, s, renderer)
      Object.assign(s.uniforms, uniforms)
      wearShader(s, kind, relief)
    }
    const name = (): string => id
    m.onBeforeCompile = compile
    m.customProgramCacheKey = name
    m.needsUpdate = true
    this.worn.set(m, kind)
    this.undo.push(() => {
      // (another feature may have put the material back to how it was before us both)
      if (m.onBeforeCompile === compile) m.onBeforeCompile = before
      if (m.customProgramCacheKey === name) m.customProgramCacheKey = key
      m.needsUpdate = true
    })
  }

  /** Hears of this one city's changes. The open field of "Defend" comes only when it is first asked for. */
  private follow(): void {
    const { world, undo } = this
    const added = ({ child }: { child: THREE.Object3D }): void => this.wear(child)
    world.scene.addEventListener('childadded', added)
    undo.push(() => world.scene.removeEventListener('childadded', added))
    const { switchView, place, dispose } = world
    const views: World['switchView'] = (next, player) => {
      switchView.call(world, next, player)
      this.shade()
    }
    const places: World['place'] = (index, b, player) => {
      const said = place.call(world, index, b, player)
      this.shade()
      return said
    }
    const ends: World['dispose'] = () => {
      this.dispose()
      dispose.call(world)
    }
    Object.assign(world, { switchView: views, place: places, dispose: ends })
    undo.push(() => {
      if (world.switchView === views) world.switchView = switchView
      if (world.place === places) world.place = place
      if (world.dispose === ends) world.dispose = dispose
    })
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    for (const off of this.undo.reverse()) off()
    this.worn.clear()
    for (const t of this.pictures) t.dispose()
    this.ended()
  }
}

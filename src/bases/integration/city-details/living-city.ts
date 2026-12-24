// The city's own life on top of its citizens: a watch on the walls, keepers at the stalls nobody minds, sparks and
// embers at the forge, flags along the battlements, smoke over chimneys and braziers. The first half is pure (where
// everything goes); `LivingCity` draws it for one district. Nothing here stands in the open yard, and nothing is made
// once it runs: one draw call for all the smoke, one for all the sparks, instanced figures and flags.
import * as THREE from 'three'
import type { Placement } from '../../city-details/banners-emblems-water/index.ts'
import { firePoint, type FirePlace, type SmokeVent } from '../../city-details/lighting-atmosphere/index.ts'
import {
  createLivingCitizensSystem, type CitizenCollider, type CitizenWaypoint, type LivingCitizensSystem,
} from '../../city-details/living-citizens/index.ts'
import type { PlacedBuilding } from '../../city-details/modular-buildings/index.ts'
import type { PropPlacement } from '../../city-details/street-props/index.ts'
import type { Walkway } from '../../city-details/walls-gates-towers/index.ts'
import { makeRng, type FactionId } from '../../core/index.ts'
import type { CityQuality } from './plan.ts'

/** Budgets. `every`: metres between flags on the walls. `sparks`: the pool, embers included. */
export const LIFE: Readonly<Record<CityQuality, { guards: number; every: number; sparks: number; puffs: number; chimneys: number; braziers: number }>> = {
  low: { guards: 4, every: 14, sparks: 72, puffs: 8, chimneys: 4, braziers: 4 },
  medium: { guards: 8, every: 9.5, sparks: 128, puffs: 14, chimneys: 8, braziers: 8 },
  high: { guards: 10, every: 7.5, sparks: 192, puffs: 18, chimneys: 12, braziers: 14 },
}

/** A hammer blow's sparks, and the share of the pool that rises off the coals all the time. */
export const SPARK = { burst: 16, embers: 0.25 } as const

/** Metres kept from the ends of a stretch of wall. */
const INSET = 1.4
/** Above the wall walk: the top of the parapet the flagpoles are set in. */
const PARAPET = 1.05

interface Deck { ax: number; az: number; bx: number; bz: number; y: number; length: number; side: string }

/** The straight walks along the curtain wall, without the gate's and the towers' platforms. */
function decks(walkways: readonly Walkway[]): Deck[] {
  return walkways.flatMap(({ id, kind, from, to }) => {
    const length = Math.hypot(to.x - from.x, to.z - from.z)
    if (kind !== 'deck' || !id.endsWith('/walk') || length < 8) return []
    return [{ ax: from.x, az: from.z, bx: to.x, bz: to.z, y: from.y, length, side: id.split('-')[0] }]
  })
}

/** Yaw that looks out of the city from a stretch of wall. */
const outward = (d: Deck): number =>
  Math.abs(d.bx - d.ax) > Math.abs(d.bz - d.az) ? (d.az > 0 ? 0 : Math.PI) : (d.ax > 0 ? Math.PI / 2 : -Math.PI / 2)

/** Beats on the wall walk, one guard each: shared round the sides, so a small watch still covers all four. */
export function wallWatch(walkways: readonly Walkway[], count: number): CitizenWaypoint[] {
  const sides = new Map<string, Deck[]>()
  for (const d of decks(walkways)) sides.set(d.side, [...(sides.get(d.side) ?? []), d])
  const order: Deck[] = []
  for (let i = 0; [...sides.values()].some((s) => i < s.length); i++) for (const s of sides.values()) if (i < s.length) order.push(s[i])
  return order.slice(0, count).flatMap((d, i) => {
    const t = INSET / d.length
    const at = (k: number) => ({ x: d.ax + (d.bx - d.ax) * k, z: d.az + (d.bz - d.az) * k })
    const beat = { activity: 'idle', role: 'guard', patrol: `wall-${i}`, stay: [2, 6] } as const
    return [
      // out over the parapet at one end, back over the yard at the other
      { id: `wall-${i}-a`, ...at(t), yaw: outward(d), links: [`wall-${i}-b`], ...beat },
      { id: `wall-${i}-b`, ...at(1 - t), yaw: outward(d) + Math.PI, ...beat },
    ]
  })
}

/** A keeper for each stall without one, standing where the others stand behind theirs. */
export function stallKeepers(stalls: readonly PropPlacement[], waypoints: readonly CitizenWaypoint[]): CitizenWaypoint[] {
  const merchants = waypoints.filter((w) => w.role === 'merchant')
  const minds = (s: PropPlacement) => merchants.find((w) => Math.hypot(w.x - s.x, w.z - s.z) < 2)
  const model = stalls.find(minds)
  if (!model) return []
  const m = minds(model)!
  const back = Math.hypot(m.x - model.x, m.z - model.z)
  return stalls.filter((s) => !minds(s)).map((s, i) => {
    const yaw = s.yaw ?? 0
    return { id: `keeper-${i}`, x: s.x - Math.sin(yaw) * back, z: s.z - Math.cos(yaw) * back, yaw, role: 'merchant', activity: 'work', prop: false }
  })
}

/** Pennants set into the parapet, evenly along each stretch, their faces to the yard and the field. */
export function wallFlags(walkways: readonly Walkway[], every: number): Placement[] {
  return decks(walkways).flatMap((d) => {
    const n = Math.max(1, Math.round(d.length / every))
    const yaw = outward(d)
    return Array.from({ length: n }, (_, i): Placement => {
      const k = (i + 0.5) / n
      return {
        x: d.ax + (d.bx - d.ax) * k + Math.sin(yaw) * 1.3, z: d.az + (d.bz - d.az) * k + Math.cos(yaw) * 1.3,
        y: d.y + PARAPET, yaw, scale: 0.72,
      }
    })
  })
}

/** Takes `count` spread through the list, so a smaller share still reaches every corner. */
function spread<T>(list: readonly T[], count: number): T[] {
  return list.length <= count ? [...list] : Array.from({ length: count }, (_, i) => list[Math.floor((i * list.length) / count)])
}

/** Chimney tops of the houses in the district's frame, and a thin wisp over each brazier. */
export function smokeVents(buildings: readonly Pick<PlacedBuilding, 'lot' | 'meta'>[], fires: readonly FirePlace[], quality: CityQuality): SmokeVent[] {
  const chimneys = buildings.flatMap(({ lot, meta }) => {
    const c = Math.cos(lot.yaw ?? 0), s = Math.sin(lot.yaw ?? 0)
    return meta.smoke.map((p) => ({ x: lot.x + p.x * c + p.z * s, y: (lot.y ?? 0) + p.y, z: lot.z - p.x * s + p.z * c, scale: 1.15 }))
  })
  const wisps = fires.filter((f) => f.kind === 'brazier').map((f) => {
    const p = firePoint(f)
    return { ...p, y: p.y + 0.55 * f.scale, scale: 0.3 * f.scale }
  })
  return [...spread(chimneys, LIFE[quality].chimneys), ...spread(wisps, LIFE[quality].braziers)]
}

/** How hard the flags are blown: the hour's wind, in slow gusts, never quite still and never a storm. */
export function gust(wind: number, time: number): number {
  const swell = 0.6 * Math.sin(time * 0.41) + 0.4 * Math.sin(time * 1.13 + 2)
  return Math.min(1.7, Math.max(0.55, 0.75 + wind * 0.45 + swell * 0.22))
}

const SPARK_VERTEX = /* glsl */ `
  attribute vec4 aFrom; // where, and when (s)
  attribute vec4 aGo;   // how fast, and for how long; below 0: an ember that rises again and again
  uniform float uTime;
  varying vec2 vP;
  varying float vHeat;
  void main() {
    vP = position.xy;
    bool ember = aGo.w < 0.0;
    float span = abs(aGo.w);
    float age = uTime - aFrom.w;
    if (ember) age = mod(age, span);
    float k = age / span;
    if (k < 0.0 || k >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vHeat = 0.0; return; }
    float fall = ember ? 0.0 : 9.8;
    vec3 p = aFrom.xyz + aGo.xyz * age - vec3(0.0, 0.5 * fall * age * age, 0.0);
    if (ember) p.xz += vec2(sin(age * 3.1 + span * 9.0), cos(age * 2.3 + span * 7.0)) * 0.14 * k;
    p.y = max(p.y, 0.02);
    vHeat = (1.0 - k) * (ember ? smoothstep(0.0, 0.12, k) * 0.8 : 1.0);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    // a streak along its flight as the eye sees it, never thinner than about a pixel
    vec3 go = (modelViewMatrix * vec4(aGo.xyz - vec3(0.0, fall * age, 0.0), 0.0)).xyz;
    vec2 way = length(go.xy) > 0.01 ? normalize(go.xy) : vec2(0.0, 1.0);
    float wide = max(0.0065, -mv.z * 0.0009);
    float tall = wide + (ember ? 0.0 : length(go.xy) * 0.024);
    mv.xy += way * position.y * tall + vec2(way.y, -way.x) * position.x * wide;
    gl_Position = projectionMatrix * mv;
  }
`
const SPARK_FRAGMENT = /* glsl */ `
  varying vec2 vP;
  varying float vHeat;
  void main() {
    float a = (1.0 - smoothstep(0.2, 1.0, length(vP))) * min(1.0, vHeat * 1.6);
    if (a < 0.01) discard;
    // kept low enough to stay orange through the tone curve
    vec3 c = mix(vec3(0.8, 0.1, 0.01), vec3(1.5, 0.62, 0.16), vHeat);
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor.rgb *= a;
  }
`

/** The forge's sparks: one pool in one draw call, moved on the graphics card. A blow writes only its own sixteen. */
export class ForgeSparks {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  /** Blows struck so far. */
  strikes = 0
  private readonly from: THREE.InstancedBufferAttribute
  private readonly go: THREE.InstancedBufferAttribute
  private readonly embers: number
  private next = 0
  private readonly rng: () => number

  constructor(size: number, coals: { x: number; y: number; z: number } | null, seed: number) {
    this.rng = makeRng(seed + 419)
    this.embers = coals ? Math.floor(size * SPARK.embers) : 0
    // unused ones ended long ago
    const from = new Float32Array(size * 4).fill(-1e4)
    const go = new Float32Array(size * 4).fill(0.1)
    for (let i = 0; i < this.embers; i++) {
      const [a, r] = [this.rng() * Math.PI * 2, this.rng() * 0.3]
      from.set([coals!.x + Math.cos(a) * r, coals!.y, coals!.z + Math.sin(a) * r, -this.rng() * 4], i * 4)
      go.set([(this.rng() - 0.5) * 0.3, 0.7 + this.rng() * 0.9, (this.rng() - 0.5) * 0.3, -(1.3 + this.rng() * 1.5)], i * 4)
    }
    const g = new THREE.InstancedBufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
    g.setIndex([0, 1, 2, 0, 2, 3])
    this.from = new THREE.InstancedBufferAttribute(from, 4).setUsage(THREE.DynamicDrawUsage)
    this.go = new THREE.InstancedBufferAttribute(go, 4).setUsage(THREE.DynamicDrawUsage)
    g.setAttribute('aFrom', this.from)
    g.setAttribute('aGo', this.go)
    g.instanceCount = size
    const m = new THREE.ShaderMaterial({
      name: 'city-forge-sparks', uniforms: { uTime: { value: 0 } }, vertexShader: SPARK_VERTEX, fragmentShader: SPARK_FRAGMENT,
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    })
    this.mesh = new THREE.Mesh(g, m)
    this.mesh.name = 'city-forge-sparks'
    // the card's corners are placed in the shader
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 7
  }

  /** A hammer landed here. */
  strike(x: number, y: number, z: number): void {
    this.strikes++
    const room = this.from.count - this.embers
    for (let i = 0; i < SPARK.burst; i++) {
      const at = this.embers + (this.next++ % room)
      const a = this.rng() * Math.PI * 2
      const out = 0.8 + this.rng() * 2.4
      this.from.setXYZW(at, x, y, z, this.mesh.material.uniforms.uTime.value as number)
      this.go.setXYZW(at, Math.cos(a) * out, 0.8 + this.rng() * 2.6, Math.sin(a) * out, 0.3 + this.rng() * 0.45)
      for (const attribute of [this.from, this.go]) attribute.addUpdateRange(at * 4, 4)
    }
    this.from.needsUpdate = this.go.needsUpdate = true
  }

  update(dt: number): void {
    (this.mesh.material.uniforms.uTime as THREE.IUniform<number>).value += dt
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}

export interface LivingCityOptions {
  faction: FactionId
  seed: number
  quality: CityQuality
  shadows: boolean
  walkways: readonly Walkway[]
  /** The yard inside the walls: whoever is past it stands on the wall walk. */
  inner: { minX: number; maxX: number; minZ: number; maxZ: number }
  /** Wall walk height (m). */
  height: number
  stalls: readonly PropPlacement[]
  /** The places the district's own citizens hold. */
  waypoints: readonly CitizenWaypoint[]
  buildings: readonly PlacedBuilding[]
  fires: readonly FirePlace[]
  /** Draws smoke over these mouths in the city's own air (`CityAtmosphere.smoke`). */
  smoke: (vents: readonly SmokeVent[], puffs: number, seed: number) => THREE.Mesh
}

export class LivingCity {
  readonly group = new THREE.Group()
  private readonly people: LivingCitizensSystem
  private readonly sparks: ForgeSparks
  private readonly smoke: THREE.Mesh
  private readonly inYard: (p: { x: number; z: number }) => boolean
  private readonly counts: { guards: number; keepers: number; vents: number }

  constructor(o: LivingCityOptions) {
    const { faction, seed, quality, inner } = o
    const budget = LIFE[quality]
    this.group.name = 'living-city'
    this.inYard = (p) => p.x > inner.minX && p.x < inner.maxX && p.z > inner.minZ && p.z < inner.maxZ
    const watch = wallWatch(o.walkways, budget.guards)
    const keepers = stallKeepers(o.stalls, o.waypoints)
    const vents = smokeVents(o.buildings, o.fires, quality)
    this.counts = { guards: watch.length / 2, keepers: keepers.length, vents: vents.length }
    this.people = createLivingCitizensSystem({
      faction, seed: seed + 57, waypoints: [...watch, ...keepers], maxCount: this.counts.guards + keepers.length,
      groundAt: (x, z) => (this.inYard({ x, z }) ? 0 : o.height),
      quality: quality === 'low' ? 'low' : 'high', castShadow: o.shadows, workProps: false, sparks: false,
    })
    const hearth = o.fires.find((f) => f.kind === 'hearth')
    this.sparks = new ForgeSparks(budget.sparks, hearth ? firePoint(hearth) : null, seed)
    this.smoke = o.smoke(vents, budget.puffs, seed + 7)
    this.group.add(this.people.group, this.sparks.mesh, this.smoke)
  }

  /** For the district's smith: `createLivingCitizensSystem({ onSpark })`. */
  readonly strike = (x: number, y: number, z: number): void => this.sparks.strike(x, y, z)

  update(dt: number, player: { x: number; z: number }): void {
    this.people.update(dt, player)
    this.sparks.update(dt)
  }

  /** The keepers a walker steps round. The watch is over their head. */
  colliders(): readonly CitizenCollider[] {
    return this.people.colliders().filter(this.inYard)
  }

  info() {
    return { ...this.counts, strikes: this.sparks.strikes }
  }

  dispose(): void {
    this.people.dispose()
    this.sparks.dispose()
    this.smoke.removeFromParent()
    this.smoke.geometry.dispose()
    ;(this.smoke.material as THREE.Material).dispose()
    this.group.removeFromParent()
  }
}

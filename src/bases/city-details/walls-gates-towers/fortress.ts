// The builders the game calls: a wall, a tower, the War Gate, and a whole city's perimeter out of the three.
import * as THREE from 'three'
import { FACTION_IDS, makeRng, type FactionId } from '../../core/index.ts'
import { LAYOUT, type BaseLayout } from '../../layout/index.ts'
import { checkGate, drawGate, gatePlan, type GateParts } from './gate.ts'
import { Kit, stepFires, type Finished, type Fires } from './kit.ts'
import { fortressMaterials, type FortressMaterials } from './materials.ts'
import { brazier, CAP, CUT, emblem, pieceBook, solidBox, STONE, type Site } from './parts.ts'
import { fortressTheme } from './themes.ts'
import { checkTower, drawTower, type TowerSpec } from './tower.ts'
import { placeCollider, placePoint, type DamageTier, type FortressCollider, type FortressModule, type ModuleOptions, type SnapPoint } from './types.ts'
import { checkWall, drawWall, stairPlan, WALL, type StairSide, type WallSpec } from './wall.ts'

export interface WallOptions extends ModuleOptions {
  wallLength: number
  /** To the wall walk (7). */
  height?: number
  thickness?: number
  stairs?: StairSide
  buttressSpacing?: number
  banners?: boolean
}

export interface TowerOptions extends ModuleOptions {
  /** To the platform (13). */
  height?: number
  radius?: number
  /** The faction's own shape if left out. */
  shape?: 'round' | 'octagonal'
  /** 'open' is the corner bastion's fighting platform with a signal fire. */
  crown?: 'lookout' | 'open'
  /** Height of the wall walks meeting it, for the doors onto them. */
  walkHeight?: number
}

export interface GateOptions extends ModuleOptions {
  /** The clear opening (10). */
  gateWidth?: number
  /** The wall walk's height beside the gate (7); the gate itself stands taller. */
  height?: number
  thickness?: number
}

export interface WarGateModule extends FortressModule {
  /** 0 shut .. 1 both leaves swung wide into the yard. */
  setOpen(share: number): void
  /** 0 raised .. 1 dropped to the sill. */
  setPortcullis(share: number): void
}

const seedOf = (opts: { faction: FactionId; seed?: number }, salt: number): number =>
  Math.imul((opts.seed ?? 1) | 0, 2654435761 | 0) ^ Math.imul(FACTION_IDS.indexOf(opts.faction) + 1, 40503) ^ salt

/** A steady number from a module's name, so one module's upgrade never reshuffles its neighbours. */
function nameSalt(name: string): number {
  let h = 2166136261
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619)
  return h
}

interface Yard {
  site: Site
  group: THREE.Group
  materials: FortressMaterials
}

function openYard(opts: ModuleOptions, name: string, salt: number): Yard {
  if (!FACTION_IDS.includes(opts.faction)) throw new RangeError(`unknown faction ${String(opts.faction)}`)
  const theme = fortressTheme(opts.faction, opts.theme)
  const group = new THREE.Group()
  group.name = `${name}-${opts.faction}`
  return {
    site: { kit: new Kit(opts.detail === 'lite'), faction: opts.faction, theme, rnd: makeRng(seedOf(opts, salt)), tier: opts.damageTier ?? 'intact', colliders: [], walkways: [] },
    group,
    materials: fortressMaterials(theme, opts.textureSize),
  }
}

/** Turns the drawn kits into meshes and hands back the module. */
function closeYard(yard: Yard, opts: ModuleOptions, snaps: SnapPoint[], moving: readonly { kit: Kit; pivot: THREE.Group }[] = []): FortressModule {
  const { site, group, materials } = yard
  const pieces = pieceBook(site.theme)
  const done: Finished[] = [site.kit.finish(group, materials, pieces)]
  for (const m of moving) {
    done.push(m.kit.finish(m.pivot, materials, pieces))
    group.add(m.pivot)
  }
  const fires: (Fires | null)[] = done.map((d) => d.fires)
  return {
    group,
    faction: opts.faction,
    seed: opts.seed ?? 1,
    damageTier: site.tier,
    colliders: site.colliders,
    walkways: site.walkways,
    snaps,
    stats: {
      triangles: done.reduce((n, d) => n + d.stats.triangles, 0),
      drawCalls: done.reduce((n, d) => n + d.stats.drawCalls, 0),
    },
    update: (time) => {
      for (const f of fires) stepFires(f, time)
    },
    dispose: () => {
      group.removeFromParent()
      for (const d of done) for (const o of d.owned.splice(0)) o.dispose()
    },
  }
}

const endsOf = (half: number): SnapPoint[] => [
  { id: 'start', x: -half, z: 0, yaw: 0 },
  { id: 'end', x: half, z: 0, yaw: 0 },
]

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v))

// ---------- single modules ----------

export function createFortressWallSegment(opts: WallOptions): FortressModule {
  const spec: WallSpec = {
    length: opts.wallLength,
    height: opts.height ?? WALL.height,
    thickness: opts.thickness ?? WALL.thickness,
    stairs: opts.stairs ?? 'none',
    buttressSpacing: opts.buttressSpacing ?? 6.5,
    banners: opts.banners ?? true,
  }
  checkWall(spec, opts.faction)
  const yard = openYard(opts, 'fort-wall', 101)
  drawWall(yard.site, spec)
  return closeYard(yard, opts, endsOf(spec.length / 2))
}

export function createWatchtower(opts: TowerOptions): FortressModule {
  const open = opts.crown === 'open'
  const spec: TowerSpec = {
    id: 'tower',
    kind: open ? 'bastion' : 'tower',
    radius: opts.radius ?? (open ? 3.1 : 2.5),
    height: opts.height ?? (open ? 9 : 13),
    shape: opts.shape ?? fortressTheme(opts.faction, opts.theme).towerShape,
    crown: opts.crown ?? 'lookout',
    fire: open,
    walkDoors: opts.walkHeight ?? 0,
    groundDoor: true,
    banner: true,
  }
  checkTower(spec, opts.faction)
  const yard = openYard(opts, open ? 'fort-bastion' : 'fort-tower', 211)
  drawTower(yard.site, spec)
  return closeYard(yard, opts, endsOf(spec.radius))
}

function gateControls(parts: GateParts): Pick<WarGateModule, 'setOpen' | 'setPortcullis'> {
  const [left, right] = parts.leaves
  const { raised } = parts.plan
  const tall = parts.dropped.max.y - parts.dropped.min.y
  const base = parts.shut.min.y
  return {
    setOpen(share) {
      const k = clamp01(share)
      const e = k * k * (3 - 2 * k)
      left.pivot.rotation.y = (e * Math.PI) / 2
      right.pivot.rotation.y = (-e * Math.PI) / 2
      // in the way until nearly wide open, then only the leaves themselves are
      parts.shut.solid = k < 0.85
      for (const c of parts.open) c.solid = k >= 0.85
    },
    setPortcullis(share) {
      const y = raised * (1 - clamp01(share))
      parts.portcullis.pivot.position.y = y
      parts.dropped.min.y = base + y
      parts.dropped.max.y = base + y + tall
      parts.dropped.solid = y < 2.2
    },
  }
}

export function createFrontWarGate(opts: GateOptions): WarGateModule {
  const spec = { opening: opts.gateWidth ?? LAYOUT.gateHalf * 2, height: opts.height ?? WALL.height, thickness: opts.thickness ?? WALL.thickness }
  checkGate(spec, opts.faction)
  const yard = openYard(opts, 'fort-war-gate', 307)
  const parts = drawGate(yard.site, spec)
  const module = closeYard(yard, opts, endsOf(parts.plan.half), [...parts.leaves, parts.portcullis])
  return { ...module, ...gateControls(parts) }
}

// ---------- the whole perimeter ----------

export type SideId = 'front' | 'back' | 'left' | 'right'

/** A pier in the yard carrying a signal fire. World x and z of its middle. */
export interface PylonOptions {
  x: number
  z: number
  width: number
  depth: number
  height: number
}

export interface PerimeterOptions extends ModuleOptions {
  /** Clear ground inside the walls, along x and z. The gate is in the middle of the +z side. */
  width?: number
  depth?: number
  height?: number
  thickness?: number
  gateWidth?: number
  /** Watchtowers along the left, right and back walls each (1). */
  watchtowers?: number
  stairs?: boolean
  pylons?: readonly PylonOptions[]
  /** A tier of its own for any module, by id ('front-1', 'tower-left-1', 'bastion-back-left', 'gate'). */
  tiers?: Readonly<Record<string, DamageTier>>
}

export interface PlacedModule {
  id: string
  kind: 'wall' | 'watchtower' | 'bastion' | 'gate' | 'pylon'
  side: SideId
  x: number
  z: number
  /** The way its outer face looks, as in the game: 0 is +z. */
  yaw: number
  length: number
  tier: DamageTier
}

export interface CityPerimeter extends WarGateModule {
  modules: readonly PlacedModule[]
}

const LONGEST = 17

/** What stands where round a city: pure numbers, no meshes. `buildCityPerimeter` draws exactly this. */
export function planPerimeter(opts: PerimeterOptions): PlacedModule[] {
  const w = opts.width ?? LAYOUT.halfWidth * 2
  const d = opts.depth ?? LAYOUT.halfDepth * 2
  const T = opts.thickness ?? WALL.thickness
  const H = opts.height ?? WALL.height
  const towers = opts.watchtowers ?? 1
  if (!Number.isInteger(towers) || towers < 0) throw new RangeError(`watchtowers must be a whole number from 0, not ${towers}`)
  const tier = (id: string): DamageTier => opts.tiers?.[id] ?? opts.damageTier ?? 'intact'
  const gate = gatePlan({ opening: opts.gateWidth ?? LAYOUT.gateHalf * 2, height: H, thickness: T })
  const hx = w / 2 + T / 2
  const hz = d / 2 + T / 2
  const bastion = bastionRadius(T)
  const tower = towerRadius(T)
  const list: PlacedModule[] = []
  const sides: readonly [SideId, number, number, number, number][] = [
    ['front', 0, hz, 0, hx],
    ['right', hx, 0, Math.PI / 2, hz],
    ['back', 0, -hz, Math.PI, hx],
    ['left', -hx, 0, -Math.PI / 2, hz],
  ]
  for (const [side, cx, cz, yaw, half] of sides) {
    const put = (id: string, kind: PlacedModule['kind'], along: number, out: number, length: number): void => {
      const p = placePoint({ x: along, y: 0, z: out }, cx, cz, yaw)
      list.push({ id, kind, side, x: tidy(p.x), z: tidy(p.z), yaw, length, tier: tier(id) })
    }
    // what breaks the side up, by where it begins and ends along it
    const breaks: [number, number][] = [[-half - bastion, -half + bastion]]
    if (side === 'front') {
      breaks.push([-gate.half, gate.half])
      put('gate', 'gate', 0, 0, gate.half * 2)
    } else {
      for (let i = 0; i < towers; i++) {
        const at = -half + (2 * half * (i + 1)) / (towers + 1)
        breaks.push([at - tower, at + tower])
        // set forward, so the yard side stays flush with the wall
        put(`tower-${side}-${i + 1}`, 'watchtower', at, tower - T / 2, tower * 2)
      }
    }
    breaks.push([half - bastion, half + bastion])
    let n = 0
    for (let i = 0; i + 1 < breaks.length; i++) {
      // walls run a little way into round towers, or a gap would show beside the curve
      const from = breaks[i][1] - TUCK
      const to = breaks[i + 1][0] + TUCK
      const room = to - from
      if (room < WALL.minLength + 2 * TUCK) throw new RangeError(`the ${side} wall has no room between its towers (${room.toFixed(1)} m)`)
      const parts = Math.ceil(room / LONGEST)
      for (let k = 0; k < parts; k++) put(`${side}-${++n}`, 'wall', from + ((k + 0.5) * room) / parts, 0, room / parts)
    }
  }
  for (const [fx, sx] of [['left', -1], ['right', 1]] as const) {
    for (const [fz, sz] of [['front', 1], ['back', -1]] as const) {
      const id = `bastion-${fz}-${fx}`
      list.push({ id, kind: 'bastion', side: fz, x: sx * hx, z: sz * hz, yaw: Math.atan2(sx, sz), length: bastion * 2, tier: tier(id) })
    }
  }
  opts.pylons?.forEach((p, i) => list.push({ id: `pylon-${i + 1}`, kind: 'pylon', side: 'front', x: p.x, z: p.z, yaw: 0, length: p.width, tier: tier(`pylon-${i + 1}`) }))
  return list
}

const TUCK = 0.4
const bastionRadius = (T: number): number => Math.max(2.4, T * 1.04)
const towerRadius = (T: number): number => Math.max(2.2, T * 0.84)
const tidy = (v: number): number => Math.round(v * 1e6) / 1e6 + 0

/**
 * A whole wall round a city: gate in front, bastions on the corners, watchtowers between, stairs up to the walk.
 * Everything is merged into one set of meshes, so it costs about as many draw calls as one module.
 */
export function buildCityPerimeter(opts: PerimeterOptions): CityPerimeter {
  const modules = planPerimeter(opts)
  const H = opts.height ?? WALL.height
  const T = opts.thickness ?? WALL.thickness
  const gateSpec = { opening: opts.gateWidth ?? LAYOUT.gateHalf * 2, height: H, thickness: T }
  checkGate(gateSpec, opts.faction)
  const yard = openYard(opts, 'fort-perimeter', 0)
  const { kit, theme } = yard.site
  const colliders: FortressCollider[] = []
  const lastOf = new Map<SideId, string>()
  for (const m of modules) if (m.kind === 'wall') lastOf.set(m.side, m.id)
  let gate: GateParts | null = null
  for (const m of modules) {
    const site: Site = { ...yard.site, tier: m.tier, rnd: makeRng(seedOf(opts, nameSalt(m.id))), colliders: [], walkways: [] }
    kit.chunk = m.side
    kit.at(m.x, 0, m.z, m.yaw, () => {
      if (m.kind === 'wall') {
        // a stair at both far ends of the front and back walls, out of the way of the yard's own buildings
        const end = m.id === `${m.side}-1` ? 'start' : m.id === lastOf.get(m.side) ? 'end' : null
        const stairs = opts.stairs !== false && end !== null && (m.side === 'front' || m.side === 'back') && stairPlan(H, m.length)
        // the foot is towards the middle of the side, the head by the corner bastion
        const spec: WallSpec = { length: m.length, height: H, thickness: T, stairs: stairs ? (end === 'start' ? 'end' : 'start') : 'none', buttressSpacing: 6.5, banners: true }
        checkWall(spec, opts.faction)
        const along = placePoint({ x: m.x, y: 0, z: m.z }, 0, 0, -m.yaw).x
        kit.phase = along
        drawWall(site, spec)
        kit.phase = 0
      } else if (m.kind === 'gate') {
        gate = drawGate(site, gateSpec)
        for (const p of [...gate.leaves, gate.portcullis]) p.pivot.position.add(new THREE.Vector3(m.x, 0, m.z))
      } else if (m.kind === 'pylon') {
        const p = opts.pylons![Number(m.id.slice(6)) - 1]
        drawPylon(site, p)
      } else {
        const open = m.kind === 'bastion'
        const spec: TowerSpec = {
          id: 'body',
          kind: open ? 'bastion' : 'tower',
          radius: m.length / 2,
          height: open ? H + 2.2 : H + 6,
          shape: theme.towerShape,
          crown: open ? 'open' : 'lookout',
          fire: open,
          walkDoors: open ? 0 : H,
          groundDoor: !open,
          banner: true,
        }
        checkTower(spec, opts.faction)
        drawTower(site, spec)
      }
    })
    // a bastion is turned an eighth, and the same all round: its box needs no turning
    const yaw = m.kind === 'bastion' ? 0 : m.yaw
    const placed = site.colliders.map((c) => placeCollider(c, m.x, m.z, yaw, `${m.id}/`))
    if (m.kind === 'gate' && gate) gate = followGate(gate, site.colliders, placed)
    colliders.push(...placed)
    for (const walk of site.walkways) yard.site.walkways.push({ ...walk, id: `${m.id}/${walk.id}`, from: placePoint(walk.from, m.x, m.z, m.yaw), to: placePoint(walk.to, m.x, m.z, m.yaw) })
  }
  yard.site.colliders = colliders
  const parts = gate as GateParts | null
  if (!parts) throw new Error('a perimeter always has a gate')
  const module = closeYard(yard, opts, [], [...parts.leaves, parts.portcullis])
  return { ...module, ...gateControls(parts), modules }
}

/** The gate's moving colliders, swapped for their placed copies so opening it moves the ones handed out. */
function followGate(gate: GateParts, own: readonly FortressCollider[], placed: readonly FortressCollider[]): GateParts {
  const of = (c: FortressCollider): FortressCollider => placed[own.indexOf(c)]
  return { ...gate, shut: of(gate.shut), open: [of(gate.open[0]), of(gate.open[1])], dropped: of(gate.dropped) }
}

/** A stout battered pier with the faction's sign on its faces and a signal fire on top. */
function drawPylon(site: Site, p: PylonOptions): void {
  const { kit, faction } = site
  const { width: w, depth: d } = p
  const top = Math.max(2, p.height - 3)
  // four-sided: drawn as a sweep that leans in all round
  const tier = (y0: number, y1: number, in0: number, in1: number, brush = STONE): void => {
    const at = (y: number, i: number): [number, number, number][] => [[-w / 2 + i, y, d / 2 - i], [w / 2 - i, y, d / 2 - i], [w / 2 - i, y, -d / 2 + i], [-w / 2 + i, y, -d / 2 + i]]
    const lo = at(y0, in0)
    const hi = at(y1, in1)
    const outs = [[0, 0, 1], [1, 0, 0], [0, 0, -1], [-1, 0, 0]] as const
    for (let i = 0; i < 4; i++) kit.face(brush, [lo[i], lo[(i + 1) % 4], hi[(i + 1) % 4], hi[i]], outs[i])
  }
  kit.block(CUT, 0, -0.05, 0, w, 0.8, d, 0.08)
  tier(0.7, 1.9, 0.12, 0.2)
  tier(1.9, top - 0.6, 0.2, 0.42)
  for (const [sx, sz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
    for (let y = 1.05, i = 0; y < top - 0.7; y += 0.62, i++) {
      const lean = 0.12 + (y / top) * 0.3
      kit.piece('block', sx * (w / 2 - lean - 0.16), y, sz * (d / 2 - lean - 0.16), 0, i % 2 ? [0.62, 0.5, 0.42] : [0.42, 0.5, 0.62], 0xf0f0f0)
    }
  }
  kit.block(CUT, 0, top - 0.68, 0, w - 0.62, 0.28, d - 0.62, 0.06)
  kit.block(CUT, 0, top - 0.42, 0, w - 0.34, 0.24, d - 0.34, 0.06)
  kit.block(CAP, 0, top - 0.2, 0, w - 0.1, 0.2, d - 0.1, 0.06)
  for (const [yaw, reach] of [[0, d], [Math.PI, d], [Math.PI / 2, w], [-Math.PI / 2, w]]) {
    const out = reach / 2 - 0.34
    kit.at(Math.sin(yaw) * out, top * 0.56, Math.cos(yaw) * out, yaw, () => {
      kit.slab(CUT, [[-0.8, -1], [0.8, -1], [0.8, 1], [-0.8, 1]], -0.1, 0.12, 0.05, [], false)
      kit.at(0, 0, 0.12, 0, () => emblem(kit, faction, CAP, 0.62, 0.06))
    })
  }
  kit.at(0, top, 0, 0, () => brazier(kit, Math.min(1.35, w * 0.42)))
  solidBox(site, 'body', 'pylon', [-w / 2, w / 2], [0, top], [-d / 2, d / 2])
}

/** The options that wall in a starter base: its size, its gate, and its two gate towers as signal pylons. */
export function perimeterFromLayout(layout: BaseLayout, more: Partial<PerimeterOptions> = {}): PerimeterOptions {
  const { inner, thickness, height, gateOpening } = layout.walls
  const pylons = layout.solids
    .filter((s) => s.id.startsWith('gate-tower'))
    .map((s) => {
      const xs = s.area.map((p) => p.x)
      const zs = s.area.map((p) => p.z)
      const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]
      return { x: (x0 + x1) / 2, z: (z0 + z1) / 2, width: x1 - x0, depth: z1 - z0, height: s.height }
    })
  return {
    faction: layout.faction,
    seed: layout.seed,
    width: inner.maxX - inner.minX,
    depth: inner.maxZ - inner.minZ,
    thickness,
    height,
    gateWidth: gateOpening.maxX - gateOpening.minX,
    pylons,
    ...more,
  }
}


// The Blacksmith Forge as one thing to put into a base: the smithy, the smith at work, fire and steam, the racks with the
// player's own gear, the plinth, the walk-up prompt and the Forge panel, all kept in step with one bench (bench.ts) that
// belongs to whoever owns the save.
import * as THREE from 'three'
import type { FactionId, Resources } from '../../core/index.ts'
import { WalkerPrompt, nearestInteraction, zonePoint, type InteractionPoint, type PolyCollider } from '../../walker/index.ts'
import { bestSlot, changedSlots, displayTiers, newBench, placeOrder, type Bench, type ForgeHost, type ForgeOrder, type OrderResult, type SlotId, type SlotTiers } from './bench.ts'
import { ForgeFx, type FxQuality } from './fx.ts'
import { ForgePanel } from './panel.ts'
import { SPOTS, USE_RANGE, blowsUpTo, collidersOf, dipsUpTo, newWorkPose, planForge, toLocal, toWorld, workAt, type Placement } from './plan.ts'
import { Kit, block, placed, triangles } from './shapes.ts'
import { HAFT, TONGS, hireSmith, type SmithFigure } from './smith.ts'
import { buildBellows, buildPlate, buildRacks, buildShown, buildSmithy, coalShape, hammer as addHammer, layCoals, tongs, type RackStock, type Shapes } from './smithy.ts'
import { heatColor, takeSurfaces } from './surfaces.ts'

export type ForgeQuality = FxQuality

/** An order that was paid and made. */
export interface ForgedPiece { order: ForgeOrder; slot: SlotId; tier: number; spent: Resources; bench: Bench }

export interface BlacksmithForgeOptions {
  faction: FactionId
  /** The same seed builds the same forge; another one shifts clutter, roof and shades. */
  seed: number
  /** Where the middle of the forge stands, and which way its street side looks (0: along +z). `forgePlacement` finds both in a layout. */
  position?: Placement['position']
  yaw?: number
  /** Phones: 'low'. Left out: by the device's pointer. */
  quality?: ForgeQuality
  /** The save: what is owned, and the Gold and Essence it is paid with. Left out: the forge keeps a bench of its own. */
  host?: ForgeHost
  resources?: Readonly<Resources>
  /** An element for the forge's own prompt and its E / Enter keys. Left out: the base's walker prompts (`interactionPoint`). */
  prompt?: HTMLElement
  /** Where the panel goes; the page's body by default. */
  panelParent?: HTMLElement
  /** false: nobody at the anvil (saves a skinned body), and no blows either. */
  smith?: boolean
  onForged?: (piece: ForgedPiece) => void
  onOpen?: () => void
  onClose?: () => void
  /** The moments that have a sound, with how strong they are and where in the world. */
  onStrike?: (strength: number, at: THREE.Vector3) => void
  onQuench?: (at: THREE.Vector3) => void
}

export interface ForgeInfo {
  smith: boolean
  prompt: boolean
  tiers: SlotTiers
  shown: { slot: SlotId | null; tier: number; heat: number }
  cards: number
  draws: number
  triangles: number
  /** How far the smith's elbows are bent just now, in degrees. */
  elbows: readonly [number, number] | null
}

export interface BlacksmithForgeModule {
  readonly faction: FactionId
  /** Add this to the scene. */
  readonly group: THREE.Group
  /** True once the smith stands at the anvil; false when there is none (the rest works without). */
  readonly ready: Promise<boolean>
  readonly isOpen: boolean
  /** Once a frame, open or not. `player`: where the player stands, in the world. */
  update(dt: number, player?: { x: number; z: number }): void
  /** Sparks off the anvil now: 1 is a good blow, 4 the most. Gives how many flew. */
  sparkBurst(strength?: number): number
  /** Pays for and makes a piece, as the panel's button does. */
  order(order: ForgeOrder): OrderResult
  /** Puts a piece on the turning plinth; null: the best one the player has. */
  show(slot: SlotId | null, tier?: number): void
  /** The host's save has changed by itself: look now (it is looked at four times a second anyway). */
  refresh(): void
  /** The walk-up point for the base's own walker, in the world. */
  interactionPoint(): InteractionPoint
  /** What the player cannot walk through, in the world. */
  colliders(): PolyCollider[]
  /** A camera for the open panel: the plinth clear of the sheet, the fire behind it. `aspect`: the picture's width / height. */
  showcaseView(aspect: number): { position: THREE.Vector3; target: THREE.Vector3; fov: number }
  open(slot?: SlotId): void
  close(): void
  info(): ForgeInfo
  dispose(): void
}

const COALS: Readonly<Record<ForgeQuality, number>> = { low: 90, high: 150 }
const PICTURE: Readonly<Record<ForgeQuality, number>> = { low: 256, high: 512 }
/** Metres: beyond the first the smith and the fire rest, beyond the second nobody sees the smith at all. */
const FAR = { rest: 48, gone: 75 } as const
/** Seconds a new piece takes to cool on the plinth. */
const COOLS = 7
/** What lies flat, glows or is too thin for its shadow to be missed. */
const NO_SHADOW: ReadonlySet<string> = new Set(['glow', 'flags', 'water'])

export function createBlacksmithForge(options: BlacksmithForgeOptions): BlacksmithForgeModule {
  const { faction, seed } = options
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
  const quality: ForgeQuality = options.quality ?? (coarse ? 'low' : 'high')
  let own = newBench(faction, options.resources)
  const host: ForgeHost = options.host ?? { read: () => own, write: (b) => void (own = b) }
  if (host.read().faction !== faction) throw new Error('the forge and its bench are of two factions')

  const at: Placement = { position: options.position ?? { x: 0, z: 0 }, yaw: options.yaw ?? 0 }
  const plan = planForge(faction, seed)
  const group = new THREE.Group()
  group.name = `forge-${faction}`
  group.position.set(at.position.x, at.position.y ?? 0, at.position.z)
  group.rotation.y = at.yaw
  const world = (x: number, y: number, z: number): THREE.Vector3 => {
    const [wx, wz] = toWorld(at, x, z)
    return new THREE.Vector3(wx, group.position.y + y, wz)
  }

  // ---- what stands there ----
  const surfaces = takeSurfaces(faction, PICTURE[quality])
  const materials = { ...surfaces.materials, glow: surfaces.glow }
  const meshes = (shapes: Shapes, into: THREE.Object3D, name: string, steel: THREE.Material = materials.steel): void => {
    for (const [surface, geometry] of shapes) {
      const m = new THREE.Mesh(geometry, surface === 'steel' ? steel : materials[surface])
      m.name = `${name}-${surface}`
      m.castShadow = !NO_SHADOW.has(surface)
      m.receiveShadow = surface !== 'glow'
      into.add(m)
    }
  }
  const empty = (o: THREE.Object3D): void => {
    for (const c of [...o.children]) {
      if ((c as THREE.Mesh).isMesh) (c as THREE.Mesh).geometry.dispose()
      o.remove(c)
    }
  }
  const still = new THREE.Group()
  meshes(buildSmithy(plan), still, 'smithy')
  const bellows = new THREE.Group()
  bellows.position.set(3.35, 0, -5.0)
  const bag = new THREE.Group()
  bag.position.y = 0.52
  const parts = buildBellows()
  meshes(parts.still, bellows, 'bellows')
  meshes(parts.moving, bag, 'bag')
  bellows.add(bag)
  group.add(still, bellows)

  const bed = layCoals(seed, COALS[quality])
  const coals = new THREE.InstancedMesh(coalShape(), surfaces.coal, bed.length)
  coals.name = 'coals'
  const m4 = new THREE.Matrix4()
  bed.forEach((c, i) => coals.setMatrixAt(i, m4.copy(placed(c.x, c.y, c.z, c.turn, c.turn * 2.3, 0, c.size))))
  coals.geometry.setAttribute('aHeat', new THREE.InstancedBufferAttribute(new Float32Array(bed.map((c) => c.heat)), 1))
  coals.computeBoundingSphere()
  group.add(coals)

  const fx = new ForgeFx(seed, quality)
  group.add(fx.mesh)

  // the smith's tools: placed by the hands each frame
  const tools = new THREE.Group()
  const hammerKit = new Kit()
  hammerKit.at(placed(0, HAFT - 0.165 * 1.1, 0), () => addHammer(hammerKit, 1.1))
  const hammerAt = new THREE.Group()
  meshes(hammerKit.build(), hammerAt, 'hammer')
  const tongsKit = new Kit()
  tongsKit.add('iron', tongs().rotateX(-Math.PI / 2).translate(0, TONGS - 0.22, 0))
  const tongsAt = new THREE.Group()
  meshes(tongsKit.build(), tongsAt, 'tongs')
  const workKit = new Kit()
  // a blade on its way: the bar in the jaws, drawn out flat to its end
  workKit.add('iron', block(0.036, 0.17, 0.02, 0.006), [0, TONGS - 0.05, 0])
  workKit.add('iron', block(0.046, 0.13, 0.014, 0.005), [0, TONGS + 0.06, 0])
  const work = new THREE.Mesh(workKit.build().get('iron')!, surfaces.work)
  work.name = 'work'
  work.castShadow = true
  tongsAt.add(work)
  for (const g of [hammerAt, tongsAt]) g.matrixAutoUpdate = false
  tools.add(hammerAt, tongsAt)
  group.add(tools)
  /** Nobody there: hammer and tongs lie on the anvil. */
  const layDown = (): void => {
    const { x, y, z } = SPOTS.anvil
    hammerAt.matrix.copy(placed(x - 0.2, y + 0.045, z + 0.02, Math.PI / 2, 1.1, 0))
    tongsAt.matrix.copy(placed(x + 0.52, y + 0.035, z + 0.04, 0, 0, Math.PI / 2 + 0.05))
  }
  layDown()

  // ---- the player's gear ----
  const racks = new THREE.Group()
  group.add(racks)
  let tiers = displayTiers(host.read())
  const stock: RackStock = new Map()
  meshes(buildRacks(faction, tiers, stock), racks, 'racks')

  const plinth = new THREE.Group()
  plinth.position.set(SPOTS.plinth.x, SPOTS.plinth.y, SPOTS.plinth.z)
  const plate = new THREE.Mesh(buildPlate(), materials.steel)
  plate.name = 'plate'
  plate.castShadow = plate.receiveShadow = true
  const piece = new THREE.Group()
  piece.position.y = 0.02
  plinth.add(plate, piece)
  group.add(plinth)
  let shown: { slot: SlotId | null; tier: number } = { slot: null, tier: -1 }
  let heat = 0
  const show = (slot: SlotId | null, tier?: number): void => {
    const s = slot ?? bestSlot(tiers)
    const t = s ? Math.max(1, tier ?? tiers[s]) : 0
    if (s === shown.slot && t === shown.tier) return
    shown = { slot: s, tier: t }
    heat = 0
    empty(piece)
    meshes(buildShown(faction, s, t), piece, 'shown', surfaces.shown)
  }
  show(null)

  const refresh = (): void => {
    const now = displayTiers(host.read())
    const changed = changedSlots(tiers, now)
    if (changed.length) {
      tiers = now
      empty(racks)
      meshes(buildRacks(faction, tiers, stock), racks, 'racks')
      if (!panel?.isOpen) show(null)
    }
    panel?.refresh()
  }

  // ---- orders and the panel ----
  const order = (o: ForgeOrder): OrderResult => {
    const before = host.read().resources
    const r = placeOrder(host, o)
    if (!r.ok) return r
    const slot = o.blueprint.slice(faction.length + 1) as SlotId
    refresh()
    show(slot, r.tier)
    // out of the fire: it stands there hot and cools while it turns
    heat = 1
    fx.sparks(3.2)
    fx.quench(1.6)
    options.onStrike?.(1, world(SPOTS.anvil.x, SPOTS.anvil.y, SPOTS.anvil.z))
    options.onForged?.({ order: o, slot, tier: r.tier, spent: { gold: before.gold - r.bench.resources.gold, essence: before.essence - r.bench.resources.essence }, bench: r.bench })
    return r
  }
  let panel: ForgePanel | null = null
  const open = (slot?: SlotId): void => {
    if (gone) return
    const first = !panel?.isOpen
    panel ??= new ForgePanel({
      read: () => host.read(), onOrder: order, onShow: show, parent: options.panelParent ?? document.body,
      onClose: () => {
        if (!gone) show(null)
        options.onClose?.()
      },
    })
    prompt?.show(null)
    panel.open(slot)
    if (first) options.onOpen?.()
  }

  const [useX, useZ] = toWorld(at, SPOTS.use.x, SPOTS.use.z)
  const point = zonePoint('blacksmith', useX, useZ, USE_RANGE)
  let near = false
  const prompt = options.prompt ? new WalkerPrompt(options.prompt, () => open()) : null
  const onKey = (e: KeyboardEvent): void => {
    if (!near || panel?.isOpen || e.repeat || (e.code !== 'KeyE' && e.code !== 'Enter')) return
    if (e.target instanceof HTMLElement && e.target.closest('input,textarea,select,button,[aria-modal]')) return
    e.preventDefault()
    open()
  }
  if (prompt) addEventListener('keydown', onKey)

  // ---- the smith ----
  let gone = false
  let smith: SmithFigure | null = null
  const ready = (options.smith === false || typeof document === 'undefined' ? Promise.resolve(null) : hireSmith(faction, seed)).then((s) => {
    if (gone || !s) {
      s?.dispose()
      return false
    }
    smith = s
    const place = plan.blocks.find((b) => b.id === 'smith')!
    s.root.position.set(place.x, 0.02, place.z)
    s.root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true
    })
    group.add(s.root)
    return true
  }).catch(() => false)

  const pose = workAt(0, newWorkPose())
  const hot = new THREE.Color()
  let clock = (seed % 7) * 1.3
  let blows = blowsUpTo(clock)
  let dips = dipsUpTo(clock)
  let looked = 0

  const update = (dt: number, player?: { x: number; z: number }): void => {
    if (gone || !(dt >= 0)) return
    const step = Math.min(dt, 0.1)
    clock += step
    let away = 0
    if (player) {
      const [x, z] = toLocal(at, player.x, player.z)
      away = Math.hypot(x, z)
      const here = nearestInteraction([point], player.x, player.z, near ? point.zoneId : null) !== null
      if (here !== near) {
        near = here
        if (!panel?.isOpen) prompt?.show(near ? point : null)
      }
    }
    if ((looked += step) > 0.25) {
      looked = 0
      refresh()
    }
    if (prompt && near && !panel?.isOpen && !promptShown) prompt.show(point)
    promptShown = near && !panel?.isOpen

    const awake = away < FAR.rest
    fx.mesh.visible = awake
    if (smith) smith.root.visible = away < FAR.gone
    workAt(clock, pose)
    const struck = blowsUpTo(clock)
    const dipped = dipsUpTo(clock)
    if (awake) {
      if (smith) {
        smith.update(step, pose, Math.max(quality === 'low' ? 1 : 0, away < 9 ? 0 : away < 20 ? 1 : 2), hammerAt.matrix, tongsAt.matrix)
        if (struck > blows) {
          // (the last of a heat is struck cooler and throws less)
          const strength = 0.55 + 0.75 * pose.heat
          fx.sparks(strength)
          options.onStrike?.(Math.min(1, strength), world(SPOTS.anvil.x, SPOTS.anvil.y, SPOTS.anvil.z))
        }
        if (dipped > dips) {
          fx.quench(1)
          options.onQuench?.(world(SPOTS.trough.x, SPOTS.trough.y, SPOTS.trough.z))
        }
      }
      fx.update(step, pose.blow)
    }
    blows = struck
    dips = dipped
    for (const t of [hammerAt, tongsAt]) t.matrixWorldNeedsUpdate = true

    heatColor(smith ? pose.heat : 0.12, surfaces.work.emissive)
    heat = Math.max(0, heat - step / COOLS)
    surfaces.shown.emissive.copy(heatColor(heat * 0.68, hot))
    bag.scale.y = 0.42 + 0.34 * pose.blow
    piece.rotation.y += step * 0.55
    plate.rotation.y = piece.rotation.y
    surfaces.clock.value = clock
    surfaces.materials.water.normalMap!.offset.set(clock * 0.021, Math.sin(clock * 0.4) * 0.03)
    const flicker = 0.86 + 0.08 * Math.sin(clock * 9.1) + 0.06 * Math.sin(clock * 15.7 + 1.3) + 0.3 * pose.blow
    const p = group.localToWorld(spot.set(SPOTS.coals.x, SPOTS.coals.y + 0.3, SPOTS.coals.z))
    surfaces.fire.value.set(p.x, p.y, p.z, 13 * flicker)
  }
  let promptShown = false
  const spot = new THREE.Vector3()

  return {
    faction, group, ready,
    get isOpen() {
      return panel?.isOpen ?? false
    },
    update,
    sparkBurst: (strength = 1) => (gone ? 0 : fx.sparks(strength)),
    order,
    show,
    refresh,
    interactionPoint: () => ({ ...point }),
    colliders: () => collidersOf(plan, at),
    showcaseView(aspect) {
      const { x, y, z } = SPOTS.plinth
      const tall = aspect < 1
      // the sheet covers the right side of a wide picture and the lower half of a tall one
      const position = tall ? world(x + 0.9, y + 1.15, z + 4.6) : world(x + 1.35, y + 0.95, z + 3.3)
      const target = tall ? world(x, y - 0.35, z) : world(x + 0.92, y + 0.5, z - 0.35)
      return { position, target, fov: 45 }
    },
    open,
    close: () => panel?.close(),
    info() {
      let draws = 0
      let sum = 0
      group.traverseVisible((o) => {
        const m = o as THREE.Mesh
        if (!m.isMesh) return
        draws++
        const g = m.geometry
        const many = (m as unknown as THREE.InstancedMesh).isInstancedMesh ? (m as unknown as THREE.InstancedMesh).count : m === (fx.mesh as THREE.Mesh) ? fx.drawn : 1
        sum += triangles(g) * many
      })
      return { smith: smith !== null, prompt: promptShown, tiers, shown: { ...shown, heat }, cards: fx.drawn, draws, triangles: Math.round(sum), elbows: smith?.elbows() ?? null }
    },
    dispose() {
      if (gone) return
      gone = true
      if (prompt) removeEventListener('keydown', onKey)
      panel?.dispose()
      prompt?.dispose()
      smith?.dispose()
      smith = null
      fx.dispose()
      coals.dispose()
      const own = new Set<THREE.BufferGeometry>()
      group.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) own.add((o as THREE.Mesh).geometry)
      })
      for (const g of own) g.dispose()
      surfaces.release()
      group.removeFromParent()
      group.clear()
    },
  }
}

/** Sparks off the anvil of a forge, now: for a craft that was made elsewhere, a greeting, a cutscene. Gives how many flew. */
export const triggerForgeSparkBurst = (forge: BlacksmithForgeModule, strength = 2): number => forge.sparkBurst(strength)

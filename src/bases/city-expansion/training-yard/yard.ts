// The Training Yard as one thing to put into a base: scenery, live soldiers, the walk-up prompt and the panel, all kept
// in step with one book (rules.ts) that belongs to whoever owns the save.
import * as THREE from 'three'
import type { FactionId, Resources } from '../../core/index.ts'
import { zoneOf, type BaseLayout } from '../../layout/index.ts'
import type { SoldierId } from '../../training/index.ts'
import { WalkerPrompt, nearestInteraction, zonePoint, type InteractionPoint, type PolyCollider } from '../../walker/index.ts'
import { YARD_SIZE, evenTravel, makePlan, newPose, type Program, type SoldierPose, type Travel } from './choreography.ts'
import { CLIPS } from './clips.ts'
import { YardFx } from './fx.ts'
import { Muster } from './muster.ts'
import { YardPanel, type YardTab } from './panel.ts'
import {
  YARD, newYardBook, recruitSquad, startDrill, stopDrill, tickCamp, tickDrill, troopsReady,
  type DrillId, type DrillReport, type DrillStart, type RecruitResult, type YardBook,
} from './rules.ts'
import type { Quality, Squad } from './soldiers.ts'
import { takeSurfaces } from './surfaces.ts'
import { buildYardSet } from './yard-set.ts'

/** Who keeps the save. */
export interface YardHost {
  read: () => YardBook
  write: (book: YardBook) => void
}

export interface TrainingYardOptions {
  faction: FactionId
  /** The same seed builds the same yard and the same drills. */
  seed: number
  /** Where the yard's middle stands, and which way its entrance looks (0: along +z). `yardPlacement` finds both in a layout. */
  position?: { x: number; z: number; y?: number }
  yaw?: number
  /** Phones: 'low'. Left out: by the device's pointer. */
  quality?: Quality
  /** The save. Left out: the yard keeps a book of its own, starting with `resources`. */
  host?: YardHost
  resources?: Readonly<Resources>
  /** Let the camp's queue train here. False when the base already lets its camps train (left out: only without a host). */
  tickCamp?: boolean
  /** An element for the yard's own prompt and its E / Enter keys. Left out: the base's walker prompts (`interactionPoint`). */
  prompt?: HTMLElement
  /** Where the panel goes; the page's body by default. */
  panelParent?: HTMLElement
  /** A drill has ended and been paid. */
  onReport?: (report: DrillReport) => void
  onOpen?: () => void
  onClose?: () => void
}

export interface TrainingYardModule {
  readonly faction: FactionId
  /** Add this to the scene. */
  readonly group: THREE.Group
  /** True once the soldiers stand in the yard; false when their files could not be had (the rest works without them). */
  readonly ready: Promise<boolean>
  readonly isOpen: boolean
  /** Hold a drill: pays, musters the squad and starts the clock. */
  startDrill(id: DrillId): DrillStart
  /** Call the drill off. */
  stopDrill(): void
  /** Order soldiers, a squad of four unless told otherwise. */
  recruitSquad(id: SoldierId, size?: number): RecruitResult
  /** Once a frame, open or not. `player` is where the player stands, in the world. */
  update(dt: number, player?: { x: number; z: number }): void
  /** The walk-up point for the base's own walker, in the world. */
  interactionPoint(): InteractionPoint
  /** What the player cannot walk through, in the world. */
  colliders(): PolyCollider[]
  /** Open the panel (what the prompt does). */
  open(tab?: YardTab): void
  close(): void
  info(): YardInfo
  dispose(): void
}

export interface YardInfo {
  program: Program
  soldiers: number
  mustering: boolean
  prompt: boolean
  draws: number
  triangles: number
  cards: number
}

/** Soldiers drawn at most, the drill master apart. */
const SHOWN: Readonly<Record<Quality, number>> = { low: 10, high: 12 }
/** What lies flat, glows or is too small for its shadow to be missed. */
const NO_SHADOW: ReadonlySet<string> = new Set(['glow', 'earth', 'hide'])
/** Metres from which the soldiers are not drawn at all. */
const SEEN = 75

/** Where the yard goes in a base: the middle of its training ground, its entrance on the street's side. */
export function yardPlacement(layout: BaseLayout): { position: { x: number; z: number }; yaw: number } {
  const { centre } = zoneOf(layout, 'training-ground')
  return { position: { x: centre.x, z: centre.z }, yaw: centre.x > 0 ? -Math.PI / 2 : Math.PI / 2 }
}

export function createTrainingYard(options: TrainingYardOptions): TrainingYardModule {
  const { faction, seed } = options
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
  const quality: Quality = options.quality ?? (coarse ? 'low' : 'high')
  let own: YardBook = newYardBook(faction, options.resources ?? { gold: 400, essence: 120 })
  const host: YardHost = options.host ?? { read: () => own, write: (b) => void (own = b) }
  const camp = options.tickCamp ?? !options.host
  if (host.read().ground.faction !== faction) throw new Error('the yard and its camp are of two factions')

  // ---- scenery ----
  const group = new THREE.Group()
  group.name = `training-yard-${faction}`
  const at = options.position ?? { x: 0, z: 0 }
  const yaw = options.yaw ?? 0
  group.position.set(at.x, at.y ?? 0, at.z)
  group.rotation.y = yaw
  const cos = Math.cos(yaw)
  const sin = Math.sin(yaw)
  const toWorld = (x: number, z: number): [number, number] => [at.x + x * cos + z * sin, at.z - x * sin + z * cos]
  const toYard = (x: number, z: number): [number, number] => [(x - at.x) * cos - (z - at.z) * sin, (x - at.x) * sin + (z - at.z) * cos]

  const { surfaces, release: giveBack } = takeSurfaces(faction, seed, quality === 'high' ? 512 : 256)
  const set = buildYardSet(faction, seed)
  const still: THREE.Mesh[] = []
  const stand = (g: THREE.BufferGeometry, m: THREE.Material, name: string): THREE.Mesh => {
    const mesh = new THREE.Mesh(g, m)
    mesh.name = `training-yard-${name}`
    mesh.receiveShadow = true
    mesh.matrixAutoUpdate = false
    group.add(mesh)
    still.push(mesh)
    return mesh
  }
  for (const [id, g] of set.shapes) stand(g, id === 'glow' ? surfaces.glow : surfaces.materials[id], id).castShadow = !NO_SHADOW.has(id) && (quality === 'high' || id !== 'iron')
  const mats = stand(set.mats, surfaces.materials.mat, 'mats')
  mats.visible = false
  const fx = new YardFx(faction, surfaces, set.fires, quality)
  group.add(fx.group)

  // ---- soldiers ----
  let squad: Squad | null = null
  let letGo: (() => void) | null = null
  let gone = false
  let travel: Travel = evenTravel(faction)
  const most = SHOWN[quality]
  const poses: SoldierPose[] = Array.from({ length: most + 1 }, newPose)
  let clock = 0
  let since = 0
  let muster: Muster
  const wanted = (b: YardBook): { program: Program; count: number } => ({
    program: b.yard.drill?.program ?? 'off-duty',
    count: Math.min(most, troopsReady(b.ground)),
  })
  let now = wanted(host.read())
  const planFor = (w: typeof now) => makePlan(w.program, w.count, faction, seed, travel)
  function settle(): void {
    muster = new Muster(planFor(now), [], [], true)
    // (a drill that was already running goes on from where it was)
    since = host.read().yard.drill?.elapsed ?? seed % 7
    mats.visible = now.program === 'acrobatics'
  }
  settle()
  function follow(b: YardBook): void {
    const w = wanted(b)
    if (w.program === now.program && w.count === now.count) return
    const before = muster!
    const n = before.plan.slots.length
    const who = Array.from({ length: n }, (_, i) => before.who(i))
    now = w
    muster = new Muster(planFor(w), poses.slice(0, n), who, false)
    since = 0
  }

  // (fetched on its own: it brings the game's body and motion code with it, which only a browser can run)
  const ready = import('./soldiers.ts').then(async (soldiers) => {
    const got = await soldiers.takeBake(faction, quality)
    if (!got) return false
    if (gone) {
      got.release()
      return false
    }
    letGo = got.release
    travel = got.bake.travel
    squad = new soldiers.Squad(got.bake, most + 1, surfaces, seed, quality)
    group.add(squad.group)
    settle()
    return true
  }).catch((e: unknown) => (console.warn('training yard: no soldiers', e), false))

  /** The drill master by the gate: watches the yard, and shows a form now and then. */
  function master(out: SoldierPose, t: number): void {
    const { x, z } = YARD_SIZE.master
    const idle = 9
    const form = typeof CLIPS.form.seconds === 'number' ? CLIPS.form.seconds : CLIPS.form.seconds[faction]
    const u = t % (idle + form)
    const inForm = u > idle
    out.x = x
    out.z = z
    out.y = 0
    out.yaw = Math.PI + 0.12
    out.clip = inForm ? 'form' : 'idle'
    out.time = inForm ? u - idle : t
    out.was = inForm ? 'idle' : 'form'
    out.wasTime = inForm ? t : form
    const k = Math.min(1, (inForm ? u - idle : t < idle ? 1 : u) / 0.3)
    out.blend = k * k * (3 - 2 * k)
  }

  // ---- prompt and panel ----
  let shown = false
  let panel: YardPanel | null = null
  const stop = (): void => {
    const b = stopDrill(host.read())
    host.write(b)
    follow(b)
  }
  const drill = (id: DrillId): DrillStart => {
    const r = startDrill(host.read(), id)
    if (r.ok) {
      host.write(r.book)
      follow(r.book)
    }
    return r
  }
  const recruit = (id: SoldierId, size: number = YARD.squad): RecruitResult => {
    const r = recruitSquad(host.read(), id, size)
    if (r.ok) host.write(r.book)
    return r
  }
  function open(tab?: YardTab): void {
    if (gone) return
    panel ??= new YardPanel({
      read: host.read,
      onDrill: drill,
      onStop: stop,
      onRecruit: recruit,
      onCancel: host.write,
      onClose: () => options.onClose?.(),
      parent: options.panelParent ?? document.body,
    })
    // (nobody to drill yet: begin where soldiers are found)
    const b = host.read()
    panel.open(tab ?? (troopsReady(b.ground) === 0 && !b.yard.drill ? 'recruit' : 'drills'))
    prompt?.show(null)
    options.onOpen?.()
  }
  const point = (): InteractionPoint => {
    const { x, z, range } = YARD_SIZE.use
    const [wx, wz] = toWorld(x, z)
    return zonePoint('army', wx, wz, range)
  }
  const spot = point()
  const prompt = options.prompt ? new WalkerPrompt(options.prompt, () => open()) : null
  const onKey = (e: KeyboardEvent): void => {
    if (!shown || panel?.isOpen || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
    if (e.code !== 'KeyE' && e.key !== 'Enter') return
    if (e.target instanceof HTMLElement && e.target.closest('input,textarea,select,button,[contenteditable]')) return
    e.preventDefault()
    open()
  }
  if (prompt) window.addEventListener('keydown', onKey)

  function update(dt: number, player?: { x: number; z: number }): void {
    if (gone) return
    const step = Math.max(0, dt)
    clock += step
    since += step

    // time passes in the book first, then the soldiers follow it
    let b = host.read()
    let report: DrillReport | null = null
    const was = b
    if (camp && b.ground.queue.length) b = tickCamp(b, step).book
    if (b.yard.drill) ({ book: b, report } = tickDrill(b, step, Date.now()))
    if (b !== was) host.write(b)
    follow(b)
    if (report) {
      panel?.report(report)
      options.onReport?.(report)
    }
    panel?.update(step)

    let far = 0
    if (player) {
      const [x, z] = toYard(player.x, player.z)
      far = Math.hypot(x, z)
      const near = nearestInteraction([spot], player.x, player.z, shown ? spot.zoneId : null) !== null
      shown = near
      prompt?.show(near && !panel?.isOpen ? spot : null)
    }

    surfaces.clock.value = clock
    mats.visible = now.program === 'acrobatics'
    const seen = far < SEEN
    const n = seen ? now.count : 0
    for (let i = 0; i < now.count; i++) muster.pose(i, since, travel, poses[i])
    fx.group.visible = seen
    if (seen) fx.update(clock, since > muster.seconds ? muster.plan : null, since - muster.seconds, poses, squad ? n : 0)
    if (!squad) return
    squad.group.visible = seen
    if (!seen) return
    squad.setDistance(far)
    for (let i = 0; i < n; i++) squad.pose(i, poses[i], muster.who(i))
    master(poses[most], clock)
    squad.pose(n, poses[most], most)
    squad.arm(muster.plan.kit, n)
    squad.commit(n + 1)
  }

  return {
    faction,
    group,
    ready,
    get isOpen() { return panel?.isOpen ?? false },
    startDrill: drill,
    stopDrill: stop,
    recruitSquad: recruit,
    update,
    interactionPoint: () => ({ ...spot }),
    colliders: () => set.solids.map(({ x, z, halfX, halfZ, height }) => ({
      kind: 'poly' as const,
      points: [toWorld(x - halfX, z - halfZ), toWorld(x + halfX, z - halfZ), toWorld(x + halfX, z + halfZ), toWorld(x - halfX, z + halfZ)],
      height,
    })),
    open,
    close: () => panel?.close(),
    info() {
      const s = squad?.info()
      return {
        program: now.program,
        soldiers: now.count,
        mustering: since < muster.seconds,
        prompt: shown,
        draws: still.filter((m) => m.visible).length + (s?.draws ?? 0) + 1,
        triangles: Math.round(set.triangles + (s?.triangles ?? 0)),
        cards: fx.info().cards,
      }
    },
    dispose() {
      if (gone) return
      gone = true
      if (prompt) window.removeEventListener('keydown', onKey)
      prompt?.dispose()
      panel?.dispose()
      fx.dispose()
      squad?.dispose()
      letGo?.()
      for (const m of still) m.geometry.dispose()
      giveBack()
      group.removeFromParent()
      group.clear()
    },
  }
}

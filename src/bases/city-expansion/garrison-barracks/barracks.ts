// The barracks as one thing to put into a base: courtyard, armory, squads that stand, salute and march to their posts, the
// walk-up prompts and the Squad Inspector, all kept in step with one book (rules.ts) that belongs to whoever owns the save.
import * as THREE from 'three'
import type { FactionId, Resources } from '../../core/index.ts'
import { WalkerPrompt, nearestInteraction, type InteractionPoint, type PolyCollider } from '../../walker/index.ts'
import { armorShape, weaponShape } from './arms.ts'
import { Banners } from './banners.ts'
import { createSquadInspectorUI, type InspectorPage, type SquadInspectorUI } from './inspector.ts'
import {
  ARMORY_SPOT, MOST_SHOWN, YARD, along, bannerSpot, groundAt, inspectSpot, newMarch, postOf, routeTo, slotOf,
  type March, type Place,
} from './plan.ts'
import {
  KINDS, SQUAD_KINDS, assignSquad, parseSquadId, sampleBook, setBanner, squadById, squadsOf, upgradeGear,
  type BannerDesign, type GarrisonBook, type GearSlot, type Post, type Squad, type SquadId, type UpgradeResult,
} from './rules.ts'
import type { Quality, SoldierPose, Soldiers } from './soldiers.ts'
import { takeSurfaces } from './surfaces.ts'
import { RACK, buildBarracksSet } from './yard-set.ts'
import { placed } from './pieces.ts'

/** Who keeps the save. */
export interface BarracksHost {
  read: () => GarrisonBook
  write: (book: GarrisonBook) => void
}

export interface BarracksOptions {
  faction: FactionId
  /** The same seed builds the same barracks. */
  seed: number
  /** Where the courtyard's middle stands, and which way its gate looks (0: along +z). It is `BARRACKS_SIZE` large. */
  position?: { x: number; z: number; y?: number }
  yaw?: number
  /** Phones: 'low'. Left out: by the device's pointer. */
  quality?: Quality
  /** The save. Left out: a book of its own with a few soldiers in it, starting with `resources` (a second barracks for show). */
  host?: BarracksHost
  resources?: Readonly<Resources>
  /** An element for the barracks' own prompt and its E / Enter keys. Left out: the base's walker prompts (`interactionPoints`). */
  prompt?: HTMLElement
  /** Where the inspector goes; the page's body by default. */
  panelParent?: HTMLElement
  onOpen?: () => void
  onClose?: () => void
}

/** Metres, across (x) and deep (z), before `yaw`. */
export const BARRACKS_SIZE = { x: YARD.halfX * 2, z: YARD.halfZ * 2 } as const

export interface BarracksInfo {
  soldiers: number
  marching: number
  prompt: string | null
  draws: number
  triangles: number
  leastElbow: number
}

export interface BarracksModule {
  readonly faction: FactionId
  /** Add this to the scene. */
  readonly group: THREE.Group
  /** True once the soldiers stand in the yard; false when their files could not be had (the rest works without them). */
  readonly ready: Promise<boolean>
  readonly isOpen: boolean
  /** Once a frame, open or not. `player` is where the player stands, in the world. */
  update(dt: number, player?: { x: number; z: number }): void
  /** Open the inspector (what the prompts do), on a squad or on the one looked at last. */
  open(id?: SquadId, page?: InspectorPage): void
  close(): void
  upgrade(id: SquadId, slot: GearSlot): UpgradeResult
  setBanner(id: SquadId, part: Partial<BannerDesign>): void
  /** Post a squad; it marches there. */
  assign(id: SquadId, post: Post): void
  /** The walk-up points for the base's own walker, in the world: give their `zoneId` to `openAt`. */
  interactionPoints(): InteractionPoint[]
  /** Opens what a walk-up point stands for. False when the point is not one of these. */
  openAt(zoneId: string): boolean
  /** A place for the camera to look at a squad from, in the world. */
  viewOf(id: SquadId): { eye: THREE.Vector3; target: THREE.Vector3 }
  /** What the player cannot walk through, in the world. */
  colliders(): PolyCollider[]
  info(): BarracksInfo
  dispose(): void
}

/** Soldiers drawn of each squad at most. */
const SHOWN: Readonly<Record<Quality, number>> = { low: 4, high: MOST_SHOWN }
/** Metres from which the soldiers are not drawn at all. */
const SEEN = 80
const NO_SHADOW: ReadonlySet<string> = new Set(['glow', 'floor'])
const near = (a: number, b: number): number => a + Math.atan2(Math.sin(b - a), Math.cos(b - a))
const ease = (u: number): number => u * u * (3 - 2 * u)

interface Trooper {
  there: boolean
  pose: SoldierPose
  march: March
  /** Metres gone, and seconds still to wait before setting off. */
  gone: number
  wait: number
  /** Seconds into the salute; past its end when there is none. */
  salute: number
}

const SALUTE = 2.2
const newPose = (): SoldierPose => ({ x: 0, y: 0, z: 0, yaw: 0, clip: 'stand', time: 0, was: 'stand', wasTime: 0, blend: 1 })

export function createBarracks(options: BarracksOptions): BarracksModule {
  const { faction, seed } = options
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
  const quality: Quality = options.quality ?? (coarse ? 'low' : 'high')
  let own: GarrisonBook = sampleBook(faction, 6, options.resources)
  const host: BarracksHost = options.host ?? { read: () => own, write: (b) => void (own = b) }
  if (host.read().garrison.faction !== faction) throw new Error('the barracks and its garrison are of two factions')

  // ---- where it stands ----
  const group = new THREE.Group()
  group.name = `garrison-barracks-${faction}`
  const at = { x: options.position?.x ?? 0, y: options.position?.y ?? 0, z: options.position?.z ?? 0 }
  const yaw = options.yaw ?? 0
  group.position.set(at.x, at.y, at.z)
  group.rotation.y = yaw
  const cos = Math.cos(yaw)
  const sin = Math.sin(yaw)
  const toWorld = (x: number, z: number): [number, number] => [at.x + x * cos + z * sin, at.z - x * sin + z * cos]

  // ---- scenery ----
  const { surfaces, release: giveBack } = takeSurfaces(faction, quality === 'high' ? 512 : 256)
  const scene = buildBarracksSet(faction, seed)
  const still: THREE.Mesh[] = []
  for (const [id, g] of scene.shapes) {
    const mesh = new THREE.Mesh(g, id === 'glow' ? surfaces.glow : surfaces.materials[id])
    mesh.name = `garrison-${id}`
    mesh.receiveShadow = true
    mesh.castShadow = !NO_SHADOW.has(id)
    mesh.matrixAutoUpdate = false
    group.add(mesh)
    still.push(mesh)
  }
  const banners = new Banners(faction, surfaces, quality === 'high' ? 192 : 128)
  group.add(banners.group)

  // the armory: each kind's arms on its rack and a suit on its stand, as good as the squad's own
  const racks = SQUAD_KINDS.map((kind, k) => {
    const z = YARD.armory.bays[k]
    const shields = kind === 'shield'
    const arms = new THREE.InstancedMesh(new THREE.BufferGeometry(), surfaces.arms, shields ? 3 : RACK.count)
    arms.name = `garrison-rack-${kind}`
    for (let i = 0; i < arms.count; i++) {
      arms.setMatrixAt(i, shields
        ? placed(RACK.x - 0.06, 1.38, z - 1.24 + i * 0.7, -0.05, Math.PI / 2, 0)
        // (feet in the lower rail, heads back against the upper)
        : placed(RACK.x + 0.02 - 1.16 * RACK.lean, RACK.foot + 0.06 + 1.16, z + RACK.from + i * RACK.step, 0, ((i * 37 + seed * 11) % 7) * 0.09 - 0.27, RACK.lean))
    }
    const stand = new THREE.Mesh(new THREE.BufferGeometry(), surfaces.arms)
    stand.name = `garrison-armor-${kind}`
    stand.position.set(RACK.stand.x, 0.165, z + RACK.stand.z)
    stand.rotation.y = Math.PI / 2 - 0.18
    for (const m of [arms, stand]) {
      m.castShadow = m.receiveShadow = true
      group.add(m)
    }
    return { arms, stand, weapon: 0, armor: 0 }
  })

  // ---- squads ----
  let gone = false
  let soldiers: Soldiers | null = null
  let letGo: (() => void) | null = null
  let clock = 0
  /** Which squad of each kind stands in the yard. */
  const shownIndex = SQUAD_KINDS.map(() => 0)
  const now: (Squad | null)[] = SQUAD_KINDS.map(() => null)
  const most = SHOWN[quality]
  const troop: Trooper[][] = SQUAD_KINDS.map(() => Array.from({ length: most }, () => ({ there: false, pose: newPose(), march: newMarch([[0, 0]], 0), gone: 0, wait: 0, salute: Infinity })))

  function standAt(t: Trooper, p: Place): void {
    t.march = newMarch([[p.x, p.z]], p.yaw)
    t.gone = 0
    t.wait = 0
    Object.assign(t.pose, { x: p.x, z: p.z, y: groundAt(p.x, p.z), yaw: p.yaw, clip: 'stand', was: 'stand', blend: 1 })
  }

  /** Bring the yard in line with the book: who stands where, with what, under which colours. */
  function follow(book: GarrisonBook, at0 = false): void {
    const all = squadsOf(book)
    SQUAD_KINDS.forEach((kind, k) => {
      const mine = all.filter((s) => s.kind === kind)
      if (shownIndex[k] >= mine.length) shownIndex[k] = 0
      const s = mine[shownIndex[k]]
      const was = now[k]
      now[k] = s
      const swap = at0 || !was || was.id !== s.id
      banners.paint(k, s.banner)
      if (swap || was.post !== s.post || (was.size > 0) !== (s.size > 0)) banners.plant(k, { ...bannerSpot(kind, s.post) }, swap)
      const rack = racks[k]
      if (rack.weapon !== s.weapon) {
        rack.arms.geometry.dispose()
        rack.arms.geometry = weaponShape(faction, kind, s.weapon)
        rack.arms.computeBoundingSphere()
        rack.weapon = s.weapon
      }
      if (rack.armor !== s.armor) {
        rack.stand.geometry.dispose()
        rack.stand.geometry = armorShape(faction, kind, s.armor)
        rack.armor = s.armor
      }
      if (swap || was.weapon !== s.weapon || was.armor !== s.armor) soldiers?.equip(k, s.weapon, s.armor)
      const n = Math.min(most, s.size)
      const moved = !swap && was.post !== s.post
      troop[k].forEach((t, i) => {
        const slot = slotOf(kind, s.post, i, seed)
        const there = i < n
        if (there && (swap || !t.there)) {
          if (swap) standAt(t, slot)
          else {
            // a new recruit comes in at the gate
            standAt(t, { x: i % 2 ? 0.6 : -0.6, z: YARD.halfZ + 1, yaw: Math.PI })
            t.march = newMarch(routeTo([t.pose.x, t.pose.z], [slot.x, slot.z]), slot.yaw)
            t.wait = i * 0.35
          }
          t.salute = Infinity
        } else if (there && moved) {
          t.march = newMarch(routeTo([t.pose.x, t.pose.z], [slot.x, slot.z]), slot.yaw)
          t.gone = 0
          t.wait = 0.25 + i * 0.22
          t.salute = Infinity
        }
        t.there = there
      })
    })
  }
  let lastBook = host.read()
  follow(lastBook, true)

  const turnTo = (p: SoldierPose, clip: SoldierPose['clip']): void => {
    if (p.clip === clip) return
    p.was = p.clip
    p.wasTime = p.time
    p.clip = clip
    p.time = clip === 'salute' ? 0 : p.time
    p.blend = 0
  }
  const place: Place = { x: 0, z: 0, yaw: 0 }
  function step(t: Trooper, dt: number): void {
    const p = t.pose
    p.time += dt
    p.wasTime += dt
    p.blend = Math.min(1, p.blend + dt / 0.28)
    t.salute += dt
    let look = t.march.yaw
    if (t.gone < t.march.length) {
      if (t.wait > 0) t.wait -= dt
      else {
        // (off the mark and to a halt over a step, not at once)
        const left = t.march.length - t.gone
        const pace = YARD.pace * Math.min(1, 0.35 + t.gone * 0.8, 0.4 + left * 0.9)
        t.gone = Math.min(t.march.length, t.gone + pace * dt)
        along(t.march, t.gone, place)
        p.x = place.x
        p.z = place.z
        look = place.yaw
        turnTo(p, t.gone < t.march.length - 0.12 ? 'run' : 'stand')
      }
    } else turnTo(p, t.salute >= 0 && t.salute < SALUTE - 0.3 ? 'salute' : 'stand')
    p.y = groundAt(p.x, p.z)
    p.yaw += (near(p.yaw, look) - p.yaw) * (1 - Math.exp(-dt * 9))
  }

  const salute = (k: number): void => troop[k].forEach((t, i) => {
    if (t.there && t.gone >= t.march.length && !(t.salute < SALUTE)) t.salute = -0.05 * i
  })

  // (fetched on its own: it brings the game's body and motion code with it, which only a browser can run)
  const ready = import('./soldiers.ts').then(async (code) => {
    const got = await code.takeBake(faction, quality)
    if (!got) return false
    if (gone) {
      got.release()
      return false
    }
    letGo = got.release
    soldiers = new code.Soldiers(got.bake, faction, surfaces, seed, quality)
    now.forEach((s, k) => s && soldiers?.equip(k, s.weapon, s.armor))
    group.add(soldiers.group)
    await surfaces.scans
    return true
  }).catch((e: unknown) => (console.warn('garrison: no soldiers', e), false))

  // ---- orders ----
  const write = (b: GarrisonBook): void => {
    host.write(b)
    lastBook = host.read()
    follow(lastBook)
  }
  const kindOf = (id: SquadId): number => SQUAD_KINDS.indexOf(parseSquadId(id)?.kind ?? 'infantry')
  const upgrade = (id: SquadId, slot: GearSlot): UpgradeResult => {
    const r = upgradeGear(host.read(), id, slot)
    if (r.ok) {
      write(r.book)
      salute(kindOf(id))
    }
    return r
  }
  const colours = (id: SquadId, part: Partial<BannerDesign>): void => write(setBanner(host.read(), id, part))
  const assign = (id: SquadId, post: Post): void => {
    // (the squad that is sent is the one that is seen to go)
    show(id)
    write(assignSquad(host.read(), id, post))
  }
  /** Have this squad stand in its kind's place in the yard. */
  function show(id: SquadId): number {
    const is = parseSquadId(id)
    const k = kindOf(id)
    if (is && shownIndex[k] !== is.index && squadById(host.read(), id)) {
      shownIndex[k] = is.index
      follow(host.read())
    }
    return k
  }

  // ---- prompts and inspector ----
  let ui: SquadInspectorUI | null = null
  let prompted: InteractionPoint | null = null
  function points(): InteractionPoint[] {
    const out = SQUAD_KINDS.map((kind, k): InteractionPoint => {
      const { x, z } = inspectSpot(kind, now[k]?.post ?? 'reserve')
      const [wx, wz] = toWorld(x, z)
      return { zoneId: `garrison-${kind}`, label: `Inspect ${KINDS[kind].name}`, x: wx, z: wz, range: 2.1 }
    })
    const [ax, az] = toWorld(ARMORY_SPOT.x, ARMORY_SPOT.z)
    out.push({ zoneId: 'garrison-armory', label: 'Open Armory', x: ax, z: az, range: 2.4 })
    return out
  }
  let spots = points()
  function open(id?: SquadId, page?: InspectorPage): void {
    if (gone) return
    ui ??= createSquadInspectorUI({
      read: host.read,
      onUpgrade: upgrade,
      onBanner: colours,
      onAssign: assign,
      onSelect: (to) => salute(show(to)),
      onClose: () => options.onClose?.(),
      parent: options.panelParent,
    })
    const was = ui.isOpen
    ui.open(id, page)
    prompt?.show(null)
    if (!was) options.onOpen?.()
  }
  function openAt(zoneId: string): boolean {
    if (zoneId === 'garrison-armory') {
      open(undefined, 'gear')
      return true
    }
    const k = SQUAD_KINDS.findIndex((kind) => zoneId === `garrison-${kind}`)
    if (k < 0) return false
    open(now[k]?.id ?? `${SQUAD_KINDS[k]}-1`)
    return true
  }
  const prompt = options.prompt ? new WalkerPrompt(options.prompt, () => void (prompted && openAt(prompted.zoneId))) : null
  const onKey = (e: KeyboardEvent): void => {
    if (!prompted || ui?.isOpen || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
    if (e.code !== 'KeyE' && e.key !== 'Enter') return
    if (e.target instanceof HTMLElement && e.target.closest('input,textarea,select,button,[contenteditable]')) return
    e.preventDefault()
    openAt(prompted.zoneId)
  }
  if (prompt) window.addEventListener('keydown', onKey)

  function update(dt: number, player?: { x: number; z: number }): void {
    if (gone) return
    const step1 = Math.min(0.25, Math.max(0, dt))
    clock += step1
    const b = host.read()
    if (b !== lastBook) {
      lastBook = b
      follow(b)
    }
    let far = 0
    if (player) {
      far = Math.hypot(player.x - at.x, player.z - at.z)
      spots = points()
      const p = nearestInteraction(spots, player.x, player.z, prompted?.zoneId ?? null)
      if (p && p.zoneId !== prompted?.zoneId) {
        // whoever is walked up to comes to attention
        const k = SQUAD_KINDS.findIndex((kind) => p.zoneId === `garrison-${kind}`)
        if (k >= 0) salute(k)
      }
      prompted = p
      prompt?.show(ui?.isOpen ? null : p)
    }
    ui?.update(step1)
    for (const list of troop) for (const t of list) if (t.there) step(t, step1)
    banners.update(step1, clock)
    if (!soldiers) return
    soldiers.group.visible = far < SEEN
    if (far >= SEEN) return
    soldiers.setDistance(far)
    const eased = newPoseFor
    troop.forEach((list, k) => list.forEach((t, i) => {
      if (!t.there) return soldiers!.pose(k, i, null)
      Object.assign(eased, t.pose)
      eased.blend = ease(t.pose.blend)
      // (no two breathe together)
      const phase = ((k * 7 + i * 3) % 11) * 0.31
      if (eased.clip === 'stand') eased.time += phase
      if (eased.was === 'stand') eased.wasTime += phase
      soldiers!.pose(k, i, eased)
    }))
    soldiers.commit()
  }
  const newPoseFor = newPose()

  return {
    faction,
    group,
    ready,
    get isOpen() { return ui?.isOpen ?? false },
    update,
    open,
    close: () => ui?.close(),
    upgrade,
    setBanner: colours,
    assign,
    interactionPoints: points,
    openAt,
    viewOf(id) {
      const is = parseSquadId(id)
      const kind = is?.kind ?? 'infantry'
      const post = squadById(host.read(), id)?.post ?? 'reserve'
      const p = postOf(kind, post)
      const y = groundAt(p.x, p.z)
      const [tx, tz] = toWorld(p.x, p.z)
      // (from in front; on the wall from over the yard, for in front of them is the drop)
      const [ex, ez] = post === 'wall' ? toWorld(p.x - 5.2, p.z + 3) : toWorld(p.x + 0.9, p.z + 5.4)
      return { eye: new THREE.Vector3(ex, at.y + y + 2.1, ez), target: new THREE.Vector3(tx, at.y + y + 1.15, tz) }
    },
    colliders: () => scene.plan.solids.map(({ x, z, halfX, halfZ, height }) => ({
      kind: 'poly' as const,
      points: [toWorld(x - halfX, z - halfZ), toWorld(x + halfX, z - halfZ), toWorld(x + halfX, z + halfZ), toWorld(x - halfX, z + halfZ)],
      height,
    })),
    info() {
      const s = soldiers?.info()
      const arms = racks.reduce((n, r) => n + (r.arms.geometry.getAttribute('position').count * r.arms.count + r.stand.geometry.getAttribute('position').count) / 3, 0)
      return {
        soldiers: troop.reduce((n, l) => n + l.filter((t) => t.there).length, 0),
        marching: troop.reduce((n, l) => n + l.filter((t) => t.there && t.gone < t.march.length).length, 0),
        prompt: prompted?.zoneId ?? null,
        draws: still.length + racks.length * 2 + 2 + (s?.draws ?? 0),
        triangles: Math.round(scene.triangles + arms + banners.triangles + (s?.triangles ?? 0)),
        leastElbow: s?.leastElbow ?? 0,
      }
    },
    dispose() {
      if (gone) return
      gone = true
      if (prompt) window.removeEventListener('keydown', onKey)
      prompt?.dispose()
      ui?.dispose()
      soldiers?.dispose()
      letGo?.()
      banners.dispose()
      for (const r of racks) {
        r.arms.geometry.dispose()
        r.arms.dispose()
        r.stand.geometry.dispose()
      }
      for (const m of still) m.geometry.dispose()
      giveBack()
      group.removeFromParent()
      group.clear()
    },
  }
}

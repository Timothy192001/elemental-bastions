// The edit mode itself: what is chosen, what is in the hand, and what every press does with it.
import type * as THREE from 'three'
import { FACTION_COLORS, type FactionId } from '../../core/index.ts'
import type { Point } from '../../layout/index.ts'
import type { BaseCollider } from '../../walker/index.ts'
import { PIECE_GROUPS, pieceInfo, type PieceGroup, type PieceKind } from './catalog.ts'
import type { AdoptedCity } from './citySite.ts'
import { EditCamera } from './editCamera.ts'
import { EditHands, type HandsHost, type Spot } from './editHands.ts'
import { EditToolbar, type ToolAction } from './editToolbar.ts'
import { BuildLines, GhostPreview } from './ghostPreview.ts'
import { LayoutHistory, loadCityLayout, nextId, saveCityLayout, type LayoutStorage } from './layoutStore.ts'
import { PieceModels } from './pieceModels.ts'
import { PlacementGrid, REFUSALS, nextTurn, pieceOnRay, snap, type EditSite, type Piece, type Refusal } from './placementGrid.ts'

export interface BuildEditOptions {
  faction: FactionId
  /** The city's own seed. */
  seed: number
  scene: THREE.Scene
  /** Borrowed while the mode is open; put back after. */
  camera: THREE.PerspectiveCamera
  /** The element over the picture, positioned; what else lies in it is hidden while the mode is open. */
  root: HTMLElement
  city: AdoptedCity
  /** What stops a walker in the city itself (`CityWorld.colliders()`), once it is built. */
  solids: readonly BaseCollider[]
  groundAt(x: number, z: number): number
  /** Where the hero stands: nothing is put on them. */
  hero?(): Point
  quality?: { shadows: boolean; low: boolean; ranges?: readonly [number, number] }
  /** 0 by day, 1 by night. */
  night?(): number
  reduceMotion?(): boolean
  /** The device's own when left out. */
  storage?: LayoutStorage
  /** The mode closed; `kept`: with the changes. Ask `colliders()` again. */
  onClose?(kept: boolean): void
}

/** What the player holds. `from` is the piece as it stood, for one that was picked up. */
interface Hand {
  piece: Piece
  from: Piece | null
  refusal: Refusal | null
}

export class BuildEditMode {
  readonly models: PieceModels
  private readonly o: BuildEditOptions
  private readonly site: EditSite
  private readonly view: EditCamera
  private readonly bar: EditToolbar
  private readonly hands: EditHands
  private grid: PlacementGrid
  private ghost: GhostPreview | null = null
  private lines: BuildLines | null = null
  private kept: readonly Piece[]
  private history: LayoutHistory
  private hand: Hand | null = null
  private chosen: number | null = null
  private dragging: Point | null = null
  private ground: Point | null = null
  private say = ''
  private bad = false
  /** What a second press of the same button settles. */
  private asked: 'cancel' | 'done' | null = null
  private open_ = false

  constructor(o: BuildEditOptions) {
    this.o = o
    this.site = o.city.site(o.solids)
    this.grid = new PlacementGrid(this.site)
    this.models = new PieceModels({ faction: o.faction, seed: o.seed, groundAt: o.groundAt, shadows: o.quality?.shadows ?? true, low: o.quality?.low ?? false, ranges: o.quality?.ranges })
    this.kept = loadCityLayout(o.faction, o.storage) ?? o.city.starter
    this.history = new LayoutHistory(this.kept)
    this.models.show(this.kept)
    o.scene.add(this.models.group)
    this.view = new EditCamera(o.camera, this.site.inner, () => !!o.reduceMotion?.())
    this.bar = new EditToolbar(o.root, FACTION_COLORS[o.faction].accent, (k) => this.take(k), (a) => this.act(a))
    this.hands = new EditHands(this.bar.field, this.host)
  }

  get active(): boolean {
    return this.open_
  }
  /** The city's pieces as they stand; while the mode is open, as they would. */
  get pieces(): readonly Piece[] {
    return this.history.pieces
  }
  /** What stops a walker, for this layer only. */
  colliders(): BaseCollider[] {
    return this.models.colliders(this.kept)
  }

  open(): void {
    if (this.open_) return
    this.open_ = true
    const { o } = this
    const hero = o.hero?.()
    this.grid = new PlacementGrid(hero ? { ...this.site, people: [...this.site.people, { x: hero.x, z: hero.z }] } : this.site)
    this.history = new LayoutHistory(this.kept)
    this.ghost = new GhostPreview(this.models)
    this.lines = new BuildLines(this.site.inner, o.groundAt)
    o.scene.add(this.ghost.group, this.lines.group)
    this.view.take(hero?.x ?? this.site.start.x, hero?.z ?? this.site.start.z)
    this.bar.show(true)
    this.hands.enable(true)
    this.tell('Pick a piece below, or press one that stands here.')
  }

  /** `keep` saves the changes; without it the city is as it was. */
  close(keep: boolean): void {
    if (!this.open_) return
    this.open_ = false
    this.hands.enable(false)
    this.hand = null
    this.chosen = null
    this.dragging = this.ground = null
    this.asked = null
    if (keep) this.kept = this.history.pieces
    this.history = new LayoutHistory(this.kept)
    this.models.show(this.kept)
    this.ghost?.dispose()
    this.lines?.dispose()
    this.ghost = this.lines = null
    this.view.giveBack()
    this.bar.show(false)
    this.o.onClose?.(keep)
  }

  /** Every frame, open or not, after the walk has set its camera and before the city is updated. */
  update(dt: number): void {
    if (this.open_) {
      const [x, y] = this.hands.slide()
      if (x || y) this.view.slide(x * this.view.distance * dt, y * this.view.distance * dt)
      this.view.update(dt)
    }
    this.models.update(dt, this.o.camera, this.o.night?.() ?? 0)
  }

  dispose(): void {
    this.close(false)
    this.hands.dispose()
    this.bar.dispose()
    this.models.dispose()
  }

  // ---- the pieces

  /** Takes a new piece off the shelf; the same one again puts it back. */
  take(kind: PieceKind): void {
    if (!this.open_) return
    const again = this.hand && !this.hand.from && this.hand.piece.kind === kind
    this.letGo()
    if (again) return this.tell('')
    const { step } = pieceInfo(kind)
    this.hold({ id: nextId(this.pieces), kind, x: snap(this.view.x, step), z: snap(this.view.z, step), yaw: nextTurn(this.view.yaw + Math.PI / 2) }, null)
  }

  private hold(piece: Piece, from: Piece | null): void {
    this.chosen = null
    this.hand = { piece, from, refusal: null }
    if (from) this.models.show(this.others())
    this.judge()
  }

  /** The pieces that stand, without the one in the hand. */
  private others(): Piece[] {
    const id = this.hand?.from?.id
    return this.pieces.filter((p) => p.id !== id)
  }

  /** Empties the hand; a piece that was picked up is where it was. */
  private letGo(): void {
    const was = this.hand
    this.hand = null
    this.dragging = null
    if (was?.from) this.models.show(this.pieces)
  }

  private judge(): void {
    const h = this.hand
    if (h) h.refusal = this.grid.check(h.piece, this.others())
    this.tell(h?.refusal ? REFUSALS[h.refusal] : h ? `${pieceInfo(h.piece.kind).name}: it fits here` : '', !!h?.refusal)
  }

  private moveTo(x: number, z: number): void {
    const h = this.hand
    if (!h) return
    const { step } = pieceInfo(h.piece.kind)
    const { inner } = this.site
    const nx = snap(Math.max(inner.minX, Math.min(inner.maxX, x)), step)
    const nz = snap(Math.max(inner.minZ, Math.min(inner.maxZ, z)), step)
    if (nx === h.piece.x && nz === h.piece.z) return
    h.piece = { ...h.piece, x: nx, z: nz }
    this.judge()
  }

  private place(): void {
    const h = this.hand
    if (!h) return
    if (h.refusal) return this.judge()
    const { piece } = h
    this.commit(h.from ? this.pieces.map((p) => (p.id === piece.id ? piece : p)) : [...this.pieces, piece])
    if (h.from) {
      this.hand = null
      this.chosen = piece.id
      this.models.show(this.pieces)
      return this.tell(`${pieceInfo(piece.kind).name} moved`)
    }
    // the next one, already beside it
    const { box } = pieceInfo(piece.kind)
    const wide = Math.ceil(box.x1 - box.x0)
    const id = nextId(this.pieces)
    const spots = [1, -1].map((side) => ({ ...piece, id, x: piece.x + side * wide * Math.cos(piece.yaw), z: piece.z - side * wide * Math.sin(piece.yaw) }))
      .map((p) => ({ ...p, x: snap(p.x, pieceInfo(p.kind).step), z: snap(p.z, pieceInfo(p.kind).step) }))
    this.hand = { piece: spots.find((p) => !this.grid.check(p, this.pieces)) ?? spots[0], from: null, refusal: null }
    this.judge()
  }

  private turn(dir: 1 | -1 = 1): void {
    if (this.hand) {
      this.hand.piece = { ...this.hand.piece, yaw: nextTurn(this.hand.piece.yaw, dir) }
      return this.judge()
    }
    const p = this.chosenPiece()
    if (!p) return
    const { step } = pieceInfo(p.kind)
    this.hold({ ...p, x: snap(p.x, step), z: snap(p.z, step), yaw: nextTurn(p.yaw, dir) }, p)
    // where it fits, that is all there is to it; elsewhere it stays in the hand for the player to find it a place
    if (this.hand && !(this.hand as Hand).refusal) this.place()
  }

  private remove(): void {
    const p = this.hand?.from ?? this.chosenPiece()
    if (!p) return
    this.hand = null
    this.chosen = null
    this.dragging = null
    this.commit(this.pieces.filter((q) => q.id !== p.id))
    this.tell(`${pieceInfo(p.kind).name} removed`)
  }

  private chosenPiece(): Piece | null {
    return this.pieces.find((p) => p.id === this.chosen) ?? null
  }

  private commit(next: readonly Piece[]): void {
    this.history.commit(next)
    this.models.show(this.pieces)
  }

  private step(back: boolean): void {
    this.letGo()
    if (!(back ? this.history.undo() : this.history.redo())) return
    if (!this.chosenPiece()) this.chosen = null
    this.models.show(this.pieces)
    this.tell(back ? 'Undone' : 'Done again')
  }

  // ---- the buttons, the keys and the hands

  private act(what: ToolAction): void {
    if (!this.open_) return
    const asked = this.asked
    this.asked = null
    switch (what) {
      case 'undo': return this.step(true)
      case 'redo': return this.step(false)
      case 'reset':
        this.letGo()
        this.chosen = null
        this.commit(this.o.city.starter)
        return this.tell('The city as it came. Undo brings yours back.')
      case 'place': return this.place()
      case 'turn': return this.turn()
      case 'remove': return this.remove()
      case 'putBack':
        if (this.hand) this.letGo()
        else this.chosen = null
        return this.tell('')
      case 'viewTurn': return this.view.turnQuarter(1)
      case 'closer': return this.view.zoom(0.8)
      case 'farther': return this.view.zoom(1.25)
      case 'cancel':
        this.letGo()
        if (this.history.changed && asked !== 'cancel') {
          this.asked = 'cancel'
          return this.tell('Your changes will be lost. Press Cancel again to leave.', true)
        }
        return this.close(false)
      case 'done':
        this.letGo()
        if (this.history.changed && !saveCityLayout(this.o.faction, this.pieces, this.o.storage) && asked !== 'done') {
          this.asked = 'done'
          return this.tell('This device could not save it. Press Done again to keep it for this visit only.', true)
        }
        return this.close(true)
    }
  }

  private tell(say: string, bad = false): void {
    this.say = say
    this.bad = bad
    this.paint()
  }

  private paint(): void {
    if (!this.open_) return
    const { hand } = this
    const chosen = this.chosenPiece()
    this.ghost?.ghost(hand?.piece ?? null, !hand?.refusal)
    this.ghost?.chosen(hand ? null : chosen)
    const counts = Object.fromEntries(PIECE_GROUPS.map((g) => [g.id, 0])) as Record<PieceGroup, number>
    for (const p of this.pieces) counts[pieceInfo(p.kind).group]++
    const p = hand?.piece ?? chosen
    this.bar.set({
      piece: p && { kind: p.kind, held: !!hand, isNew: !!hand && !hand.from, refused: !!hand?.refusal },
      say: this.say || (chosen ? `${pieceInfo(chosen.kind).name}: drag it, turn it or remove it` : ''),
      bad: this.bad, counts,
      undo: this.history.canUndo, redo: this.history.canRedo, reset: this.pieces !== this.o.city.starter,
    })
  }

  private readonly host: HandsHost = {
    hover: (at) => {
      const g = this.hand && this.view.ground(at.u, at.v)
      if (g) this.moveTo(g.x, g.z)
    },
    grab: (at, touch) => {
      this.dragging = null
      const g = this.view.ground(at.u, at.v)
      if (!g) return false
      const { hand } = this
      // a mouse carries the piece without holding a button: dragging moves the ground under it
      if (hand && !touch) return false
      const p = hand ? (this.under(at, [hand.piece]) ?? (Math.hypot(g.x - hand.piece.x, g.z - hand.piece.z) < this.view.distance * 0.06 ? hand.piece : null)) : this.under(at, this.pieces)
      if (!p) return false
      if (!hand) {
        // (a thumb that wants to look about does not take houses along: it has to choose one first)
        if (touch && p.id !== this.chosen) return false
        this.hold(p, p)
      }
      this.dragging = { x: g.x - p.x, z: g.z - p.z }
      return true
    },
    dragPiece: (at) => {
      const g = this.dragging && this.view.ground(at.u, at.v)
      if (g && this.dragging) this.moveTo(g.x - this.dragging.x, g.z - this.dragging.z)
    },
    dropPiece: () => {
      this.dragging = null
      const { hand } = this
      if (!hand?.from) return
      if (hand.piece === hand.from) {
        this.chosen = hand.from.id
        this.letGo()
        this.tell('')
      } else if (!hand.refusal) this.place()
    },
    holdGround: (at) => {
      this.ground = this.view.ground(at.u, at.v)
    },
    dragGround: (at) => {
      const g = this.ground && this.view.ground(at.u, at.v)
      if (g && this.ground) this.view.moveTo(this.view.x + this.ground.x - g.x, this.view.z + this.ground.z - g.z)
    },
    tap: (at, touch) => {
      this.asked = null
      if (this.hand) {
        const g = this.view.ground(at.u, at.v)
        if (g) this.moveTo(g.x, g.z)
        if (!touch) this.place()
        return
      }
      this.chosen = this.under(at, this.pieces)?.id ?? null
      this.tell('')
    },
    putBack: () => this.act('putBack'),
    turnView: (by) => this.view.turn(by),
    zoom: (k) => this.view.zoom(k),
    key: (e) => this.key(e),
  }

  private under(at: Spot, pieces: readonly Piece[]): Piece | null {
    const { origin: a, direction: d } = this.view.sight(at.u, at.v)
    return pieceOnRay(pieces, [a.x, a.y, a.z], [d.x, d.y, d.z])
  }

  private key(e: KeyboardEvent): boolean {
    if (e.ctrlKey || e.metaKey) {
      if (e.altKey) return false
      if (e.code === 'KeyZ') this.act(e.shiftKey ? 'redo' : 'undo')
      else if (e.code === 'KeyY') this.act('redo')
      else return false
      return true
    }
    if (e.altKey) return false
    switch (e.code) {
      case 'KeyR':
        if (!e.repeat) this.turn(e.shiftKey ? -1 : 1)
        return true
      case 'KeyQ':
      case 'KeyE':
        if (!e.repeat) this.view.turnQuarter(e.code === 'KeyE' ? 1 : -1)
        return true
      case 'Delete':
      case 'Backspace':
        if (!e.repeat) this.remove()
        return true
      case 'Enter':
        if (!e.repeat) this.place()
        return true
      case 'Escape':
        if (!e.repeat) this.act('putBack')
        return true
      case 'Equal':
      case 'NumpadAdd':
        this.view.zoom(0.9)
        return true
      case 'Minus':
      case 'NumpadSubtract':
        this.view.zoom(1.11)
        return true
      case 'ArrowLeft': return this.nudge(-1, 0)
      case 'ArrowRight': return this.nudge(1, 0)
      case 'ArrowUp': return this.nudge(0, 1)
      case 'ArrowDown': return this.nudge(0, -1)
    }
    return false
  }

  /** One step of the grid as the screen lies: to the right and up. */
  private nudge(right: number, up: number): boolean {
    const chosen = !this.hand && this.chosenPiece()
    if (chosen) this.hold(chosen, chosen)
    if (!this.hand) {
      this.view.slide(right * 2, up * 2)
      return true
    }
    const s = Math.round(Math.sin(this.view.yaw))
    const c = Math.round(Math.cos(this.view.yaw))
    const { piece } = this.hand
    const { step } = pieceInfo(piece.kind)
    this.moveTo(piece.x + (up * s - right * c) * step, piece.z + (up * c + right * s) * step)
    return true
  }
}

/** Makes the player's part of a city: draws their saved pieces (or the ones it came with) at once; `open()` starts editing. */
export const createBuildEditMode = (o: BuildEditOptions): BuildEditMode => new BuildEditMode(o)


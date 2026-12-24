// Build mode itself: what is in hand, what is picked, what each edit costs, and undo / redo. Pure: no DOM, no Three.
// The view (view.ts) and the HUD (ui.ts) both only read this and call it.
import type { FactionId, Resources } from '../../core/index.ts'
import { NOTHING, PIECES, refundFor, upgradeCost, type PieceKind } from './catalog.ts'
import {
  PLOT_COST, PLOT_HALF, addPiece, asTurn, changePiece, checkPlacement, dropPiece, footprint, nearestFree,
  pieceById, serializeBaseLayout, turned,
  type BaseLayoutState, type PlaceBlock, type PlacedPiece, type PlacementCheck, type Turn,
} from './layout-state.ts'

/** Where the gold and essence live. The game passes its own wallet in; `simplePurse` is one for tests and labs. */
export interface BuilderPurse {
  read(): Readonly<Resources>
  /** Take the whole price or nothing; false when it was not taken. */
  spend(cost: Readonly<Resources>, reason: string): boolean
  credit(amount: Readonly<Resources>, reason: string): void
}

export function simplePurse(start: Readonly<Resources>): BuilderPurse {
  let now = { gold: start.gold, essence: start.essence }
  return {
    read: () => now,
    spend(c) {
      if (c.gold > now.gold || c.essence > now.essence) return false
      now = { gold: now.gold - c.gold, essence: now.essence - c.essence }
      return true
    },
    credit(c) {
      now = { gold: now.gold + c.gold, essence: now.essence + c.essence }
    },
  }
}

export type EditBlock = PlaceBlock | 'gold' | 'essence' | 'top-level' | 'plot-full' | 'nothing' | 'purse'

export type EditResult = { readonly ok: true } | { readonly ok: false; readonly reason: EditBlock }

/** A piece in hand: a new one, or one being moved. */
export interface Ghost {
  readonly kind: PieceKind
  readonly x: number
  readonly z: number
  readonly turn: Turn
  readonly level: number
  /** The piece being moved, or null for a new one. */
  readonly moving: number | null
  readonly cost: Readonly<Resources>
  readonly check: PlacementCheck
  /** Why it cannot be put down now, or null: it fits and is paid for. */
  readonly blocked: EditBlock | null
}

interface Edit {
  label: string
  before: BaseLayoutState
  after: BaseLayoutState
  /** What it took from the purse; below zero for what it gave back. */
  paid: Readonly<Resources>
}

export interface BaseBuilderOptions {
  layout: BaseLayoutState
  purse: BuilderPurse
  /** The layout changed (not the ghost or the selection): keep it, together with the purse. */
  onSave?: (json: string, layout: BaseLayoutState) => void
  /** How many edits can be taken back. */
  history?: number
}

const OK: EditResult = { ok: true }
const no = (reason: EditBlock): EditResult => ({ ok: false, reason })
const minus = (r: Readonly<Resources>): Resources => ({ gold: 0 - r.gold, essence: 0 - r.essence })

export class BaseBuilderController {
  private now: BaseLayoutState
  private readonly purse: BuilderPurse
  private readonly onSave: BaseBuilderOptions['onSave']
  private readonly depth: number
  private done: Edit[] = []
  private undone: Edit[] = []
  private hand: Omit<Ghost, 'cost' | 'check' | 'blocked'> | null = null
  private picked: number | null = null
  private readonly listeners = new Set<() => void>()

  constructor(options: BaseBuilderOptions) {
    this.now = options.layout
    this.purse = options.purse
    this.onSave = options.onSave
    this.depth = Math.max(1, options.history ?? 100)
  }

  // ---------- reading ----------

  get layout(): BaseLayoutState {
    return this.now
  }
  get resources(): Readonly<Resources> {
    return this.purse.read()
  }
  get selected(): PlacedPiece | null {
    return pieceById(this.now, this.picked)
  }
  /** The next edit undo would take back, in words, or null. */
  get undoLabel(): string | null {
    return this.done.at(-1)?.label ?? null
  }
  get redoLabel(): string | null {
    return this.undone.at(-1)?.label ?? null
  }

  /** What is in hand, judged against the base and the purse as they are now. */
  get ghost(): Ghost | null {
    const h = this.hand
    if (!h) return null
    const check = checkPlacement(this.now, h.kind, h.x, h.z, h.turn, h.moving)
    const cost = h.moving === null ? PIECES[h.kind].cost : NOTHING
    return { ...h, cost, check, blocked: check.reason ?? this.short(cost) }
  }

  get plotCost(): Readonly<Resources> | null {
    return this.now.plotLevel + 1 < PLOT_HALF.length ? PLOT_COST[this.now.plotLevel + 1] : null
  }

  /** The currency a price is short of, or null. */
  short(cost: Readonly<Resources>): 'gold' | 'essence' | null {
    const have = this.purse.read()
    return cost.gold > have.gold ? 'gold' : cost.essence > have.essence ? 'essence' : null
  }

  serialize(): string {
    return serializeBaseLayout(this.now)
  }

  /** Called after every change, the ghost's and the selection's included. Gives back the way to stop. */
  subscribe(fn: () => void): () => void {
    this.listeners.add(fn)
    return () => void this.listeners.delete(fn)
  }

  /** Tell everyone to look again: the purse was changed from outside. */
  refresh(): void {
    for (const fn of [...this.listeners]) fn()
  }

  // ---------- the piece in hand ----------

  /** Take a new piece in hand, at the free spot nearest (x, z). */
  beginPlace(kind: PieceKind, x = 0, z = 0, turn: Turn = 0): void {
    const { w, d } = footprint(kind, turn)
    const wish = { x: Math.round(x - w / 2), z: Math.round(z - d / 2) }
    const at = nearestFree(this.now, kind, wish.x, wish.z, turn) ?? wish
    this.picked = null
    this.hand = { kind, ...this.held(kind, at.x, at.z, turn), turn, level: 1, moving: null }
    this.refresh()
  }

  /** Lift a standing piece to move or turn it. It stays where it was until confirmed. */
  beginMove(id: number | null = this.picked): boolean {
    const p = pieceById(this.now, id)
    if (!p) return false
    this.picked = p.id
    this.hand = { kind: p.kind, x: p.x, z: p.z, turn: p.turn, level: p.level, moving: p.id }
    this.refresh()
    return true
  }

  /** Bring the ghost's middle to a point given in cells (fractions welcome); it snaps, and stays on the plot. */
  moveGhost(x: number, z: number): void {
    if (!this.hand) return
    const { w, d } = footprint(this.hand.kind, this.hand.turn)
    this.setGhost(Math.round(x - w / 2), Math.round(z - d / 2), this.hand.turn)
  }

  nudgeGhost(dx: number, dz: number): void {
    if (this.hand) this.setGhost(this.hand.x + dx, this.hand.z + dz, this.hand.turn)
  }

  rotateGhost(by = 1): void {
    if (!this.hand) return
    const t = turned(this.hand.kind, this.hand.x, this.hand.z, this.hand.turn, by)
    this.setGhost(t.x, t.z, t.turn)
  }

  private held(kind: PieceKind, x: number, z: number, turn: Turn): { x: number; z: number } {
    const h = PLOT_HALF[this.now.plotLevel]
    const { w, d } = footprint(kind, turn)
    return { x: Math.max(-h, Math.min(h - w, x)), z: Math.max(-h, Math.min(h - d, z)) }
  }

  private setGhost(x: number, z: number, turn: Turn): void {
    if (!this.hand) return
    const at = this.held(this.hand.kind, x, z, turn)
    if (at.x === this.hand.x && at.z === this.hand.z && turn === this.hand.turn) return
    this.hand = { ...this.hand, ...at, turn }
    this.refresh()
  }

  /** Put down what is in hand. A new piece is followed by the next of its kind. */
  confirm(): EditResult {
    const g = this.ghost
    if (!g) return no('nothing')
    if (g.blocked) return no(g.blocked)
    if (g.moving !== null) {
      const p = pieceById(this.now, g.moving)
      this.hand = null
      if (p && (p.x !== g.x || p.z !== g.z || p.turn !== g.turn)) {
        return this.commit(`Move ${PIECES[g.kind].name}`, changePiece(this.now, g.moving, { x: g.x, z: g.z, turn: g.turn }), NOTHING)
      }
      this.refresh()
      return OK
    }
    return this.commit(`Build ${PIECES[g.kind].name}`, addPiece(this.now, g.kind, g.x, g.z, g.turn), g.cost, () => this.nextInHand(g))
  }

  /** After building one: the next of the same kind, or an empty hand when the base may hold no more. */
  private nextInHand(g: Ghost): void {
    const def = PIECES[g.kind]
    this.hand = null
    if (def.limit === 1 || !checkRoom(this.now, g.kind)) return
    const { w, d } = footprint(g.kind, g.turn)
    let wish = { x: g.x + w, z: g.z }
    if (def.runs) {
      // A wall goes on along its own line: on from the last one, else back past the first.
      const step = g.turn % 2 ? { x: 0, z: d } : { x: w, z: 0 }
      const ahead = [{ x: g.x + step.x, z: g.z + step.z }, { x: g.x - step.x, z: g.z - step.z }]
      wish = ahead.find((a) => checkPlacement(this.now, g.kind, a.x, a.z, g.turn).ok) ?? ahead[0]
    }
    const at = nearestFree(this.now, g.kind, wish.x, wish.z, g.turn)
    if (at) this.hand = { kind: g.kind, x: at.x, z: at.z, turn: g.turn, level: 1, moving: null }
  }

  /** Empty the hand; a piece that was being moved stays where it stood, and stays picked. */
  cancel(): void {
    if (!this.hand) return
    this.hand = null
    this.refresh()
  }

  // ---------- standing pieces ----------

  select(id: number | null): void {
    const next = pieceById(this.now, id)?.id ?? null
    if (next === this.picked && !this.hand) return
    this.hand = null
    this.picked = next
    this.refresh()
  }

  /** Turn a standing piece on the spot, if it still fits. */
  rotate(id: number | null = this.picked, by = 1): EditResult {
    const p = pieceById(this.now, id)
    if (!p) return no('nothing')
    const t = turned(p.kind, p.x, p.z, p.turn, by)
    const { reason } = checkPlacement(this.now, p.kind, t.x, t.z, t.turn, p.id)
    if (reason) return no(reason)
    return this.commit(`Turn ${PIECES[p.kind].name}`, changePiece(this.now, p.id, t), NOTHING)
  }

  upgrade(id: number | null = this.picked): EditResult {
    const p = pieceById(this.now, id)
    if (!p) return no('nothing')
    const cost = upgradeCost(p.kind, p.level)
    if (!cost) return no('top-level')
    return this.commit(`Upgrade ${PIECES[p.kind].name}`, changePiece(this.now, p.id, { level: p.level + 1 }), cost)
  }

  remove(id: number | null = this.picked): EditResult {
    const p = pieceById(this.now, id)
    if (!p) return no('nothing')
    return this.commit(`Remove ${PIECES[p.kind].name}`, dropPiece(this.now, p.id), minus(refundFor(p.kind, p.level, p.gift)))
  }

  /** Add a ring of land all round. */
  expandPlot(): EditResult {
    const cost = this.plotCost
    if (!cost) return no('plot-full')
    return this.commit('Expand plot', { ...this.now, plotLevel: this.now.plotLevel + 1 }, cost)
  }

  // ---------- the whole base ----------

  /** Show the base in another faction's style. Nothing moves and nothing is paid; undo does not take it back. */
  setFaction(faction: FactionId, seed = this.now.seed): void {
    if (faction === this.now.faction && seed === this.now.seed) return
    this.now = { ...this.now, faction, seed: seed >>> 0 }
    this.saved()
  }

  /** Put another base in this one's place. What was done to the last one can no longer be taken back. */
  load(layout: BaseLayoutState): void {
    this.now = layout
    this.done = []
    this.undone = []
    this.hand = null
    this.picked = null
    this.refresh()
  }

  // ---------- undo and redo ----------

  undo(): EditResult {
    return this.step(this.done, this.undone, true)
  }

  redo(): EditResult {
    return this.step(this.undone, this.done, false)
  }

  /** The exact price goes back or is asked for again. An edit whose price cannot be met now stays where it is. */
  private step(from: Edit[], to: Edit[], back: boolean): EditResult {
    const e = from.at(-1)
    if (!e) return no('nothing')
    const paid = this.pay(back ? minus(e.paid) : e.paid, `${back ? 'Undo' : 'Redo'}: ${e.label}`)
    if (!paid.ok) return paid
    from.pop()
    to.push(e)
    const { faction, seed } = this.now
    this.now = { ...(back ? e.before : e.after), faction, seed }
    this.hand = null
    this.picked = this.selected?.id ?? null
    this.saved()
    return OK
  }

  /** `cost` may take one currency and give the other back. */
  private pay(cost: Readonly<Resources>, reason: string): EditResult {
    const take = { gold: Math.max(0, cost.gold), essence: Math.max(0, cost.essence) }
    const give = { gold: Math.max(0, -cost.gold), essence: Math.max(0, -cost.essence) }
    const short = this.short(take)
    if (short) return no(short)
    if ((take.gold || take.essence) && !this.purse.spend(take, reason)) return no('purse')
    if (give.gold || give.essence) this.purse.credit(give, reason)
    return OK
  }

  private commit(label: string, after: BaseLayoutState, cost: Readonly<Resources>, then?: () => void): EditResult {
    const paid = this.pay(cost, label)
    if (!paid.ok) return paid
    this.done.push({ label, before: this.now, after, paid: cost })
    if (this.done.length > this.depth) this.done.shift()
    this.undone = []
    this.now = after
    this.picked = this.selected?.id ?? null
    then?.()
    this.saved()
    return OK
  }

  private saved(): void {
    this.onSave?.(this.serialize(), this.now)
    this.refresh()
  }
}

/** Whether the base may hold one more of this kind at all. */
function checkRoom(layout: BaseLayoutState, kind: PieceKind): boolean {
  const { reason } = checkPlacement(layout, kind, 0, 0, asTurn(0))
  return reason !== 'limit' && reason !== 'full'
}

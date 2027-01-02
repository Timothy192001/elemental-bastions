// Which orders the player gives in a base siege, and where each leads. An order counts when it was taken, and only right after
// a press of the player's: battle plans send squads on by themselves too. Nothing of an order is changed.
import { SiegeMatch } from '../../bases/integration/stage3/match.ts'
import { OrdersDrawer } from '../orders-drawer/drawer.ts'
import type { TileId } from '../orders-drawer/rules.ts'
import { signOf, SIGNAL, type SignId } from './rules.ts'

type Lane = 'left' | 'center' | 'right'
const LANES: readonly Lane[] = ['left', 'center', 'right']
/** A press counts this long (s): the order is given in the press itself, or in the next step of the fight. */
const PRESS = 0.12

export interface Call {
  sign: SignId
  /** where it leads on the field; null: to nowhere in particular */
  x: number
  z: number
  aimed: boolean
}

export class Ears {
  /** the call that waits to be signalled */
  call: Call | null = null
  private pressed = 0
  private lane: Lane | 'gate' | null = null
  private given: SignId | null = null
  /** the Volley Fire tile that was pressed while it was ready */
  private volley: HTMLElement | null = null
  private readonly doc: Document
  private readonly match: () => SiegeMatch | null
  private readonly undo: (() => void)[] = []

  constructor(doc: Document, match: () => SiegeMatch | null) {
    this.doc = doc
    this.match = match
    for (const e of ['pointerup', 'click', 'keydown'] as const) doc.addEventListener(e, this.press, true)
    const ears = this
    const p = SiegeMatch.prototype
    const { command, send, setStance } = p
    const { give } = OrdersDrawer.prototype
    const mine = {
      command(this: SiegeMatch, r: Parameters<typeof command>[0]) {
        const res = command.call(this, r)
        if (res.ok && ears.pressed > 0 && this.o.player === 'attacker') {
          const sign = r.command === 'regroup' && toCamp(this) ? 'rally' : signOf(r)
          // "secure the center" is a gathering, but not here
          if (sign) ears.hear(this, ears.lane === 'center' && sign === 'hold' ? 'point' : sign, laneOf(this, r, ears.lane))
        }
        return res
      },
      send(this: SiegeMatch, ...a: Parameters<typeof send>) {
        const no = send.apply(this, a)
        if (!no && ears.pressed > 0 && this.o.player === 'defender') ears.hear(this, 'point', a[1])
        return no
      },
      setStance(this: SiegeMatch, s: Parameters<typeof setStance>[0]) {
        const no = setStance.call(this, s)
        if (!no && ears.pressed > 0 && this.o.player === 'defender') ears.hear(this, s === 'sally' ? 'forward' : 'hold', 'center')
        return no
      },
    }
    Object.assign(p, mine)
    // the holder's tiles: some orders change nothing any more (all are at the gate already), and are given all the same
    const told = (OrdersDrawer.prototype.give = function (this: OrdersDrawer, id: TileId) {
      ears.given = null
      give.call(this, id)
      if (this.isOpen || !this.root.classList.contains('ebod-siege')) return
      const m = ears.match()
      if (m?.o.player === 'defender') ears.tile(m, id)
    })
    this.undo.push(() => {
      if (p.command === mine.command) p.command = command
      if (p.send === mine.send) p.send = send
      if (OrdersDrawer.prototype.give === told) OrdersDrawer.prototype.give = give
      if (p.setStance === mine.setStance) p.setStance = setStance
    })
  }

  private readonly press = (e: Event): void => {
    const at = e.target as Element | null
    const tile = typeof at?.closest === 'function' ? at.closest<HTMLElement>('.ebsg-root button') : null
    if (e.type === 'keydown' ? (e as KeyboardEvent).repeat : !tile) return
    // (a tap is a pointerup and then a click: one press)
    if (this.pressed <= 0) this.given = null
    this.pressed = PRESS
    this.lane = (tile?.dataset.lane as Lane | 'gate' | undefined) ?? null
    if (tile?.dataset.tactic === 'volley' && tile.getAttribute('aria-disabled') !== 'true') this.volley = tile
  }

  /** A tile of the holder's drawer that was taken; a squad that was sent somewhere has been heard by then. */
  private tile(m: SiegeMatch, id: TileId): void {
    if (this.given === 'point') return
    this.given = null
    this.hear(m, id === 'charge' ? 'forward' : id === 'hold' ? 'hold' : 'rally', id === 'charge' ? 'center' : null)
  }

  /** (of several orders out of one press the first is signalled) */
  private hear(m: SiegeMatch, sign: SignId, lane: Lane | null): void {
    if (this.given) return
    this.given = sign
    const call = { sign, x: 0, z: 0, aimed: false }
    if (lane && m.hero) aheadOn(m, lane, call)
    this.call = call
  }

  /** Once a frame. */
  step(dt: number): void {
    if (this.volley) {
      // the tile counts down once the arrows are off
      const off = this.volley.getAttribute('aria-disabled') === 'true'
      if (off || this.pressed <= 0) this.volley = null
      const m = off ? this.match() : null
      if (m) this.hear(m, 'volley', 'center')
    }
    if (this.pressed > 0) this.pressed -= dt
  }

  forget(): void {
    this.call = this.given = this.volley = this.lane = null
    this.pressed = 0
  }

  dispose(): void {
    for (const e of ['pointerup', 'click', 'keydown'] as const) this.doc.removeEventListener(e, this.press, true)
    for (const f of this.undo) f()
    this.forget()
  }
}

/** Retreat is a gathering that may only end in the camp (`clean-hud-orders`): everybody is called back, nobody holds. */
function toCamp(m: SiegeMatch): boolean {
  const { rally } = m.commander.ground
  return m.stage === 'outer' && !!rally?.length && rally.every((id) => m.ground.field.waypoints.some((p) => p.id === id && p.kind === 'muster'))
}

/** The road an order goes down. */
function laneOf(m: SiegeMatch, r: { command: string; lane?: string; target?: string }, pressed: Lane | 'gate' | null): Lane | null {
  if (m.stage === 'inner') return null
  if (r.command === 'flank-left') return 'left'
  if (r.command === 'flank-right') return 'right'
  if (r.command === 'regroup' && pressed !== 'center' || r.command === 'follow-hero') return null
  if (pressed) return pressed === 'gate' ? 'center' : pressed
  if (r.lane) return r.lane as Lane
  const { lanes } = m.ground.field
  for (const id of LANES) if (r.target && lanes[id].goal === r.target) return id
  return 'center'
}

/** `call` leads up the road `lane`, seen from the hero: toward the wall for whoever attacks, away from it for whoever holds it. */
function aheadOn(m: SiegeMatch, lane: Lane, call: Call): void {
  const { line } = m.ground.field.lanes[lane]
  const on = m.o.player === 'attacker' ? 1 : -1
  const z = m.hero!.z + SIGNAL.ahead * on
  // (a road runs from the camp to the wall, z growing)
  let i = 1
  while (i < line.length - 1 && line[i].z < z) i++
  const a = line[i - 1]
  const b = line[i]
  const k = Math.min(1, Math.max(0, (z - a.z) / (b.z - a.z || 1)))
  call.x = a.x + (b.x - a.x) * k
  call.z = z
  call.aimed = true
}

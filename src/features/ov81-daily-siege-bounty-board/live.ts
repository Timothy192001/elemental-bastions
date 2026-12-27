// The bounties at the War Gate in the running game. It owns no bounties: the day's three, their progress and their pay are
// `daily-bounties-quests`' (one save, one payment), and `city-stations` counts every siege for them.
import {
  basePurse, boardViews, createBountyBoard, onBounties, readBounties, untilNextDay, type BountyBoardModal, type BountyBoardProps,
} from '../../bases/city-expansion/daily-bounties-quests/index.ts'
import { getSettings } from '../../game/settings.ts'
import type { KeyGate } from '../city-stations/key-gate.ts'
import { Door, PayLine, addStyles } from './page.ts'
import { tallyOf, type Tally } from './rules.ts'

/** Seconds between two looks at the clock while the button is there: the bounties change at the player's midnight. */
const LOOK = 1

/** Other cards over the gate that have the keys: the tactic, the road in, the saved armies. */
const OVER = '.ebtk,.ebsp,.ebhl-root:not([hidden])'

type MakeBoard = (props: BountyBoardProps) => BountyBoardModal
type Held = Pick<KeyGate, 'collect' | 'hold'>

const tally = (): Tally => tallyOf(boardViews(readBounties()))

export class GateBounties {
  private readonly keys: Held
  private readonly make: MakeBoard
  private readonly unstyle = addStyles()
  private readonly door = new Door(() => this.open())
  // (live lists: looking at them each frame costs nothing)
  private readonly popups = document.getElementsByClassName('ebga-gate') as HTMLCollectionOf<HTMLElement>
  private readonly gates = document.getElementsByClassName('ebwg-root') as HTMLCollectionOf<HTMLElement>
  private readonly maps = document.getElementsByClassName('ebsc-root') as HTMLCollectionOf<HTMLElement>
  private host: HTMLElement | null = null
  private board: BountyBoardModal | null = null
  private pay: PayLine | null = null
  private since = 0
  private midnight = 0
  private readonly unhear: () => void

  constructor(keys: Held, make: MakeBoard = createBountyBoard) {
    this.keys = keys
    this.make = make
    this.unhear = onBounties(() => {
      if (this.host) this.draw()
    })
  }

  /** B, where the button is. While the board is open the keys are its own (`KeyGate`). */
  key(e: KeyboardEvent): boolean {
    if (e.code !== 'KeyB' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || !this.host || document.querySelector(OVER)) return false
    this.open()
    return true
  }

  /** Every frame, seconds. */
  update(dt: number): void {
    const { popups, gates, maps } = this
    const host = popups.length ? popups[0] : gates.length && !gates[0].hidden ? gates[0] : maps.length && !maps[0].hidden ? maps[0] : null
    if (host !== this.host) this.stand(host)
    if (!host || (this.since += dt) < LOOK) return
    this.since = 0
    if (Date.now() >= this.midnight) this.draw()
  }

  /** Another screen: nothing of ours stays open. */
  moved(): void {
    this.board?.close()
  }

  private stand(host: HTMLElement | null): void {
    // (the board stands over its gate, and goes with it)
    this.board?.close()
    this.host = host
    this.since = 0
    if (!host) return this.door.remove()
    this.door.put(host)
    this.draw()
  }

  private draw(): void {
    const now = new Date()
    this.midnight = now.getTime() + untilNextDay(now)
    const t = tally()
    this.door.draw(t)
    this.pay?.draw(t)
  }

  private open(): void {
    if (this.board || !this.host) return
    // (made anew each time, so that it always lies over the gate or the map it was opened from)
    const board = (this.board = this.make({
      purse: basePurse,
      reduceMotion: () => getSettings().reduceMotion,
      onClose: () => {
        this.keys.hold(null)
        this.board = this.pay = null
        board.destroy()
      },
    }))
    const { keys } = this.keys.collect(() => board.open())
    this.keys.hold(keys)
    const all = document.querySelectorAll('.ebdb-board')
    if (all.length) this.pay = new PayLine(all[all.length - 1])
    this.draw()
  }

  dispose(): void {
    this.board?.close()
    this.unhear()
    this.door.remove()
    this.unstyle()
    this.host = null
  }
}

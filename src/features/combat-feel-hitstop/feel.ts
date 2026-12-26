// What the two readers (`duel.ts`, `raid.ts`) tell, and what is made of it: a hold, a word, a flash, the edge.
import * as THREE from 'three'
import type { ElementId } from '../../game/elements.ts'
import { teamHex, type TeamColors } from '../../game/palette.ts'
import { holds } from './meter.ts'
import { HOLD, HoldClock, type HoldKind } from './rules.ts'
import type { Overlay, WordKind } from './overlay.ts'

export interface Spot { x: number; y: number; z: number }

const WHITE = 0xffffff
const GOLD = 0xffd76a

export class Feel {
  readonly clock = new HoldClock()
  /** ms, the browser's own */
  now = 0
  /** how the elements are told apart (settings) */
  colors: TeamColors = 'element'
  camera: THREE.Camera | null = null
  readonly made = { holds: 0, last: '' as HoldKind | '' }
  private readonly at = new THREE.Vector3()
  readonly overlay: Overlay

  constructor(overlay: Overlay) {
    this.overlay = overlay
  }

  /** `own`: seconds the game's own hold still has. */
  hold(kind: HoldKind, own = 0): void {
    if (holds.grant(HOLD[kind]) < HOLD[kind] || !this.clock.ask(kind, own)) return
    this.made.holds++
    this.made.last = kind
  }

  /** Puts `at` on the picture (0-1); false behind the camera or out of it. */
  private see(s: Spot): boolean {
    if (!this.camera) return false
    const p = this.at.set(s.x, s.y, s.z).project(this.camera)
    p.x = p.x * 0.5 + 0.5
    p.y = 0.5 - p.y * 0.5
    return p.z > -1 && p.z < 1 && p.x > 0 && p.x < 1 && p.y > -0.2 && p.y < 1.2
  }

  word(kind: WordKind, text: string, color: number, s: Spot): void {
    if (this.see(s)) this.overlay.word(kind, text, color, this.at.x, this.at.y, this.now)
  }

  damage(amount: number, struck: number, heavy: boolean, s: Spot): void {
    const n = String(Math.round(amount))
    this.word(heavy ? 'heavy' : 'damage', struck > 1 ? `${n} ×${struck}` : n, heavy ? GOLD : WHITE, s)
  }

  row(hits: number, el: ElementId, s: Spot): void {
    this.word('row', `${hits} HITS`, this.tint(el), s)
    if (hits >= 10) this.swell(el, 0.5)
  }

  /** The blow is turned aside at `s` by a fighter of `el`. */
  parry(el: ElementId, mine: boolean, perfect: boolean, s: Spot): void {
    const c = this.tint(el)
    if (this.see(s)) this.overlay.flash(c, this.at.x, this.at.y, this.now)
    if (mine) this.overlay.pulse(c, perfect ? 0.8 : 0.55)
  }

  /** The player is struck by a fighter of `el`; `weight` 1: a blow that staggers. */
  hurt(el: ElementId, weight: number): void {
    this.overlay.hurt(this.tint(el), weight)
  }

  tint(el: ElementId): number {
    return teamHex(el, this.colors)
  }

  /** The player's own element swells at the edge. */
  swell(el: ElementId, k: number): void {
    this.overlay.pulse(this.tint(el), k)
  }

  awakened(on: boolean, el: ElementId): void {
    this.overlay.hold(on, this.tint(el))
  }
}

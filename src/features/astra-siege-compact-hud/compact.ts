// The compact siege HUD laid over the page while a base siege is played. It makes nothing that can be pressed: it marks the
// page (`body.ebsc-on`) so the style sheet can draw the siege's own controls small, keeps the dot on the Orders button in
// the colour of the order that stands, lets the button step back while it is not wanted, and draws the combat buttons
// closer into their corner. It looks at the page a few times a second and writes only what changed; nothing is made in a
// frame.
import { COMPACT, ORDER_IDS, TILE_AT, newIdle, padUnit, sceneOf, standingOf, stepIdle, touchIdle, unitOf, type OrderTile, type Scene } from './rules.ts'

/** What the plugin needs of the game's settings. */
export interface Looks {
  reduceMotion: boolean
  quality: string
}

const BODY_ON = 'ebsc-on'
const BODY_DEFEND = 'ebsc-defend'
const BODY_IDLE = 'ebsc-idle'
const BODY_CALM = 'ebsc-calm'
const BODY_LEAN = 'ebsc-lean'
const NEW = 'ebsc-new'
const ORDER_ATTR = 'data-ebsc-order'
const UNIT = '--ebe-u'
const TITLE = 'Orders (O)'
const WATCHED = { attributes: true, subtree: true, attributeFilter: ['aria-pressed', 'aria-expanded'] }

export class Compact {
  /** which siege is on the screen */
  scene: Scene = 'none'
  /** the order that stands, as the dot shows it */
  standing: OrderTile | '' = ''
  /** the combat buttons' unit written in the siege, px; 0: none written */
  unit = 0
  private readonly doc: Document
  private readonly looks: () => Looks
  private readonly idle = newIdle()
  private hud: HTMLElement | null = null
  private drawer: HTMLElement | null = null
  private opener: HTMLElement | null = null
  private touch: HTMLElement | null = null
  private watch: MutationObserver | null = null
  private wait = 0
  /** a drawer, the squads' view or the order wheel is open */
  private busy = false
  private ringLeft = 0
  private seenOnce = false
  private tileTries = 0
  private wheel: HTMLElement | null = null
  private unitSeen = ''
  private calm = false
  private lean = false
  /** the drawer's tiles by `ORDER_IDS`, so finding the lit one makes no list */
  private readonly tiles: (Element | null)[] = ORDER_IDS.map(() => null)
  private readonly lit = (i: number): boolean => this.tiles[i]?.getAttribute('aria-pressed') === 'true'

  constructor(doc: Document, looks: () => Looks) {
    this.doc = doc
    this.looks = looks
    doc.addEventListener('pointerdown', this.woken, true)
    doc.addEventListener('keydown', this.woken, true)
  }

  /** Every frame. `mode` and `phase` are the game's; `dt` real seconds. */
  update(mode: string, phase: string, dt: number): void {
    if (mode !== 'siege') {
      if (this.scene !== 'none') this.leave()
      return
    }
    if ((this.wait -= dt) <= 0) {
      this.wait = COMPACT.every
      this.look(phase)
    }
    if (this.scene === 'none') return
    if (stepIdle(this.idle, dt, this.busy)) this.body(BODY_IDLE, this.idle.faded)
    if (this.ringLeft > 0 && (this.ringLeft -= dt) <= 0) this.drawer?.classList.remove(NEW)
  }

  /** The game's mode changed: look again at once. */
  poke(): void {
    this.wait = 0
  }

  /** Everything as it was. */
  dispose(): void {
    this.leave()
    this.doc.removeEventListener('pointerdown', this.woken, true)
    this.doc.removeEventListener('keydown', this.woken, true)
  }

  // ---- a few times a second ----

  private look(phase: string): void {
    const hud = this.hud?.isConnected ? this.hud : this.doc.querySelector<HTMLElement>('.ebsg-root')
    this.hud = hud
    const shown = !!hud && !hud.hidden
    const scene = sceneOf('siege', phase, shown, hud && hud.getAttribute('data-side') === 'defend' ? 'defender' : 'attacker')
    if (scene !== this.scene) {
      if (scene === 'none') {
        this.leave()
        return
      }
      this.scene = scene
      this.body(BODY_ON, true)
      this.body(BODY_DEFEND, scene === 'defend')
      touchIdle(this.idle)
      this.body(BODY_IDLE, false)
    }
    if (scene === 'none' || !hud) return
    const { reduceMotion, quality } = this.looks()
    if (reduceMotion !== this.calm) this.body(BODY_CALM, (this.calm = reduceMotion))
    if ((quality === 'low') !== this.lean) this.body(BODY_LEAN, (this.lean = quality === 'low'))
    this.findDrawer(hud)
    this.busy = this.opener?.getAttribute('aria-expanded') === 'true' || hud.classList.contains('ebod-full') || this.wheelOpen(hud)
    this.fitPad()
  }

  /** The Orders button `orders-drawer` puts first in the siege's left column, once it is there (and anew if it is made
   *  anew): its tiles are watched, so the dot follows the order without a look every frame. */
  private findDrawer(hud: HTMLElement): void {
    if (this.drawer?.isConnected && hud.contains(this.drawer)) {
      // (the tray's own orders come a moment after the drawer: looked for a few times, then the drawer has what it has)
      if (this.tileTries > 0) {
        this.tileTries--
        for (let i = 0; i < TILE_AT.length; i++) if (!this.tiles[i]) this.tiles[i] = this.drawer.querySelector(TILE_AT[i])
      }
      return
    }
    this.letDrawerGo()
    const drawer = hud.querySelector<HTMLElement>('.ebod-siege')
    const opener = drawer?.querySelector<HTMLElement>('.ebod-open') ?? null
    if (!drawer || !opener) return
    this.drawer = drawer
    this.opener = opener
    if (!opener.hasAttribute('title')) opener.setAttribute('title', TITLE)
    for (let i = 0; i < TILE_AT.length; i++) this.tiles[i] = drawer.querySelector(TILE_AT[i])
    this.tileTries = COMPACT.tileTries
    if (typeof MutationObserver === 'function') {
      this.watch = new MutationObserver(this.changed)
      this.watch.observe(drawer, WATCHED)
    }
    this.standing = ''
    this.changed()
  }

  private wheelOpen(hud: HTMLElement): boolean {
    const wheel = this.wheel?.isConnected ? this.wheel : hud.querySelector<HTMLElement>('.ebsg-wheel')
    this.wheel = wheel
    return !!wheel && !wheel.hidden
  }

  /** The combat buttons drawn smaller, in their corner: the game writes its unit on the page's body, ours lies on the
   *  touch layer, so it is read again only when the game's changes (a turned phone, the HUD size setting). */
  private fitPad(): void {
    const was = this.touch
    const touch = was?.isConnected ? was : this.doc.getElementById('touch')
    this.touch = touch
    if (!touch) return
    const seen = this.doc.body.style.getPropertyValue(UNIT)
    if (seen === this.unitSeen && touch === was) return
    this.unitSeen = seen
    const unit = padUnit(unitOf(seen))
    this.unit = unit
    if (unit > 0) touch.style.setProperty(UNIT, `${unit.toFixed(3)}px`)
    else touch.style.removeProperty(UNIT)
  }

  // ---- on a change only ----

  /** A tile was lit or the drawer opened or shut. */
  private readonly changed = (): void => {
    const drawer = this.drawer
    if (!drawer) return
    const open = this.opener?.getAttribute('aria-expanded') === 'true'
    if (open) {
      this.busy = true
      this.wake()
    }
    const first = !this.seenOnce
    this.seenOnce = true
    const now = standingOf(this.lit)
    if (now === this.standing) return
    this.standing = now
    if (now) drawer.setAttribute(ORDER_ATTR, now)
    else drawer.removeAttribute(ORDER_ATTR)
    // a new order (not what stood when the drawer was first seen): a ring runs out from the dot, the button comes forward
    if (now && !first) this.ring()
  }

  private ring(): void {
    if (this.calm) return
    this.drawer?.classList.add(NEW)
    this.ringLeft = COMPACT.ring
    this.wake()
  }

  private readonly woken = (): void => {
    if (this.scene !== 'none') this.wake()
  }

  private wake(): void {
    if (touchIdle(this.idle)) this.body(BODY_IDLE, false)
  }

  private body(cls: string, on: boolean): void {
    const list = this.doc.body.classList
    if (list.contains(cls) !== on) list.toggle(cls, on)
  }

  private letDrawerGo(): void {
    this.watch?.disconnect()
    this.watch = null
    if (this.drawer) {
      this.drawer.removeAttribute(ORDER_ATTR)
      this.drawer.classList.remove(NEW)
    }
    if (this.opener?.getAttribute('title') === TITLE) this.opener.removeAttribute('title')
    this.drawer = this.opener = null
    for (let i = 0; i < this.tiles.length; i++) this.tiles[i] = null
    this.standing = ''
    this.seenOnce = false
    this.ringLeft = 0
  }

  private leave(): void {
    this.letDrawerGo()
    for (const cls of [BODY_ON, BODY_DEFEND, BODY_IDLE, BODY_CALM, BODY_LEAN]) this.body(cls, false)
    this.touch?.style.removeProperty(UNIT)
    this.touch = this.hud = this.wheel = null
    this.unit = 0
    this.unitSeen = ''
    this.calm = this.lean = this.busy = false
    this.scene = 'none'
  }
}

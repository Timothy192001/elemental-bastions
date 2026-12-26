// The one thing on the page (`ebhb-`): a line or two when a bundle has landed, gone by itself after a few seconds. It
// takes no taps, and waits for the report of the fight that has the same place (one-player-loop-rewards).
import { FACTION_COLORS, type FactionId } from '../../bases/core/index.ts'

const STAYS = 7

const CSS = `
.ebhb-note{position:fixed;z-index:60;left:50%;top:calc(max(8px,env(safe-area-inset-top)) + 56px);transform:translateX(-50%);box-sizing:border-box;width:max-content;max-width:min(400px,calc(100vw - 24px));padding:8px 16px 9px;
  border:1px solid var(--c);border-radius:12px;background:rgba(20,17,14,.95);color:#f3e6c8;font:400 13px/1.35 "Avenir Next","Segoe UI",sans-serif;text-align:center;pointer-events:none;text-wrap:balance;transition:opacity .4s}
.ebhb-note.gone{opacity:0}
/* (the new player's guide has the same place: it waits these few seconds) */
body:has(.ebhb-note) .ebgd-hint{visibility:hidden}
.ebhb-note b{display:block;font:600 16px/1.2 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebhb-note strong{display:block;margin:3px 0 2px;color:#ffd98a;font-size:14px}
.ebhb-note span{color:#d3c7ac}
`

export interface Words { title: string; gain: string; more: string }

export class Note {
  private readonly style = document.createElement('style')
  private readonly reports = document.getElementsByClassName('ebhr-card')
  private next: { faction: FactionId; words: Words } | null = null
  private card: HTMLElement | null = null
  private left = 0

  constructor() {
    this.style.textContent = CSS
    document.head.append(this.style)
  }

  say(faction: FactionId, words: Words): void {
    this.next = { faction, words }
  }

  /** Every frame of the walk in which nothing lies over it. */
  update(dt: number): void {
    if (this.next && !this.reports.length) this.show()
    if (!this.card) return
    const was = this.left
    this.left -= dt
    if (was >= 0.4 && this.left < 0.4) this.card.classList.add('gone')
    if (this.left <= 0) this.hide()
  }

  private show(): void {
    this.hide()
    const { faction, words } = this.next!
    this.next = null
    const card = (this.card = document.createElement('div'))
    card.className = 'ebhb-note'
    card.setAttribute('role', 'status')
    card.style.setProperty('--c', `#${FACTION_COLORS[faction].accent.toString(16).padStart(6, '0')}`)
    const bottom = document.querySelector('.ebct-root .ebct-top')?.getBoundingClientRect().bottom ?? 0
    if (bottom > 0 && bottom < innerHeight / 2) card.style.top = `${Math.round(bottom + 8)}px`
    for (const [tag, text] of [['b', words.title], ['strong', words.gain], ['span', words.more]]) {
      const e = document.createElement(tag)
      e.textContent = text
      card.append(e)
    }
    document.body.append(card)
    this.left = STAYS
  }

  private hide(): void {
    this.card?.remove()
    this.card = null
  }

  /** Another screen. What was not read yet is in the purse all the same. */
  hush(): void {
    this.next = null
    this.hide()
  }

  dispose(): void {
    this.hush()
    this.style.remove()
  }
}

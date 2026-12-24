// The one small thing on the HUD: style XP as it is earned, and a bounty as it is met. It sits across from the hit
// counter, takes no touches, and is gone in a moment.

import { STYLE, type BountyDef, type StyleId } from './rules.ts'
import { COIN, ensureStyles } from './style.ts'

const SHOW = { style: 1.1, bounty: 2.8 }

export class StylePop {
  private readonly root = document.createElement('div')
  private left = 0
  private sum = 0
  private bounty = false
  private readonly waiting: BountyDef[] = []

  constructor(hud: HTMLElement) {
    ensureStyles()
    this.root.id = 'ebpg-pop'
    this.root.setAttribute('aria-hidden', 'true')
    hud.append(this.root)
  }

  style(id: StyleId): void {
    if (this.bounty) return // (a met bounty is not talked over)
    this.sum = (this.left > 0 ? this.sum : 0) + STYLE[id].xp
    this.show(`<b>+${this.sum} style</b>${STYLE[id].name}`, SHOW.style)
  }

  met(b: BountyDef): void {
    this.waiting.push(b)
  }

  frame(dt: number, live: boolean): void {
    if (this.left > 0 && (this.left -= dt) <= 0) {
      this.root.classList.remove('on')
      this.sum = 0
    }
    if (this.left <= 0) this.bounty = false
    const next = live && !this.bounty ? this.waiting.shift() : undefined
    if (!next) return
    this.show(`<b>Bounty complete</b>${next.text} · ${COIN}${next.coins}`, SHOW.bounty)
    this.bounty = true
    this.root.classList.add('bounty')
  }

  clear(): void {
    this.left = this.sum = this.waiting.length = 0
    this.bounty = false
    this.root.classList.remove('on')
  }

  private show(html: string, time: number): void {
    this.root.innerHTML = html
    this.root.classList.remove('bounty')
    this.root.classList.add('on')
    this.left = time
  }
}

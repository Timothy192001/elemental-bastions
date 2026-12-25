// Two short signs over the foe, while the fight is on: OPEN with a bar that runs out while they are staggered and cannot
// answer, and BLOCKED when a blow met their guard. The numbers, PARRY and COUNTER are the game's and other features' already.
// Made once; a frame in which neither shows touches nothing on the page.
import * as THREE from 'three'
import { getSettings } from '../../game/settings.ts'
import { heightAt } from '../../game/terrain.ts'
import type { FeatureContext } from '../types.ts'
import { Opening, type DuelNow } from './rules.ts'

const SIGN = {
  /** m over the feet */
  head: 2.35,
  /** how long BLOCKED stays (s), and how often the guards are asked after (s) */
  blocked: 0.6,
  ask: 0.1,
}

/** Where a sign may stand, as shares of the picture: clear of the bars above and the buttons below. */
export function signBox(w: number, h: number): { x0: number; x1: number; y0: number; y1: number } {
  const [x0, x1, y0, y1] = h > w ? [0.2, 0.8, 0.24, 0.5] : h <= 480 ? [0.3, 0.62, 0.3, 0.6] : [0.2, 0.8, 0.18, 0.7]
  return { x0: w * x0, x1: w * x1, y0: h * y0, y1: h * y1 }
}

export class Signs {
  private readonly open: HTMLElement
  private readonly bar: HTMLElement
  private readonly guard: HTMLElement
  private readonly opening = new Opening()
  private readonly at = new THREE.Vector3()
  private blocks = -1
  private ask = 0
  private guardT = 0

  constructor(hud: HTMLElement) {
    this.open = document.createElement('div')
    this.open.className = 'ebdw-sign'
    this.open.textContent = 'OPEN'
    this.bar = document.createElement('i')
    this.open.append(this.bar)
    this.guard = document.createElement('div')
    this.guard.className = 'ebdw-sign guard'
    this.guard.textContent = 'BLOCKED'
    for (const e of [this.open, this.guard]) e.setAttribute('aria-hidden', 'true')
    hud.append(this.open, this.guard)
  }

  update(ctx: FeatureContext, d: DuelNow, dt: number): void {
    const { foe } = d
    const on = d.active && d.phase === 'fight' && !d.standoff && ctx.phase === 'play' && !!foe?.alive && getSettings().damageNumbers
    if (!on) return this.hide()
    if (ctx.paused) return
    const left = this.opening.step(ctx.hook<{ stunT: number } | null>('unit', foe.id)?.stunT ?? 0, true)
    this.guardT = Math.max(0, this.guardT - dt)
    if ((this.ask -= dt) <= 0) {
      this.ask = SIGN.ask
      const { blocks } = ctx.hook<{ blocks: number }>('botSkill')
      if (this.blocks >= 0 && blocks > this.blocks) this.guardT = SIGN.blocked
      this.blocks = blocks
    }
    // (one at a time: an opening says more than a guard)
    const what = left > 0 ? this.open : this.guardT > 0 ? this.guard : null
    this.show(this.open, what === this.open)
    this.show(this.guard, what === this.guard)
    if (!what) return
    if (what === this.open) this.bar.style.transform = `scaleX(${left.toFixed(3)})`
    this.at.set(foe.x, heightAt(foe.x, foe.z) + SIGN.head, foe.z).project(ctx.camera)
    const { innerWidth: w, innerHeight: h } = window
    const box = signBox(w, h)
    // (behind the camera there is nothing to point at)
    if (this.at.z > 1) return this.show(what, false)
    const x = Math.min(box.x1, Math.max(box.x0, (this.at.x * 0.5 + 0.5) * w))
    const y = Math.min(box.y1, Math.max(box.y0, (0.5 - this.at.y * 0.5) * h))
    what.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`
  }

  private show(e: HTMLElement, on: boolean): void {
    if (e.classList.contains('on') !== on) e.classList.toggle('on', on)
  }

  hide(): void {
    this.show(this.open, false)
    this.show(this.guard, false)
    this.opening.step(0, false)
    this.blocks = -1
    this.guardT = 0
  }

  dispose(): void {
    this.open.remove()
    this.guard.remove()
  }
}

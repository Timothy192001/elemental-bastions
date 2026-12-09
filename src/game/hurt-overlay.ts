// The player's damage graphics (MASTER_PLAN 8.4), drawn as page layers over the game (no extra 3D
// work, so phones pay almost nothing): the red edge flash (#hurt), red arcs on the side a hit came from,
// the low-health heartbeat edge, the health bar's lost chunk and its shake. Rules in hurt.ts.
import {
  HURT,
  arcAlpha,
  beatPeriod,
  flashFor,
  heartbeat,
  hurtTier,
  lowLevel,
  stepChip,
} from './hurt.ts'

type Arc = { el: HTMLDivElement; t: number; k: number }

const CSS = `
.ebh-arcs { position: fixed; inset: 0; pointer-events: none; overflow: hidden; }
.ebh-arc {
  position: absolute; left: 50%; top: 50%;
  width: min(86vh, 70vw); aspect-ratio: 1; border-radius: 50%;
  opacity: 0; will-change: transform, opacity;
  background: conic-gradient(from -24deg, rgba(255, 70, 40, 0) 0deg, rgba(235, 45, 25, 0.95) 24deg, rgba(255, 70, 40, 0) 48deg, rgba(0, 0, 0, 0) 49deg);
  -webkit-mask: radial-gradient(circle closest-side, transparent 80%, #000 84%, #000 92%, transparent 99%);
  mask: radial-gradient(circle closest-side, transparent 80%, #000 84%, #000 92%, transparent 99%);
}
.ebh-low {
  position: fixed; inset: 0; pointer-events: none; opacity: 0;
  background: radial-gradient(ellipse at center, transparent 34%, rgba(120, 8, 4, 0.55) 70%, rgba(80, 0, 0, 0.95) 100%);
}
#hpchip {
  position: absolute; left: 0; top: 0; bottom: 0; width: 100%;
  background: #f4e2c4;
}
.vigor .bar #hpfill { position: relative; }
.vigor.ebh-low-hp .bar #hpfill { background: #c8402c; }
.vigor.ebh-shake { animation: ebh-shake 0.35s linear; }
@keyframes ebh-shake {
  0% { transform: translate(0, 0); } 15% { transform: translate(-4px, 1px); } 30% { transform: translate(4px, -1px); }
  45% { transform: translate(-3px, 0); } 60% { transform: translate(2px, 1px); } 80% { transform: translate(-1px, 0); }
  100% { transform: translate(0, 0); }
}
@media (prefers-reduced-motion: reduce) { .vigor.ebh-shake { animation: none; } }
`

export class HurtOverlay {
  private flashV = 0
  private arcs: Arc[] = []
  private next = 0
  private lowEl: HTMLDivElement
  private chipEl: HTMLElement | null
  private vigor: HTMLElement | null
  private chip = 1
  private sinceHit = 99
  private beat = 0
  private lowV = 0
  private shakeT = 0
  private shown = { flash: 0, low: 0, chip: 1, arcs: 0 }

  constructor(
    private flashEl: HTMLElement,
    private drain: (share: number) => void,
  ) {
    const style = document.createElement('style')
    style.textContent = CSS
    document.head.appendChild(style)
    const box = document.createElement('div')
    box.className = 'ebh-arcs'
    for (let i = 0; i < HURT.arc.max; i++) {
      const el = document.createElement('div')
      el.className = 'ebh-arc'
      box.appendChild(el)
      this.arcs.push({ el, t: 99, k: 0 })
    }
    this.lowEl = document.createElement('div')
    this.lowEl.className = 'ebh-low'
    flashEl.after(this.lowEl, box)
    this.chipEl = document.getElementById('hpchip')
    this.vigor = this.chipEl?.closest('.vigor') ?? null
  }

  /** A clean hit on the player of this weight, from this screen angle (degrees clockwise from up). */
  hit(weight: number, angle: number | null, hpShareBefore: number): void {
    const tier = hurtTier(weight)
    this.flashV = flashFor(tier, this.flashV)
    this.chip = Math.max(this.chip, hpShareBefore)
    this.sinceHit = 0
    if (tier === 'heavy') {
      this.shakeT = HURT.chip.shake
      if (this.vigor) {
        this.vigor.classList.remove('ebh-shake')
        void this.vigor.offsetWidth
        this.vigor.classList.add('ebh-shake')
      }
    }
    if (angle === null) return
    const a = this.arcs[this.next]
    this.next = (this.next + 1) % this.arcs.length
    a.t = 0
    a.k = tier === 'heavy' ? HURT.arc.heavy : HURT.arc.light
    a.el.style.transform = `translate(-50%, -50%) rotate(${angle.toFixed(1)}deg)`
  }

  /** Damage with no direction (lava): just the edge flash, at least `level`. */
  touch(level: number): void {
    this.flashV = Math.max(this.flashV, level)
  }

  /** Every frame (real time): fades, the heartbeat, the bar chunk. `hpShare` is health / max health. */
  update(dt: number, hpShare: number, alive: boolean): void {
    this.flashV = Math.max(0, this.flashV - dt * HURT.flash.fade)
    this.sinceHit += dt
    this.shakeT = Math.max(0, this.shakeT - dt)
    const flash = +this.flashV.toFixed(3)
    if (flash !== this.shown.flash) {
      this.flashEl.style.opacity = String(flash)
      this.shown.flash = flash
    }
    let live = 0
    for (const a of this.arcs) {
      if (a.t >= HURT.arc.life) continue
      a.t += dt
      a.el.style.opacity = arcAlpha(a.t, a.k).toFixed(3)
      live++
    }
    this.shown.arcs = live
    // low health: a heartbeat on the screen edge, and the world loses colour
    const target = alive ? lowLevel(hpShare) : 0
    this.lowV += (target - this.lowV) * Math.min(1, dt * 3)
    if (this.lowV > 0.005) {
      this.beat = (this.beat + dt / beatPeriod(this.lowV)) % 1
      const op = this.lowV * HURT.low.edge * (0.55 + 0.45 * heartbeat(this.beat))
      this.lowEl.style.opacity = op.toFixed(3)
      this.shown.low = op
    } else if (this.shown.low !== 0) {
      this.lowEl.style.opacity = '0'
      this.shown.low = 0
      this.beat = 0
    }
    this.drain(this.lowV * HURT.low.desat)
    this.vigor?.classList.toggle('ebh-low-hp', target > 0.5)
    // the health bar's lost chunk waits, then drains
    this.chip = stepChip(this.chip, Math.max(0, hpShare), this.sinceHit, dt)
    const c = +this.chip.toFixed(3)
    if (this.chipEl && c !== this.shown.chip) {
      this.chipEl.style.width = `${(c * 100).toFixed(1)}%`
      this.shown.chip = c
    }
  }

  /** New match / back to the menu: everything off. */
  clear(hpShare = 1): void {
    this.flashV = 0
    this.lowV = 0
    this.chip = hpShare
    this.sinceHit = 99
    for (const a of this.arcs) {
      a.t = 99
      a.el.style.opacity = '0'
    }
    this.lowEl.style.opacity = '0'
    this.flashEl.style.opacity = '0'
    this.shown = { flash: 0, low: 0, chip: -1, arcs: 0 }
    this.drain(0)
    this.vigor?.classList.remove('ebh-low-hp', 'ebh-shake')
  }

  info() {
    return { flash: this.shown.flash, arcs: this.shown.arcs, low: +this.shown.low.toFixed(3), chip: this.chip, shaking: this.shakeT > 0 }
  }
}

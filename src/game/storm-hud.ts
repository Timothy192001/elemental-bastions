// Harmony Storm HUD (MASTER_PLAN 9.6): the Storm meter in the vitals panel (filled by kills), its glow
// when full, the storm's time draining while it lasts, and on a phone a round Storm button over the
// pad (shown when the storm is ready or running: tap to call it, tap again to land). `ebz-` CSS.

const CSS = `
#ebz-row { display: none; }
#ebz-row.on { display: grid; }
#ebz-row .bar { position: relative; overflow: hidden; }
#ebz-fill { height: 100%; width: 0; background: linear-gradient(90deg, #e8f4ff, #ff7a3c, #8dff78, #4fb4ff); transition: width 0.2s linear; }
#ebz-row.full #ebz-name { color: #fff3c4; text-shadow: 0 0 8px rgba(255, 220, 140, 0.9); }
#ebz-row.full .bar { box-shadow: 0 0 10px rgba(255, 230, 160, 0.85); animation: ebz-glow 1.1s ease-in-out infinite; }
#ebz-row.live .bar { box-shadow: 0 0 12px rgba(180, 220, 255, 0.9); }
@keyframes ebz-glow { 50% { box-shadow: 0 0 18px rgba(255, 200, 120, 1); } }
#ebz-btn { position: absolute; display: none; pointer-events: auto; touch-action: none; width: 74px; height: 74px; border-radius: 50%;
  right: max(236px, calc(env(safe-area-inset-right) + 224px)); bottom: max(20px, env(safe-area-inset-bottom));
  border: 3px solid transparent; color: #fff8e6; font: 700 14px/1 system-ui, sans-serif; letter-spacing: 0.04em;
  background: radial-gradient(circle at 50% 45%, rgba(40, 34, 60, 0.92) 55%, rgba(20, 16, 30, 0.9)) padding-box,
    conic-gradient(#e8f4ff, #ff7a3c, #8dff78, #4fb4ff, #e8f4ff) border-box;
  box-shadow: 0 0 16px rgba(255, 220, 150, 0.7); animation: ebz-pulse 1.2s ease-in-out infinite; }
#ebz-btn.on { display: block; }
#ebz-btn.live { animation: none; box-shadow: 0 0 18px rgba(170, 215, 255, 0.9); }
#ebz-btn:active { transform: scale(0.94); }
@keyframes ebz-pulse { 50% { box-shadow: 0 0 28px rgba(255, 200, 120, 1); } }
@media (max-height: 500px) { #vitals:has(#ebz-row.on) #trait { display: none; } }
body:not(.eb-simple) #ebz-btn { right: max(12px, env(safe-area-inset-right)); bottom: 168px; width: 64px; height: 64px; }
/* in the storm (9.7 phone check): no move swaps, so no swipe arrows; Jump only climbs */
body.ebz-storm #btn-art::before, body.ebz-storm #btn-art::after, body.ebz-storm #btn-art2::before, body.ebz-storm #btn-art2::after,
body.ebz-storm #btn-jump::after { content: none !important; }
body.ebz-storm.eb-simple #btn-jump::before { content: 'Hold to climb'; }
`

export interface StormHudView {
  /** The Harmonist is being played (else everything hides). */
  on: boolean
  meter: number
  /** In the storm: share of its time left (0..1), or -1 when not in it. */
  left: number
}

export class StormHud {
  private row: HTMLDivElement | null = null
  private fill: HTMLElement | null = null
  private name: HTMLElement | null = null
  private btn: HTMLButtonElement | null = null
  private last = ''

  constructor(private readonly onPress: () => void) {
    if (!document.getElementById('ebz-css')) {
      const style = document.createElement('style')
      style.id = 'ebz-css'
      style.textContent = CSS
      document.head.appendChild(style)
    }
    const vitals = document.getElementById('vitals')
    const trait = document.getElementById('trait')
    if (vitals) {
      this.row = document.createElement('div')
      this.row.id = 'ebz-row'
      this.row.className = 'art'
      this.row.innerHTML = '<span id="ebz-name">Storm</span><div class="bar"><div id="ebz-fill"></div></div>'
      vitals.insertBefore(this.row, trait)
      this.fill = this.row.querySelector('#ebz-fill')
      this.name = this.row.querySelector('#ebz-name')
    }
    const touch = document.getElementById('touch')
    if (touch) {
      this.btn = document.createElement('button')
      this.btn.type = 'button'
      this.btn.id = 'ebz-btn'
      this.btn.textContent = 'Storm'
      this.btn.setAttribute('aria-label', 'Harmony Storm')
      this.btn.addEventListener('pointerdown', (e) => {
        e.preventDefault()
        e.stopPropagation()
        this.onPress()
      })
      touch.appendChild(this.btn)
    }
  }

  update(v: StormHudView): void {
    const live = v.left >= 0
    const full = !live && v.meter >= 1
    const share = live ? v.left : v.meter
    const label = !v.on ? '' : full ? 'Storm ready' : 'Storm'
    const key = `${v.on}|${live}|${full}|${Math.round(share * 200)}|${label}`
    if (key === this.last) return
    this.last = key
    if (this.row) {
      this.row.classList.toggle('on', v.on)
      this.row.classList.toggle('full', full)
      this.row.classList.toggle('live', live)
    }
    if (this.fill) this.fill.style.width = `${(Math.max(0, Math.min(1, share)) * 100).toFixed(1)}%`
    if (this.name) this.name.textContent = label
    if (this.btn) {
      this.btn.classList.toggle('on', v.on && (full || live))
      this.btn.classList.toggle('live', live)
      this.btn.textContent = live ? 'Land' : 'Storm'
    }
  }
}

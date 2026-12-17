// The Trial's black bars and the round intro's names (trial-cine.ts). Page layers, `ebc-` CSS injected.
// The bars sit under the HUD and the touch controls (z-index 2), so nothing they cover stops working.

const CSS = `
.ebc-bar { position: fixed; left: 0; right: 0; height: 10.5vh; background: #000; z-index: 2; pointer-events: none;
  transform: scaleY(0); will-change: transform; display: none; }
.ebc-top { top: 0; transform-origin: top; }
.ebc-bot { bottom: 0; transform-origin: bottom; }
.ebc-names { position: fixed; left: 0; right: 0; bottom: calc(10.5vh + 2.2vh); z-index: 2; pointer-events: none;
  display: flex; justify-content: space-between; padding: 0 max(7vw, env(safe-area-inset-left)) 0 max(7vw, env(safe-area-inset-right));
  font-family: inherit; color: #f4efe6; opacity: 0; transition: opacity 0.35s ease; text-shadow: 0 2px 10px rgba(0,0,0,0.85); }
.ebc-name { display: flex; flex-direction: column; gap: 0.2em; }
.ebc-name b { font-size: clamp(20px, 4.2vh, 34px); letter-spacing: 0.32em; font-weight: 600; text-transform: uppercase; }
.ebc-name i { font-style: normal; font-size: clamp(10px, 1.8vh, 14px); letter-spacing: 0.4em; text-transform: uppercase; opacity: 0.8; }
.ebc-name::after { content: ''; height: 2px; width: 3.2em; background: var(--ebc-col, #c9a45c); margin-top: 0.35em; }
.ebc-foe { text-align: right; align-items: flex-end; }
`

export interface BarName {
  name: string
  line: string
  color: string
}

export class TrialBars {
  private top: HTMLDivElement
  private bot: HTMLDivElement
  private names: HTMLDivElement
  private shown = -1
  private namesOn = false

  constructor() {
    if (!document.getElementById('ebc-css')) {
      const st = document.createElement('style')
      st.id = 'ebc-css'
      st.textContent = CSS
      document.head.appendChild(st)
    }
    const mk = (cls: string): HTMLDivElement => {
      const d = document.createElement('div')
      d.className = cls
      d.setAttribute('aria-hidden', 'true')
      document.body.appendChild(d)
      return d
    }
    this.top = mk('ebc-bar ebc-top')
    this.bot = mk('ebc-bar ebc-bot')
    this.names = mk('ebc-names')
  }

  /** Bars at `k` (0..1 of full height); hidden outright at 0. */
  set(k: number): void {
    const v = Math.round(Math.min(1, Math.max(0, k)) * 1000) / 1000
    if (v === this.shown) return
    this.shown = v
    const on = v > 0
    for (const b of [this.top, this.bot]) {
      b.style.display = on ? 'block' : 'none'
      b.style.transform = `scaleY(${v})`
    }
  }

  /** The two names over the bottom bar (the round intro), or none. */
  showNames(pair: [BarName, BarName] | null): void {
    if (!pair) {
      if (this.namesOn) this.names.style.opacity = '0'
      this.namesOn = false
      return
    }
    if (this.namesOn) return
    this.namesOn = true
    const card = (n: BarName, cls: string): string => `<div class="ebc-name ${cls}" style="--ebc-col:${n.color}"><b>${esc(n.name)}</b><i>${esc(n.line)}</i></div>`
    this.names.innerHTML = card(pair[0], 'ebc-you') + card(pair[1], 'ebc-foe')
    this.names.style.opacity = '1'
  }

  info(): { bars: number; names: boolean } {
    return { bars: Math.max(0, this.shown), names: this.namesOn }
  }
}

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

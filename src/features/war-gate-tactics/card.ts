// The one question before a battle (`ebtk-` CSS): three tactics side by side, one tap each. It lies over the War Gate, is
// taken off the page with the answer and leaves nothing behind.
import { RAID_WAVES, TACTICS, TACTIC_INFO, type Side, type Tactic } from './rules.ts'

const CSS = `
.ebtk{position:fixed;inset:0;z-index:41;display:grid;place-items:center;overflow:auto;overscroll-behavior:contain;box-sizing:border-box;color:#f7f1e3;font:500 14px/1.35 system-ui,-apple-system,"Segoe UI",sans-serif;user-select:none;-webkit-user-select:none;background:rgba(8,9,12,.72);
  padding:max(10px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) max(10px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left))}
.ebtk *{box-sizing:border-box}
.ebtk-card{width:min(760px,100%);padding:16px;border-radius:18px;background:#111217;border:1px solid rgba(243,230,200,.28);box-shadow:0 18px 60px rgba(0,0,0,.55);animation:ebtk-in .16s ease-out}
.ebtk-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0 0 12px}
.ebtk h2{margin:0;font:600 23px/1.1 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;text-wrap:balance}
.ebtk h2 small{display:block;margin-top:4px;font:500 13px/1.3 system-ui,-apple-system,"Segoe UI",sans-serif;color:#d9d2c0}
.ebtk button{font:inherit;color:inherit;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;min-height:44px;border-radius:12px}
.ebtk button:focus-visible{outline:2px solid #fff;outline-offset:2px}
.ebtk-back{flex:none;min-width:64px;padding:0 14px;border:1px solid rgba(255,255,255,.26);background:transparent}
.ebtk-three{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.ebtk .ebtk-way{position:relative;display:flex;flex-direction:column;align-items:stretch;gap:4px;padding:10px 12px 12px;text-align:left;border:1px solid color-mix(in srgb,var(--w) 60%,transparent);background:linear-gradient(170deg,color-mix(in srgb,var(--w) 30%,#15161b),#15161b 72%)}
.ebtk-way svg{display:block;width:100%;height:92px;color:var(--w)}
.ebtk-way b{font-size:18px;line-height:1.15}
.ebtk-way span{font-size:13px;line-height:1.3;color:#e2dbc9}
.ebtk-way[aria-current]{border-color:var(--w);box-shadow:inset 0 0 0 1px var(--w)}
.ebtk-way:active{background:color-mix(in srgb,var(--w) 34%,#15161b)}
.ebtk-way kbd{position:absolute;top:8px;right:10px;font:700 12px/1 system-ui;color:#d9d2c0}
@media (hover:hover){.ebtk-way:hover{border-color:#fff}}
@media (pointer:coarse){.ebtk-way kbd{display:none}}
@media (max-height:480px){.ebtk-card{padding:12px 14px}.ebtk-head{margin-bottom:10px}.ebtk-way svg{height:84px}}
@media (max-width:560px){.ebtk-three{grid-template-columns:minmax(0,1fr);gap:10px}.ebtk .ebtk-way{display:grid;grid-template-columns:104px minmax(0,1fr);grid-template-rows:auto auto;align-content:center;column-gap:14px;row-gap:3px;min-height:96px;padding:10px 12px}.ebtk-way svg{grid-row:1/3;height:76px}.ebtk-way b{align-self:end}}
@keyframes ebtk-in{from{opacity:0;transform:translateY(8px)}}
@media (prefers-reduced-motion:reduce){.ebtk-card{animation:none}}
`

/** Soldiers from above, the wall at the top of an attack and at the foot of a defense. `x`, `y`: 0-120, 0-92. */
const men = (spots: readonly (readonly [number, number])[]): string => spots.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.4" fill="currentColor"/>`).join('')
const way = (d: string): string => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`
const WALL = (y: number): string => `<path d="M8 ${y}h40M72 ${y}h40" stroke="#a79c88" stroke-width="7"/><path d="M50 ${y}h20" stroke="#6f6758" stroke-width="4"/>`
const DRAWN: Readonly<Record<Side, Readonly<Record<Tactic, string>>>> = {
  attack: {
    charge: WALL(12) + men([[60, 52], [51, 60], [69, 60], [42, 68], [60, 68], [78, 68], [33, 76], [51, 76], [69, 76], [87, 76]]) + way('M60 42V24m-6 6 6-7 6 7'),
    hold: WALL(12) + way('M40 47h40') + men([[43, 56], [54, 56], [66, 56], [77, 56], [43, 67], [54, 67], [66, 67], [77, 67], [43, 78], [54, 78], [66, 78], [77, 78]]) + way('M60 38V26m-5 5 5-6 5 6'),
    flank: WALL(12) + men([[14, 62], [24, 62], [14, 72], [24, 72], [19, 82], [96, 62], [106, 62], [96, 72], [106, 72], [101, 82]]) + way('M18 52C14 36 20 28 30 23m-8-1 9 0-2 8') + way('M102 52c4-16-2-24-12-29m8-1-9 0 2 8'),
  },
  defend: {
    charge: WALL(80) + men([[60, 34], [51, 42], [69, 42], [42, 50], [60, 50], [78, 50], [51, 60], [69, 60]]) + way('M60 25V9m-6 6 6-7 6 7'),
    hold: WALL(62) + men([[14, 76], [25, 76], [36, 76], [47, 76], [73, 76], [84, 76], [95, 76], [106, 76]]) + way('M22 54 34 30M46 54l6-26M74 54l-6-26M98 54 86 30'),
    flank: WALL(80) + men([[12, 30], [22, 30], [12, 40], [22, 40], [98, 30], [108, 30], [98, 40], [108, 40], [30, 68], [44, 68], [76, 68], [90, 68]]) + way('M31 36h17m-6-6 7 6-7 6') + way('M89 36H72m6-6-7 6 7 6'),
  },
}

/** A tap that was still meant for the button before it (s). */
const EARLY = 220

export class TacticCard {
  private readonly root = document.createElement('div')
  private readonly style = document.createElement('style')
  private readonly was = document.activeElement
  private readonly since = performance.now()
  private readonly done: (t: Tactic | null) => void
  private over = false

  /** `last`: the tactic of the time before. `done` hears the answer once; null: back. */
  constructor(side: Side, last: Tactic | null, done: (t: Tactic | null) => void) {
    this.done = done
    this.style.textContent = CSS
    document.head.append(this.style)
    const { root } = this
    root.className = 'ebtk'
    root.setAttribute('role', 'dialog')
    root.setAttribute('aria-modal', 'true')
    root.setAttribute('aria-labelledby', 'ebtk-title')
    root.innerHTML = `<div class="ebtk-card"><div class="ebtk-head"><h2 id="ebtk-title">${side === 'attack' ? 'Attack' : 'Defend'}: pick a tactic<small>${RAID_WAVES.waves} waves. You can give new orders at any time.</small></h2><button type="button" class="ebtk-back" data-tactic="">Back</button></div>
      <div class="ebtk-three">${TACTICS.map((t, i) => {
        const { name, colour, does } = TACTIC_INFO[t]
        return `<button type="button" class="ebtk-way" data-tactic="${t}" style="--w:${colour}"${t === last ? ' aria-current="true"' : ''}><svg viewBox="0 0 120 92" aria-hidden="true">${DRAWN[side][t]}</svg><b>${name}</b><span>${does[side]}</span><kbd aria-hidden="true">${i + 1}</kbd></button>`
      }).join('')}</div></div>`
    root.addEventListener('click', (e) => {
      if (performance.now() - this.since < EARLY) return
      const b = (e.target as Element).closest<HTMLElement>('[data-tactic]')
      if (b) this.end((b.dataset.tactic || null) as Tactic | null)
    })
    // nothing done here reaches what lies under it
    for (const t of ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mouseup', 'click', 'touchstart', 'touchmove', 'touchend', 'wheel', 'contextmenu'] as const) root.addEventListener(t, (e) => e.stopPropagation(), { passive: true })
    if (document.pointerLockElement) document.exitPointerLock()
    document.body.append(root)
    root.querySelector<HTMLElement>(`[data-tactic="${last ?? TACTICS[0]}"]`)!.focus({ preventScroll: true })
  }

  /** Every key is the card's while it is up. */
  key(e: KeyboardEvent): void {
    e.stopImmediatePropagation()
    if (e.ctrlKey || e.metaKey || e.altKey) return
    const all = [...this.root.querySelectorAll<HTMLElement>('button')]
    // (one still held down from the button before must not choose)
    if (e.key === 'Enter' || e.key === ' ') return void (e.repeat && e.preventDefault())
    const i = all.indexOf(document.activeElement as HTMLElement)
    const step = e.key === 'Tab' ? (e.shiftKey ? -1 : 1) : /^Arrow(Right|Down)$/.test(e.key) ? 1 : /^Arrow(Left|Up)$/.test(e.key) ? -1 : 0
    const pick = TACTICS[Number(e.key) - 1]
    if (step) all[(i + step + all.length) % all.length].focus()
    else if (e.key === 'Escape') this.end(null)
    else if (pick && !e.repeat) this.end(pick)
    else return
    e.preventDefault()
  }

  private end(t: Tactic | null): void {
    if (this.over) return
    this.dispose()
    this.done(t)
  }

  dispose(): void {
    if (this.over) return
    this.over = true
    this.root.remove()
    this.style.remove()
    if (this.was instanceof HTMLElement && this.was.isConnected) this.was.focus({ preventScroll: true })
  }
}

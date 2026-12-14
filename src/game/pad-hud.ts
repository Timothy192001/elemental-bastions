// What the controller does, on screen (Tim 14 Dec: "on the PS5 controller I don't know what maps to what").
// While a controller is in use in a match: a strip bottom right with the attack move on Triangle / Y and the skill
// on D-pad up, with the D-pad arrows that change them; it lights up when a move changes. On the pause screen: the
// whole controller card (gamepad.ts padCard) in the controller's own button names (PlayStation shapes or Xbox).
import { PAD_NAMES, padCard, padStyle, type PadStyle } from './gamepad.ts'

const CSS = `
#ebo-strip{position:fixed;right:calc(14px + env(safe-area-inset-right));bottom:calc(14px + env(safe-area-inset-bottom));z-index:6;display:none;
  flex-direction:column;gap:6px;pointer-events:none;font:600 13px/1.2 system-ui,sans-serif;color:#f3e7c8;text-shadow:0 1px 2px #000}
body[data-state='play'].ebo-pad #ebo-strip{display:flex}
.ebo-row{display:flex;align-items:center;gap:8px;background:rgba(18,13,8,.62);border:1px solid rgba(214,180,106,.35);border-radius:12px;padding:5px 10px 5px 6px;transition:transform .18s,border-color .18s,background .18s}
.ebo-row.flash{transform:scale(1.08);border-color:#ffd76a;background:rgba(60,42,14,.8)}
.ebo-key{min-width:24px;height:24px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font:700 14px/1 system-ui,sans-serif;background:#1b140c;border:1.5px solid #c9a24a;color:#ffe9a8}
.ebo-key.sq{border-radius:6px;min-width:22px;height:22px;font-size:12px}
.ebo-name{min-width:96px}
.ebo-arrows{opacity:.8;font-size:12px;letter-spacing:2px}
#ebo-card{margin:10px auto 0;max-width:780px;display:none;grid-template-columns:auto 1fr auto 1fr;gap:3px 10px;text-align:left;font:500 13px/1.3 system-ui,sans-serif;color:#eadfc4;
  background:rgba(14,10,6,.55);border:1px solid rgba(214,180,106,.3);border-radius:12px;padding:10px 14px}
body.ebo-pad #ebo-card{display:grid}
@media (max-height:500px){body.ebo-pad #ebf-pause{grid-auto-flow:column;place-content:center;gap:10px}body.ebo-pad .ebf-sheet{width:min(400px,100%)}#ebo-card{margin:0;max-width:340px;grid-template-columns:auto 1fr;padding:6px 10px;gap:1px 8px;font-size:11px}#ebo-card h4{grid-column:1/3;font-size:11px;margin-bottom:2px}}
#ebo-card b{color:#ffd76a;font-weight:700;white-space:nowrap;text-align:right}
#ebo-card h4{grid-column:1/5;margin:0 0 4px;font:700 13px/1.2 system-ui,sans-serif;color:#f6e2a6;text-align:center;letter-spacing:.05em}
`

export interface PadHud {
  /** every frame: is a controller in use, its name, the moves on its two element buttons */
  update(active: boolean, padName: string, attack: string, skill: string): void
}

export function initPadHud(pauseEl: HTMLElement | null): PadHud {
  if (!document.getElementById('ebo-css')) {
    const st = document.createElement('style')
    st.id = 'ebo-css'
    st.textContent = CSS
    document.head.append(st)
  }
  const strip = document.createElement('div')
  strip.id = 'ebo-strip'
  strip.innerHTML = `<div class="ebo-row" id="ebo-att"><span class="ebo-key">△</span><span class="ebo-name"></span><span class="ebo-arrows">← →</span></div>
<div class="ebo-row" id="ebo-sk"><span class="ebo-key sq">↑</span><span class="ebo-name"></span><span class="ebo-arrows">↓</span></div>`
  document.body.append(strip)
  const card = document.createElement('div')
  card.id = 'ebo-card'
  pauseEl?.append(card)
  const att = strip.querySelector<HTMLElement>('#ebo-att')!
  const sk = strip.querySelector<HTMLElement>('#ebo-sk')!
  let style: PadStyle | null = null
  let lastA = ''
  let lastS = ''
  let on = false
  const flash = (row: HTMLElement): void => {
    row.classList.remove('flash')
    void row.offsetWidth
    row.classList.add('flash')
    window.setTimeout(() => row.classList.remove('flash'), 260)
  }
  return {
    update(active, padName, attack, skill) {
      if (active !== on) {
        on = active
        document.body.classList.toggle('ebo-pad', active)
      }
      if (!active) return
      const st = padStyle(padName)
      if (st !== style) {
        style = st
        const n = PAD_NAMES[st]
        att.querySelector('.ebo-key')!.textContent = n.y
        card.innerHTML = `<h4>CONTROLLER</h4>` + padCard(st).map(([b, w]) => `<b>${b}</b><span>${w}</span>`).join('')
      }
      if (attack !== lastA) {
        if (lastA) flash(att)
        lastA = attack
        att.querySelector('.ebo-name')!.textContent = attack
      }
      if (skill !== lastS) {
        if (lastS) flash(sk)
        lastS = skill
        sk.querySelector('.ebo-name')!.textContent = skill
      }
    },
  }
}

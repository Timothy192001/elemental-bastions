// Combat depth Step 35 (D12): the Duel HUD: your health bar top left and the opponent's top right (each with the
// lost chunk, a thin Balance bar and three Surge segments), the round timer and round pips between them, and the
// "Round 1 ... Hajime!" call. `ebd-` CSS, injected once; fits 844x390.

export interface DuelSide {
  name: string
  hp: number // 0..1
  balance: number // 0..1
  surge: number // 0..300
  wins: number
  color: string
}

const CSS = `
#ebd-hud { position: absolute; left: 50%; top: 10px; transform: translateX(-50%); width: min(860px, 92vw); z-index: 6; pointer-events: none;
  display: grid; grid-template-columns: 1fr auto 1fr; gap: 12px; align-items: start; font: 600 12px/1.2 system-ui, sans-serif; color: #f1e6cc; text-shadow: 0 1px 3px #000; }
#ebd-hud[hidden], #ebd-call[hidden] { display: none; }
.ebd-side { display: flex; flex-direction: column; gap: 3px; }
.ebd-side.foe { align-items: flex-end; }
.ebd-name { letter-spacing: 0.1em; text-transform: uppercase; }
.ebd-hp { position: relative; width: 100%; height: 14px; background: rgba(10, 8, 12, 0.8); border: 1px solid rgba(255, 230, 170, 0.6); border-radius: 3px; overflow: hidden; }
.ebd-hp i, .ebd-hp u { position: absolute; top: 0; bottom: 0; }
.ebd-side.me .ebd-hp i, .ebd-side.me .ebd-hp u { left: 0; }
.ebd-side.foe .ebd-hp i, .ebd-side.foe .ebd-hp u { right: 0; }
.ebd-hp u { background: #f4f0e6; opacity: 0.75; transition: width 0.5s ease-out 0.35s; }
.ebd-hp i { background: var(--ebd-c); }
.ebd-bal { width: 70%; height: 4px; background: rgba(10, 8, 12, 0.7); border-radius: 2px; overflow: hidden; position: relative; }
.ebd-bal i { position: absolute; top: 0; bottom: 0; background: #f0c05a; }
.ebd-side.me .ebd-bal i { left: 0; } .ebd-side.foe .ebd-bal i { right: 0; }
.ebd-surge { display: flex; gap: 3px; }
.ebd-surge b { width: 26px; height: 5px; border-radius: 2px; background: rgba(255, 210, 90, 0.18); border: 1px solid rgba(255, 210, 90, 0.45); }
.ebd-surge b.full { background: #ffd25a; box-shadow: 0 0 6px rgba(255, 200, 80, 0.8); }
.ebd-mid { text-align: center; min-width: 64px; }
.ebd-time { font-size: 26px; line-height: 1; letter-spacing: 0.04em; }
.ebd-pips { margin-top: 3px; letter-spacing: 0.25em; color: #ffd56a; font-size: 12px; }
#ebd-call { position: absolute; left: 50%; top: 34%; transform: translate(-50%, -50%); z-index: 7; pointer-events: none; text-align: center;
  font: 700 46px/1 system-ui, sans-serif; letter-spacing: 0.16em; color: #ffe6a8; text-shadow: 0 2px 10px #000, 0 0 18px rgba(255, 170, 60, 0.6); text-transform: uppercase; }
body.eb-phone #ebd-hud { top: max(34px, calc(env(safe-area-inset-top) + 30px)); width: min(600px, 72vw); gap: 8px; font-size: 10px; }
body.eb-phone .ebd-hp { height: 10px; }
body.eb-phone .ebd-time { font-size: 18px; }
body.eb-phone .ebd-surge b { width: 18px; height: 4px; }
body.eb-phone #ebd-call { font-size: 30px; }
body.eb-duel #vitals, body.eb-duel #ebb-target, body.eb-duel #ebw-bar, body.eb-duel #objective, body.eb-duel #corestrip, body.eb-duel #clock { display: none !important; }
`

export class DuelHud {
  private root: HTMLDivElement
  private call: HTMLDivElement
  private sides: { root: HTMLElement; name: HTMLElement; hp: HTMLElement; chip: HTMLElement; bal: HTMLElement; segs: HTMLElement[] }[] = []
  private time: HTMLElement
  private pips: HTMLElement
  private last = ''

  constructor(parent: HTMLElement) {
    if (!document.getElementById('ebd-css')) {
      const st = document.createElement('style')
      st.id = 'ebd-css'
      st.textContent = CSS
      document.head.appendChild(st)
    }
    const side = (cls: string): string => `<div class="ebd-side ${cls}"><div class="ebd-name"></div><div class="ebd-hp"><u></u><i></i></div><div class="ebd-bal"><i></i></div><div class="ebd-surge"><b></b><b></b><b></b></div></div>`
    this.root = document.createElement('div')
    this.root.id = 'ebd-hud'
    this.root.hidden = true
    this.root.innerHTML = `${side('me')}<div class="ebd-mid"><div class="ebd-time">99</div><div class="ebd-pips"></div></div>${side('foe')}`
    this.call = document.createElement('div')
    this.call.id = 'ebd-call'
    this.call.hidden = true
    parent.appendChild(this.root)
    parent.appendChild(this.call)
    for (const el of this.root.querySelectorAll<HTMLElement>('.ebd-side')) {
      this.sides.push({
        root: el,
        name: el.querySelector('.ebd-name') as HTMLElement,
        hp: el.querySelector('.ebd-hp i') as HTMLElement,
        chip: el.querySelector('.ebd-hp u') as HTMLElement,
        bal: el.querySelector('.ebd-bal i') as HTMLElement,
        segs: [...el.querySelectorAll<HTMLElement>('.ebd-surge b')],
      })
    }
    this.time = this.root.querySelector('.ebd-time') as HTMLElement
    this.pips = this.root.querySelector('.ebd-pips') as HTMLElement
  }

  update(me: DuelSide, foe: DuelSide, timeLeft: number, toWin: number): void {
    this.root.hidden = false
    document.body.classList.add('eb-duel')
    ;[me, foe].forEach((v, i) => {
      const s = this.sides[i]
      if (s.name.textContent !== v.name) s.name.textContent = v.name
      s.root.style.setProperty('--ebd-c', v.color)
      const w = `${Math.round(Math.max(0, Math.min(1, v.hp)) * 1000) / 10}%`
      if (s.hp.style.width !== w) {
        s.hp.style.width = w
        s.chip.style.width = w
      }
      s.bal.style.width = `${Math.round(Math.max(0, Math.min(1, v.balance)) * 100)}%`
      for (let k = 0; k < 3; k++) s.segs[k].classList.toggle('full', v.surge >= (k + 1) * 100)
    })
    const t = `${Math.ceil(timeLeft)}`
    if (this.time.textContent !== t) this.time.textContent = t
    const pips = `${'◆'.repeat(me.wins)}${'◇'.repeat(Math.max(0, toWin - me.wins))} · ${'◇'.repeat(Math.max(0, toWin - foe.wins))}${'◆'.repeat(foe.wins)}`
    if (pips !== this.last) {
      this.last = pips
      this.pips.textContent = pips
    }
  }

  /** the big centre call ("Round 1", "Hajime!", "K.O."); '' hides it */
  say(text: string): void {
    this.call.hidden = !text
    if (text && this.call.textContent !== text) this.call.textContent = text
  }

  hide(): void {
    this.root.hidden = true
    this.call.hidden = true
    document.body.classList.remove('eb-duel')
  }
}

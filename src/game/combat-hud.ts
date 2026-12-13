// Combat depth Step 5: the combat HUD (`ebb-` CSS; `ebc-` is the damage numbers). A thin Balance bar under the
// player's health (Shed Step pips under it, Step 8), and a small target card at the top centre (the combat target's health and Balance). Both bars
// turn orange from 80% full and red while broken. Shed pips (Step 8) and the Surge meter (Step 23) sit under it.
// Fits 844x390: the card is 150 px wide on a phone, under the clock row.

export const COMBAT_HUD = {
  /** orange from this share of the bar */
  warn: 0.8,
  /** the target card hides this long after the target is lost */
  linger: 0.6,
}

const CSS = `
.ebb-bal{height:3px;margin-top:2px;background:rgba(0,0,0,.45);border-radius:2px;overflow:hidden;position:relative}
.ebb-bal i{display:block;height:100%;width:0;background:#e8e2cf;transition:width .08s linear}
.ebb-bal.ebb-warn i{background:#ff9a2e}
.ebb-bal.ebb-broken i{background:#ff3b30;animation:ebb-pulse .35s ease-in-out infinite alternate}
@keyframes ebb-pulse{from{opacity:.55}to{opacity:1}}
#ebb-pips{display:flex;gap:3px;margin-top:2px}
#ebb-pips i{width:9px;height:3px;border-radius:2px;background:#9fd7ff;opacity:.9}
#ebb-pips i.ebb-off{background:rgba(255,255,255,.15)}
#ebb-target{position:absolute;left:50%;top:92px;transform:translateX(-50%);width:200px;padding:4px 8px;border-radius:6px;
  background:rgba(10,10,14,.55);color:#f4efe2;font:600 11px/1.2 system-ui,sans-serif;pointer-events:none;z-index:6;
  opacity:0;transition:opacity .15s}
#ebb-target.ebb-on{opacity:1}
#ebb-target .ebb-name{display:flex;justify-content:space-between;gap:6px;white-space:nowrap}
#ebb-target .ebb-name b{font-weight:700;color:#ff6b5a;font-size:10px;letter-spacing:.05em}
#ebb-target .ebb-hp{height:5px;margin-top:3px;background:rgba(0,0,0,.5);border-radius:2px;overflow:hidden}
#ebb-target .ebb-hp i{display:block;height:100%;width:100%;background:#d8463a}
#ebb-target .ebb-bal{height:4px}
body.eb-phone #ebb-target{top:40px;width:150px;font-size:10px;padding:3px 6px}
#ebb-vit{display:block;width:100%}
body.eb-classic #ebb-vit,body.eb-classic #ebb-target{display:none!important}
#ebb-surge{display:flex;gap:3px;margin-top:3px}
#ebb-surge i{flex:1;height:5px;border-radius:2px;background:rgba(255,255,255,.12);position:relative;overflow:hidden}
#ebb-surge i b{position:absolute;left:0;top:0;bottom:0;width:0;background:#c9a24a}
#ebb-surge i.ebb-full b{background:#ffd76a;box-shadow:0 0 6px #ffd76a}
#ebb-surge.ebb-awake i b{background:#fff0b8;animation:ebb-pulse .5s ease-in-out infinite alternate}
#ebb-surge.ebb-breath i{outline:1px solid #ff5a3c}
#ebb-target .ebb-hp{position:relative}
#ebb-target .ebb-hp u{position:absolute;top:0;bottom:0;left:0;width:0;background:#9a9a9a;text-decoration:none}
#ebb-target .ebb-hp i{position:relative}
`

export interface TargetView {
  name: string
  hp: number
  balance: number
  broken: boolean
  /** combat-depth 20: the element advantage: a gold chevron when you beat them, grey when they beat you */
  edge?: 'aligned' | 'against' | 'neutral'
  /** combat-depth 26: grey (recoverable) health, as a share of max, drawn after the red */
  grey?: number
}

/** combat-depth 23: the player's Surge meter (0-300), Awakening and Last Breath for the segments row */
export interface SurgeView {
  value: number
  awakened: boolean
  lastBreath: boolean
}

export class CombatHud {
  private bar: HTMLElement | null = null
  private fill: HTMLElement | null = null
  private card: HTMLElement
  private cardName: HTMLElement
  private cardTag: HTMLElement
  private cardHp: HTMLElement
  private cardBal: HTMLElement
  private cardBalFill: HTMLElement
  private lost = 99
  private pips: HTMLElement[] = []
  private pipsShown = -1
  private segs: { seg: HTMLElement; fill: HTMLElement }[] = [] // combat-depth 23
  private segRow: HTMLElement | null = null
  private segShown = -1
  private cardGrey: HTMLElement

  constructor(hud: HTMLElement, vitalsBar: HTMLElement | null) {
    if (!document.getElementById('ebb-css')) {
      const st = document.createElement('style')
      st.id = 'ebb-css'
      st.textContent = CSS
      document.head.appendChild(st)
    }
    if (vitalsBar && vitalsBar.parentElement) {
      // combat-depth 23: the bars sit in their own block under the health row (inside the row's flex line they
      // collapsed to nothing on the phone HUD)
      const box = document.createElement('div')
      box.id = 'ebb-vit'
      vitalsBar.parentElement.insertAdjacentElement('afterend', box)
      this.bar = document.createElement('div')
      this.bar.className = 'ebb-bal'
      this.bar.id = 'ebb-player'
      this.fill = document.createElement('i')
      this.bar.appendChild(this.fill)
      box.appendChild(this.bar)
      // Step 8: Shed Step pips under the balance bar
      const row = document.createElement('div')
      row.id = 'ebb-pips'
      for (let i = 0; i < 3; i++) {
        const pip = document.createElement('i')
        row.appendChild(pip)
        this.pips.push(pip)
      }
      this.bar.insertAdjacentElement('afterend', row)
      // combat-depth 23: the Surge meter, three segments under the pips
      this.segRow = document.createElement('div')
      this.segRow.id = 'ebb-surge'
      for (let i = 0; i < 3; i++) {
        const seg = document.createElement('i')
        const fill = document.createElement('b')
        seg.appendChild(fill)
        this.segRow.appendChild(seg)
        this.segs.push({ seg, fill })
      }
      row.insertAdjacentElement('afterend', this.segRow)
    }
    this.card = document.createElement('div')
    this.card.id = 'ebb-target'
    this.card.innerHTML = '<div class="ebb-name"><span></span><b></b></div><div class="ebb-hp"><u></u><i></i></div><div class="ebb-bal"><i></i></div>'
    this.cardName = this.card.querySelector('.ebb-name span') as HTMLElement
    this.cardTag = this.card.querySelector('.ebb-name b') as HTMLElement
    this.cardHp = this.card.querySelector('.ebb-hp i') as HTMLElement
    this.cardGrey = this.card.querySelector('.ebb-hp u') as HTMLElement
    this.cardBal = this.card.querySelector('.ebb-bal') as HTMLElement
    this.cardBalFill = this.card.querySelector('.ebb-bal i') as HTMLElement
    hud.appendChild(this.card)
  }

  /** Every frame (real time). `target` null = no combat target. */
  update(dt: number, playerBalance: number, playerBroken: boolean, shedPips: number, target: TargetView | null, surge?: SurgeView): void {
    if (this.bar && this.fill) setBar(this.bar, this.fill, playerBalance, playerBroken)
    if (surge && this.segRow) {
      // combat-depth 23: redraw only when it changed (whole points)
      const key = Math.round(surge.value) * 4 + (surge.awakened ? 1 : 0) + (surge.lastBreath ? 2 : 0)
      if (key !== this.segShown) {
        this.segShown = key
        this.segs.forEach(({ seg, fill }, i) => {
          const k = Math.max(0, Math.min(1, surge.value / 100 - i))
          fill.style.width = `${k * 100}%`
          seg.classList.toggle('ebb-full', k >= 1)
        })
        this.segRow.classList.toggle('ebb-awake', surge.awakened)
        this.segRow.classList.toggle('ebb-breath', surge.lastBreath)
      }
    }
    if (shedPips !== this.pipsShown) {
      this.pipsShown = shedPips
      this.pips.forEach((p, i) => p.classList.toggle('ebb-off', i >= shedPips))
    }
    if (target) {
      this.lost = 0
      const chev = target.edge === 'aligned' ? '\u25B2 ' : target.edge === 'against' ? '\u25BC ' : ''
      if (this.cardName.textContent !== chev + target.name) {
        this.cardName.textContent = chev + target.name
        this.cardName.style.color = target.edge === 'aligned' ? '#f2c14e' : target.edge === 'against' ? '#9a9a9a' : ''
      }
      const tag = target.broken ? 'BROKEN' : ''
      if (this.cardTag.textContent !== tag) this.cardTag.textContent = tag
      this.cardHp.style.width = `${Math.max(0, Math.min(1, target.hp)) * 100}%`
      this.cardGrey.style.width = `${Math.max(0, Math.min(1, target.hp + (target.grey ?? 0))) * 100}%` // combat-depth 26
      setBar(this.cardBal, this.cardBalFill, target.balance, target.broken)
    } else this.lost += dt
    this.card.classList.toggle('ebb-on', this.lost < COMBAT_HUD.linger)
  }

  hide(): void {
    this.lost = 99
    this.card.classList.remove('ebb-on')
  }
}

function setBar(bar: HTMLElement, fill: HTMLElement, share: number, broken: boolean): void {
  const v = broken ? 1 : Math.max(0, Math.min(1, share))
  fill.style.width = `${v * 100}%`
  bar.classList.toggle('ebb-broken', broken)
  bar.classList.toggle('ebb-warn', !broken && v >= COMBAT_HUD.warn)
}

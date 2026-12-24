// Beside the throws' buttons, under the right thumb (`ebut-` CSS): what the arc says, the worst threat and which way it is,
// a blast for what hangs on the wall, and the leap between wall and ground.
import type { AimReading } from './aim-rules.ts'
import type { Way } from './crossing.ts'

export type TacticsAct = 'blast' | 'leap'
/** (the raid and the city have Q E R F G B V N M W A S D 1-5 Space, combat-siege U J K C T) */
export const TACTICS_KEYS: Readonly<Record<string, TacticsAct>> = { KeyX: 'blast', KeyZ: 'leap' }

export interface TacticsView {
  aim: AimReading | null
  /** `turn`: degrees clockwise from straight ahead */
  threat: { text: string; grave: boolean; turn: number } | null
  /** null: nothing in reach; else 0 (just used) .. 1 (ready) */
  blast: number | null
  way: Way | null
}

export const WAY_NAMES: Readonly<Record<Way, string>> = { up: 'Up the wall', road: 'To the road', yard: 'To the yard' }

const CSS = `
.ebut{position:absolute;z-index:6;right:calc(max(12px,env(safe-area-inset-right)) + 78px);top:42%;transform:translateY(-50%);width:112px;display:flex;flex-direction:column;align-items:stretch;gap:6px;pointer-events:none;
  color:#f7f1e3;font:600 12px/1.15 system-ui,-apple-system,"Segoe UI",sans-serif;text-align:center;user-select:none;-webkit-user-select:none}
.ebut [hidden]{display:none!important}
.ebut-aim,.ebut-warn{padding:5px 6px;border-radius:9px;background:rgba(12,14,18,.8);border:1px solid transparent;white-space:nowrap}
.ebut-aim[data-state=hit]{border-color:#ffd56a;color:#ffe3a0}
.ebut-aim[data-state=far],.ebut-aim[data-state=blocked],.ebut-aim[data-state=wait]{color:#e8c9ba;border:1px dashed rgba(232,185,164,.6)}
.ebut-warn{display:flex;align-items:center;justify-content:center;gap:6px;background:rgba(58,30,14,.88)}
.ebut-warn[data-grave]{background:rgba(120,24,14,.92)}
.ebut-warn svg{width:16px;height:16px;flex:none}
.ebut button{font:inherit;font-size:13px;color:inherit;pointer-events:auto;cursor:pointer;margin:0;min-height:44px;padding:4px 8px;border-radius:14px;touch-action:manipulation;-webkit-tap-highlight-color:transparent;background:rgba(15,17,21,.86);border:1px solid rgba(243,230,200,.45)}
.ebut button:focus-visible{outline:2px solid #fff;outline-offset:2px}
.ebut .ebut-blast{position:relative;overflow:hidden;min-height:52px;border:2px solid #ffd56a;background:#5a3410}
.ebut-blast i{position:absolute;inset:0;background:rgba(0,0,0,.6);transform-origin:50% 0}
.ebut-blast span,.ebut-blast kbd{position:relative}
.ebut kbd{font:700 10px/1 system-ui,sans-serif;padding:2px 4px;border-radius:4px;background:rgba(255,255,255,.16)}
.ebut-say{position:absolute;z-index:6;left:50%;top:calc(max(8px,env(safe-area-inset-top)) + 60px);transform:translateX(-50%);max-width:min(400px,46%);margin:0;padding:6px 12px;border-radius:12px;background:rgba(14,12,10,.84);
  color:#f7f1e3;font:600 13px/1.25 system-ui,-apple-system,"Segoe UI",sans-serif;text-align:center;pointer-events:none;opacity:0;transition:opacity .25s}
.ebut-say.on{opacity:1}
@media (pointer:coarse){.ebut kbd{display:none}}
@media (max-width:675px){.ebut{top:52%}.ebut-say{max-width:84%;top:calc(max(6px,env(safe-area-inset-top)) + 290px)}}
@media (prefers-reduced-motion:reduce){.ebut-say{transition:none}}
`
const SAY = 2.6

const typing = (t: EventTarget | null): boolean => !!(t as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable]')

export class TacticsHud {
  readonly root = document.createElement('div')
  private readonly style = document.createElement('style')
  private readonly note = document.createElement('p')
  private readonly aim: HTMLElement
  private readonly warn: HTMLElement
  private readonly warnText: HTMLElement
  private readonly arrow: HTMLElement
  private readonly blast: HTMLButtonElement
  private readonly fill: HTMLElement
  private readonly leap: HTMLButtonElement
  private readonly leapText: HTMLElement
  private readonly was = new Map<string, string>()
  private readonly act: (a: TacticsAct) => void
  private readonly live: () => boolean
  private left = 0

  constructor(parent: HTMLElement, blastName: string, act: (a: TacticsAct) => void, live: () => boolean) {
    this.act = act
    this.live = live
    this.style.textContent = CSS
    document.head.append(this.style)
    this.root.className = 'ebut'
    this.root.innerHTML = `
      <div class="ebut-aim" hidden></div>
      <div class="ebut-warn" hidden><svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 1l5 8H9.6v6H6.4V9H3z"/></svg><span></span></div>
      <button type="button" class="ebut-blast" hidden><i></i><span></span> <kbd>X</kbd></button>
      <button type="button" class="ebut-leap" hidden><span></span> <kbd>Z</kbd></button>`
    const $ = <T extends HTMLElement>(s: string): T => this.root.querySelector<T>(s)!
    this.aim = $('.ebut-aim')
    this.warn = $('.ebut-warn')
    this.warnText = $('.ebut-warn span')
    this.arrow = $('.ebut-warn svg')
    this.blast = $('.ebut-blast')
    this.fill = $('.ebut-blast i')
    $('.ebut-blast span').textContent = blastName
    this.leap = $('.ebut-leap')
    this.leapText = $('.ebut-leap span')
    for (const [b, a] of [[this.blast, 'blast'], [this.leap, 'leap']] as const) {
      // a press on a button is not a look about; and Space is the hero's again after it
      b.addEventListener('pointerdown', (e) => e.stopPropagation())
      b.addEventListener('click', () => {
        if (this.live()) this.act(a)
        b.blur()
      })
    }
    this.note.className = 'ebut-say'
    this.note.setAttribute('role', 'status')
    parent.append(this.root, this.note)
    window.addEventListener('keydown', this.onKey, true)
  }

  private readonly onKey = (e: KeyboardEvent): void => {
    const act = TACTICS_KEYS[e.code]
    if (!act || e.repeat || e.ctrlKey || e.metaKey || e.altKey || typing(e.target) || !this.live()) return
    this.act(act)
  }

  say(text: string): void {
    this.note.textContent = text
    this.note.classList.add('on')
    this.left = SAY
  }

  private put(key: string, value: string, write: () => void): void {
    if (this.was.get(key) === value) return
    this.was.set(key, value)
    write()
  }

  /** Once a frame; writes only what changed. */
  update(dt: number, v: TacticsView): void {
    if (this.left > 0 && (this.left -= dt) <= 0) this.note.classList.remove('on')
    const { aim, threat, blast, way } = v
    this.put('aim', aim ? aim.state + aim.text : '', () => {
      this.aim.hidden = !aim
      if (!aim) return
      this.aim.dataset.state = aim.state
      this.aim.textContent = aim.text
    })
    this.put('warn', threat ? `${threat.text}${threat.grave}` : '', () => {
      this.warn.hidden = !threat
      this.warnText.textContent = threat?.text ?? ''
      this.warn.toggleAttribute('data-grave', !!threat?.grave)
    })
    if (threat) {
      const turn = `rotate(${Math.round(threat.turn / 5) * 5}deg)`
      this.put('turn', turn, () => (this.arrow.style.transform = turn))
    }
    this.put('blast', blast === null ? '' : 'on', () => (this.blast.hidden = blast === null))
    if (blast !== null) {
      const wait = (1 - blast).toFixed(2)
      this.put('wait', wait, () => {
        this.fill.style.transform = `scaleY(${wait})`
        this.blast.setAttribute('aria-disabled', String(blast < 1))
      })
    }
    this.put('way', way ?? '', () => {
      this.leap.hidden = !way
      if (way) this.leapText.textContent = WAY_NAMES[way]
    })
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKey, true)
    this.root.remove()
    this.note.remove()
    this.style.remove()
  }
}

// The page over the raid (`ebcw-` CSS): the wave and what stands, the three things to be done at the gate, how it ended.
// Orders, cannons and throws have their own (`ebwd-`, wall-defense): this keeps clear of them.
import type { DefenseReport } from './defense.ts'

export type GateAct = 'portcullis' | 'brace' | 'drop' | 'wave'

export interface DefenseHudHost {
  act: (what: GateAct) => void
  again: () => void
  leave: () => void
}

/** The keys beside the walk's own and the orders' (Q, E, R, F, 1-5). */
export const GATE_KEYS: Readonly<Record<string, GateAct>> = { KeyG: 'portcullis', KeyB: 'brace', KeyV: 'drop', KeyN: 'wave' }

const CSS = `
.ebcw{position:absolute;inset:0;pointer-events:none;z-index:6;color:#f3e6c8;font:600 13px/1.2 system-ui,-apple-system,sans-serif;user-select:none;-webkit-user-select:none;
  --l:max(12px,env(safe-area-inset-left));--r:max(12px,env(safe-area-inset-right));--b:max(12px,env(safe-area-inset-bottom));--t:calc(max(8px,env(safe-area-inset-top)) + 54px)}
.ebcw [hidden]{display:none!important}
.ebcw button{font:inherit;color:inherit;pointer-events:auto;cursor:pointer;touch-action:manipulation;margin:0;-webkit-tap-highlight-color:transparent}
.ebcw button:focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebcw kbd{font:700 10px/1 system-ui;padding:3px 5px;border-radius:4px;background:rgba(255,255,255,.14)}
.ebcw-state{position:absolute;left:var(--l);top:var(--t);width:178px;padding:8px 10px 9px;border-radius:10px;background:rgba(15,13,11,.74);border:1px solid rgba(243,230,200,.28)}
.ebcw-state b{display:block;font:600 16px/1.1 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebcw-state span{display:block;margin:2px 0 6px;font-weight:500;color:#d8c9a6;min-height:1.2em}
.ebcw-bar{display:grid;grid-template-columns:42px 1fr;align-items:center;gap:6px;margin-top:4px;font-size:11px}
.ebcw-bar i{display:block;height:7px;border-radius:4px;background:rgba(255,255,255,.13);overflow:hidden}
.ebcw-bar u{display:block;height:100%;background:var(--c);transform-origin:0 50%}
.ebcw-bar[data-low] u{background:#ff5b45}
.ebcw-gate{position:absolute;right:var(--r);bottom:var(--b);display:flex;gap:8px}
.ebcw-gate button{position:relative;overflow:hidden;min-width:78px;min-height:56px;padding:6px 10px;border-radius:14px;background:rgba(15,17,21,.86);border:1px solid color-mix(in srgb,var(--c) 60%,transparent);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;text-align:center}
.ebcw-gate button[aria-pressed=true]{border-color:#f3e6c8;box-shadow:inset 0 -4px var(--c)}
.ebcw-gate button em{position:absolute;inset:0;background:rgba(0,0,0,.6);transform-origin:50% 0}
.ebcw-gate button span,.ebcw-gate button kbd{position:relative}
.ebcw-next{margin-top:8px;width:100%;min-height:44px;border-radius:10px;border:1px solid rgba(243,230,200,.45);background:rgba(60,45,22,.9)}
.ebcw-note{position:absolute;left:50%;top:calc(var(--t) + 74px);transform:translateX(-50%);max-width:min(440px,56%);padding:7px 14px;border-radius:12px;background:rgba(14,12,10,.8);text-align:center;opacity:0;transition:opacity .3s}
.ebcw-note.on{opacity:1}
.ebcw-end{position:absolute;inset:0;display:grid;place-items:center;pointer-events:auto;background:rgba(8,7,6,.5)}
.ebcw-end div{padding:20px 26px;border-radius:16px;text-align:center;background:linear-gradient(150deg,#292318f7,#141311f7);border:1px solid #efcc8a75}
.ebcw-end h3{margin:0 0 6px;font:600 28px/1.1 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebcw-end p{margin:0 0 16px;font-weight:500;color:#d8c9a6}
.ebcw-end button{min-height:48px;padding:0 18px;border-radius:10px;border:1px solid #ead3a768;background:#302a22;margin:0 4px}
.ebcw-end button:first-of-type{background:#f1ce88;color:#21180c}
@media (pointer:coarse){.ebcw kbd{display:none}}
@media (max-height:480px){.ebct-root .ebwd-dock{top:62%}.ebcw-state{width:154px;padding:6px 8px}.ebcw-state b{font-size:14px}.ebcw-state span{margin-bottom:3px}.ebcw-gate button{min-width:68px;min-height:48px;font-size:12px}.ebcw-note{top:calc(var(--t) + 56px)}}
@media (max-width:675px){.ebcw{--t:calc(max(6px,env(safe-area-inset-top)) + 112px)}.ebcw-gate button{min-width:64px;font-size:12px;padding:6px}.ebcw-note{max-width:88%;top:calc(var(--t) + 124px)}}
/* upright: Orders under the state card at its tallest; the gate's row under the raid's own row (trap, flip), over both while a cannon has the bottom edge */
@media (max-width:675px) and (orientation:portrait){.ebct-root .ebwd-dock{top:calc(max(6px,env(safe-area-inset-top)) + 290px);transform:none}.ebct-root:has(.ebwd-gun:not([hidden])) .ebcw-gate{bottom:calc(var(--b) + 124px)}}
@media (prefers-reduced-motion:reduce){.ebcw-note{transition:none}}
`

export class DefenseHud {
  readonly root = document.createElement('div')
  private readonly style = document.createElement('style')
  private readonly title: HTMLElement
  private readonly line: HTMLElement
  private readonly bars: HTMLElement[]
  private readonly buttons = new Map<GateAct, HTMLButtonElement>()
  private readonly fill: HTMLElement
  private readonly note: HTMLElement
  private readonly end: HTMLElement
  private hush = 0
  private readonly was = new Map<HTMLElement, string>()

  constructor(parent: HTMLElement, color: string, host: DefenseHudHost) {
    this.style.textContent = CSS
    document.head.append(this.style)
    const { root } = this
    root.className = 'ebcw'
    root.style.setProperty('--c', color)
    root.innerHTML = `
      <div class="ebcw-state"><b></b><span></span>
        ${['Gate', 'Walls', 'You'].map((n) => `<div class="ebcw-bar">${n}<i><u></u></i></div>`).join('')}
        <button type="button" class="ebcw-next" data-act="wave">Call the wave <kbd>N</kbd></button></div>
      <div class="ebcw-gate" role="group" aria-label="The War Gate">
        <button type="button" data-act="portcullis" aria-pressed="false"><span>Portcullis</span><kbd>G</kbd></button>
        <button type="button" data-act="brace" aria-pressed="false"><span>Brace</span><kbd>B</kbd></button>
        <button type="button" data-act="drop"><em></em><span></span><kbd>V</kbd></button></div>
      <p class="ebcw-note" role="status"></p>
      <div class="ebcw-end" role="dialog" aria-label="How the raid ended" hidden><div><h3></h3><p></p><button type="button" data-end="again">Defend again</button><button type="button" data-end="leave">Back to the outpost</button></div></div>`
    const $ = (s: string): HTMLElement => root.querySelector<HTMLElement>(s)!
    this.title = $('.ebcw-state b')
    this.line = $('.ebcw-state span')
    this.bars = [...root.querySelectorAll<HTMLElement>('.ebcw-bar')]
    this.fill = $('.ebcw-gate em')
    this.note = $('.ebcw-note')
    this.end = $('.ebcw-end')
    for (const b of root.querySelectorAll<HTMLButtonElement>('[data-act]')) {
      const act = b.dataset.act as GateAct
      this.buttons.set(act, b)
      b.addEventListener('click', () => {
        host.act(act)
        // (Space and Enter are the hero's again)
        b.blur()
      })
    }
    $('[data-end=again]').addEventListener('click', () => host.again())
    $('[data-end=leave]').addEventListener('click', () => host.leave())
    // a press on a button is not a look about
    for (const el of [$('.ebcw-gate'), $('.ebcw-end')]) el.addEventListener('pointerdown', (e) => e.stopPropagation())
    parent.append(root)
  }

  /** A line that says why something did not happen, or what has just changed. */
  say(text: string): void {
    this.note.textContent = text
    this.note.classList.add('on')
    clearTimeout(this.hush)
    this.hush = window.setTimeout(() => this.note.classList.remove('on'), 2600)
  }

  /** Once a frame; writes only what changed. */
  update(r: DefenseReport): void {
    const put = (el: HTMLElement, text: string): void => {
      if (this.was.get(el) === text) return
      this.was.set(el, text)
      el.textContent = text
    }
    const quiet = r.phase === 'muster' || r.phase === 'rest'
    put(this.title, r.phase === 'muster' ? 'Raiders on the road' : `Wave ${r.wave} of ${r.waves}${r.phase === 'rest' ? ' beaten' : ''}`)
    const fires = r.fires ? ` · ${r.fires} ${r.fires === 1 ? 'fire' : 'fires'}` : ''
    put(this.line, quiet ? `Next in ${Math.ceil(r.left)} s${r.crews ? ' · mending' : ''}${fires}` : `${r.raiders} raiders${fires}`)
    ;[r.gate, r.walls, r.player].forEach((v, i) => {
      const bar = this.bars[i]
      const k = v.toFixed(2)
      if (this.was.get(bar) === k) return
      this.was.set(bar, k)
      bar.querySelector<HTMLElement>('u')!.style.transform = `scaleX(${k})`
      bar.toggleAttribute('data-low', v < 0.35)
    })
    this.bars[2].hidden = r.player >= 1
    this.buttons.get('wave')!.hidden = !quiet
    const down = r.portcullis === 'lowered' || r.portcullis === 'lowering'
    this.press('portcullis', down)
    this.press('brace', r.braces > 0)
    const drop = this.buttons.get('drop')!
    put(drop.querySelector('span')!, r.dropName)
    const wait = (1 - r.drop).toFixed(2)
    if (this.was.get(this.fill) !== wait) {
      this.was.set(this.fill, wait)
      this.fill.style.transform = `scaleY(${wait})`
      drop.setAttribute('aria-disabled', String(r.drop < 1))
    }
    const over = r.phase === 'held' || r.phase === 'lost'
    if (over === this.end.hidden) {
      this.end.hidden = !over
      if (over) {
        this.end.querySelector('h3')!.textContent = r.phase === 'held' ? 'The city held' : 'The gate has fallen'
        this.end.querySelector('p')!.textContent = r.phase === 'held' ? `All ${r.waves} waves beaten, the gate at ${Math.round(r.gate * 100)}%.` : `Broken in wave ${r.wave} of ${r.waves}.`
        this.end.querySelector('button')!.focus({ preventScroll: true })
      }
    }
  }

  private press(act: GateAct, on: boolean): void {
    const b = this.buttons.get(act)!
    const v = String(on)
    if (b.getAttribute('aria-pressed') !== v) b.setAttribute('aria-pressed', v)
  }

  dispose(): void {
    clearTimeout(this.hush)
    this.root.remove()
    this.style.remove()
  }
}

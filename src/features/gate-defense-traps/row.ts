// The traps' tiles in the Orders drawer of the raid (`src/features/orders-drawer`, not changed: they are put into its page
// part as it stands there). There is nothing of this on the screen while the drawer is shut. `ebgt-` CSS.
import { KINDS, TRAPS, onRoad, type GateTraps, type TrapKind } from './rules.ts'

const svg = (inner: string): string => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`
const ICONS: Readonly<Record<TrapKind, string>> = {
  'frost-snare': '<path d="M12 2v20M3.5 7l17 10M20.5 7l-17 10M9 4l3 2.5L15 4M9 20l3-2.5 3 2.5"/>',
  'stone-spikes': '<path d="M2 20h20M4 20l3-10 3 10M9.5 20l3-16 3 16M15 20l2.5-8 2.5 8"/>',
  'oil-trench': '<path d="M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 1-3-1-5 1-9zM3 21h18"/>',
  'push-ward': '<path d="M3 9h11a3 3 0 1 0-3-3M3 13h15a3 3 0 1 1-3 3M3 17h7"/>',
}
/** px a finger may slide in a tap; seconds between two looks at the traps */
const SLIP = 14
const EVERY = 0.15

export const CSS = `
.ebgt{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin-top:6px}
.ebgt h4{grid-column:1/-1;margin:2px 2px 0;font-size:11px;font-weight:600;line-height:1.1;color:#d8cdb2}
.ebod .ebgt-tile{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-width:0;min-height:62px;padding:5px 2px;border-radius:12px;border:1px solid color-mix(in srgb,var(--c) 55%,transparent);background:color-mix(in srgb,var(--c) 13%,transparent);text-align:center}
.ebod .ebgt-tile svg{width:20px;height:20px;color:var(--c)}
.ebgt-tile b{display:block;font-size:11.5px;font-weight:700;white-space:nowrap}
.ebgt-tile small{display:block;font-size:11px;line-height:1.1;font-weight:500;color:#d8cdb2;white-space:nowrap}
.ebod .ebgt-tile[data-is=road]{border-color:var(--c);background:color-mix(in srgb,var(--c) 28%,transparent)}
.ebod .ebgt-tile[data-is=wait]{border-color:rgba(243,230,200,.16);background:transparent}
.ebgt-tile[data-is=wait] :is(b,small){color:#b0a68f}
.ebgt-tile[data-is=wait] svg{opacity:.45}
/* a phone held sideways has no room under the tiles: a column of its own beside the drawer */
@media (max-height:480px) and (min-width:600px){
  .ebod-drawer:has(>.ebgt){position:relative}
  .ebgt{position:absolute;right:calc(100% + 6px);top:0;width:116px;margin:0;padding:6px;grid-template-columns:1fr;gap:5px;border-radius:16px;background:rgba(17,15,12,.98);border:1px solid rgba(241,206,136,.45)}
  .ebgt h4{text-align:center;margin:0}
  .ebod .ebgt-tile{min-height:46px;display:grid;grid-template-columns:18px 1fr;gap:0 4px;padding:3px 4px;text-align:left;align-content:center}
  .ebod .ebgt-tile svg{grid-row:1/3;align-self:center;width:18px;height:18px}
  .ebgt-tile b{font-size:11px}
}
`

const tone: Readonly<Record<TrapKind, string>> = { 'frost-snare': '#8fd8ff', 'stone-spikes': '#e0b56a', 'oil-trench': '#ff9a55', 'push-ward': '#a8ecd8' }

export class TrapRow {
  readonly root = document.createElement('div')
  private readonly all: GateTraps
  private readonly lay: (kind: TrapKind) => boolean
  private readonly tiles: readonly HTMLButtonElement[]
  private finger: { id: number; x: number; y: number; on: HTMLButtonElement } | null = null
  private wait = 0

  /** `lay` false: not now. */
  constructor(all: GateTraps, lay: (kind: TrapKind) => boolean) {
    this.all = all
    this.lay = lay
    const { root } = this
    root.className = 'ebgt'
    root.setAttribute('role', 'group')
    root.setAttribute('aria-label', 'Traps for the gate road')
    root.innerHTML = `<h4>Gate traps</h4>${KINDS.map((k, i) => `<button type="button" class="ebgt-tile" aria-keyshortcuts="${(i + 7) % 10}" data-trap="${k}" style="--c:${tone[k]}">${svg(ICONS[k])}<b>${TRAPS[k].name}</b><small></small></button>`).join('')}`
    this.tiles = [...root.querySelectorAll<HTMLButtonElement>('.ebgt-tile')]
    // (as the drawer's own tiles: any finger's tap counts, and a phone sends no click for a second one)
    root.addEventListener('pointerdown', (e) => {
      const on = (e.target as Element).closest<HTMLButtonElement>('.ebgt-tile')
      if (on && !this.finger && e.button <= 0) this.finger = { id: e.pointerId, x: e.clientX, y: e.clientY, on }
    })
    root.addEventListener('pointerup', (e) => {
      const f = this.finger
      if (f?.id !== e.pointerId) return
      this.finger = null
      if ((e.clientX - f.x) ** 2 + (e.clientY - f.y) ** 2 <= SLIP * SLIP) this.press(f.on)
    })
    for (const gone of ['pointercancel', 'lostpointercapture'] as const) root.addEventListener(gone, (e) => {
      if (this.finger?.id === e.pointerId) this.finger = null
    })
    // Enter, Space and screen readers click without a pointer
    root.addEventListener('click', (e) => {
      const b = e.detail === 0 && (e.target as Element).closest<HTMLButtonElement>('.ebgt-tile')
      if (b) this.press(b)
    })
  }

  private press(b: HTMLButtonElement): void {
    if (this.lay(b.dataset.trap as TrapKind)) this.shut()
    this.wait = 0
  }

  /** An order given shuts the drawer; so does a trap laid, for the road is to be seen. */
  private shut(): void {
    this.root.closest('.ebod')?.querySelector<HTMLElement>('.ebod-open[aria-expanded=true]')?.click()
  }

  /** Once a frame, real seconds. The drawer comes with the raid and may be made anew; it is there a frame after us. */
  update(dt: number): void {
    if ((this.wait -= dt) > 0) return
    this.wait = EVERY
    if (!this.root.isConnected) {
      const tiles = document.querySelector('.ebod-raid .ebod-tiles')
      if (!tiles) return
      tiles.after(this.root)
    }
    if ((this.root.parentElement as HTMLElement).hidden) return
    for (let i = 0; i < KINDS.length; i++) {
      const t = this.all.traps[i]
      const b = this.tiles[i]
      const is = t.phase === 'ready' ? 'ready' : onRoad(t) ? 'road' : 'wait'
      const text = is === 'ready' ? TRAPS[t.kind].does : is === 'road' ? 'On the road' : `Ready in ${this.all.wait(t)} s`
      if (b.dataset.is !== is) {
        b.dataset.is = is
        b.setAttribute('aria-disabled', String(is !== 'ready'))
      }
      const small = b.lastElementChild!
      if (small.textContent !== text) small.textContent = text
    }
  }

  dispose(): void {
    this.root.remove()
  }
}

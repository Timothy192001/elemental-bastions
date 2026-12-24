// The Elemental Surge gauge on screen: a small ring round the faction's mark that fills as the fight goes well, and lights up
// as a button when it is full. It only shows what it is given. `ebus-` CSS, put on the page with the first gauge.
import { FACTION_NAMES, clamp, type FactionId } from '../../core/index.ts'
import { ULTIMATES } from './ultimates.ts'

export interface SurgeGaugeView {
  /** 0..1 */
  share: number
  /** the technique is under way: the ring stays lit and does not answer */
  busy?: boolean
}

export interface SurgeGaugeProps {
  faction: FactionId
  /** Where it goes; the page's body by default. */
  parent?: HTMLElement
  /** The player tapped it while it was full. Without it the gauge lets touches through. */
  onUnleash?: () => void
  /** The key or button to show when it is full ("R", "L3"); none on a touch screen. */
  keyHint?: string
  /** No pulse and no pop. Left out: the device's own setting. */
  reduceMotion?: boolean
}

export interface SurgeGauge {
  readonly root: HTMLElement
  /** Every frame, if you like: the page is only touched when something changed. */
  update(view: SurgeGaugeView): void
  setFaction(faction: FactionId): void
  setKeyHint(hint: string): void
  setVisible(on: boolean): void
  destroy(): void
}

/** Light enough to read on a dark plate, and each its own. */
const LIGHT: Readonly<Record<FactionId, string>> = { stone: '#a5e58c', tide: '#7fd8ff', flame: '#ff9550', gale: '#e9f3f4' }

// Our own marks, drawn in the ring's colour.
const MARKS: Readonly<Record<FactionId, string>> = {
  // a sun with a tongue of flame in it
  flame: '<path d="M12 6.2c.4 2.5 3.9 3.9 3.9 7.1A3.9 3.9 0 0 1 12 17.2a3.9 3.9 0 0 1-3.9-3.9c0-1.7 1-2.5 1.6-3.7.5.6.8 1 .9 1.6.9-1.3 1.5-2.9 1.4-5Z" fill="currentColor"/><path d="M12 1.8v2M12 20.2v2M1.8 12h2M20.2 12h2M4.8 4.8l1.4 1.4M17.8 17.8l1.4 1.4M19.2 4.8l-1.4 1.4M6.2 17.8l-1.4 1.4"/>',
  // a breaking wave over ice
  tide: '<path d="M2.5 16.5C6 16.5 6.5 5.5 14 5.5c4 0 6.2 2.6 6.2 5.2 0 2-1.5 3.2-3.1 3.2-1.5 0-2.5-1-2.5-2.2-3.1.5-3.1 4.8 1.4 4.8h5.5" fill="currentColor" fill-opacity=".28"/><path d="m5 20.5 2-2 2 2 2-2 2 2 2-2 2 2 2-2"/>',
  // two reared plates and the split between them
  stone: '<path d="M10.6 19.5 3.5 17 6 6.5l3-2.5 2.4 5.5-1.6 4Z" fill="currentColor" fill-opacity=".4"/><path d="m13.6 19.5-.6-6 1.7-6 3.5-1.5 2.3 11Z" fill="currentColor" fill-opacity=".4"/>',
  // a whirl drawn together at its foot
  gale: '<path d="M3.5 5.5c4-2 13-2 17 0-3 2.2-12 2.4-14.5.8M6 10.3c3.5 1.3 9 1.2 11.8-.5M8 14.2c2.3.9 5.6.8 7.5-.4M10 17.9c1.3.5 2.9.4 4-.3M11.5 21.2h1.3"/>',
}

const CSS = `
.ebus-gauge{--c:#fff;position:absolute;z-index:6;left:var(--ebus-left,calc(env(safe-area-inset-left,0px) + 18px));right:var(--ebus-right,auto);bottom:var(--ebus-bottom,calc(env(safe-area-inset-bottom,0px) + 170px));
  transform:translateX(var(--ebus-shift,0));display:flex;align-items:center;gap:8px;height:52px;margin:0;padding:0;border:0;background:none;color:var(--c);
  font:600 12px/1.15 system-ui,-apple-system,"Segoe UI",sans-serif;text-align:left;pointer-events:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;touch-action:none;-webkit-tap-highlight-color:transparent}
.ebus-gauge[hidden]{display:none}
.ebus-gauge.ebus-full.ebus-tap{pointer-events:auto;cursor:pointer}
.ebus-gauge:focus-visible{outline:2px solid #fff;outline-offset:3px;border-radius:26px}
.ebus-dial{position:relative;flex:none;width:52px;height:52px}
.ebus-dial svg{position:absolute;inset:0;width:100%;height:100%;fill:none;stroke:currentColor;stroke-linecap:round;stroke-linejoin:round}
.ebus-dial .ebus-mark{inset:13px;width:26px;height:26px;stroke-width:1.7;opacity:.72}
.ebus-plate{fill:rgba(14,13,16,.74);stroke:none}
.ebus-track{stroke:rgba(255,255,255,.17);stroke-width:4}
.ebus-fill{stroke-width:4;transition:stroke-dashoffset .22s ease-out}
.ebus-glow{position:absolute;inset:-9px;border-radius:50%;background:radial-gradient(closest-side,transparent 58%,color-mix(in srgb,var(--c) 75%,transparent) 74%,transparent);opacity:0;transition:opacity .25s}
.ebus-name{display:grid;padding:5px 11px 6px;border-radius:9px;background:rgba(14,13,16,.74);color:#fff;white-space:nowrap;opacity:0;transform:translateX(-6px);transition:opacity .18s,transform .18s}
.ebus-name small{color:var(--c);font-size:10px;letter-spacing:.06em}
.ebus-name kbd{margin-left:6px;padding:0 5px;border-radius:4px;background:var(--c);color:#14120f;font:inherit}
.ebus-name kbd:empty{display:none}
.ebus-full .ebus-mark,.ebus-busy .ebus-mark{opacity:1}
.ebus-full .ebus-fill{stroke-width:5.5}
.ebus-full .ebus-glow{opacity:.9;animation:ebus-pulse 1.1s ease-in-out infinite alternate}
.ebus-full .ebus-name{opacity:1;transform:none}
.ebus-busy .ebus-glow{opacity:1}
.ebus-busy .ebus-fill{transition:none}
.ebus-still .ebus-glow{animation:none!important}
.ebus-still .ebus-name,.ebus-still .ebus-fill{transition:none}
@keyframes ebus-pulse{from{opacity:.45}to{opacity:1}}
@media (pointer:coarse){.ebus-gauge{left:var(--ebus-left,50%);bottom:var(--ebus-bottom,calc(env(safe-area-inset-bottom,0px) + 86px));transform:translateX(var(--ebus-shift,-50%))}.ebus-name kbd{display:none}
  .ebus-name{position:absolute;left:50%;bottom:calc(100% + 5px);translate:-50% 0}}
`

function addStyles(): void {
  if (document.getElementById('ebus-css')) return
  const st = document.createElement('style')
  st.id = 'ebus-css'
  st.textContent = CSS
  document.head.append(st)
}

/** The ring's whole length, in the units its dashes are told in. */
const ROUND = 100

export function createSurgeGauge(props: SurgeGaugeProps): SurgeGauge {
  addStyles()
  const { onUnleash } = props
  const root = document.createElement(onUnleash ? 'button' : 'div')
  root.className = 'ebus-gauge'
  if (root instanceof HTMLButtonElement) root.type = 'button'
  else root.setAttribute('role', 'img')
  root.innerHTML = `<span class="ebus-dial"><span class="ebus-glow"></span><svg viewBox="0 0 52 52" aria-hidden="true"><circle class="ebus-plate" cx="26" cy="26" r="26"/><circle class="ebus-track" cx="26" cy="26" r="22.5"/><circle class="ebus-fill" cx="26" cy="26" r="22.5" pathLength="${ROUND}" stroke-dasharray="${ROUND} ${ROUND * 2}" transform="rotate(-90 26 26)"/></svg><svg class="ebus-mark" viewBox="0 0 24 24" aria-hidden="true"></svg></span><span class="ebus-name" aria-hidden="true"><small>SURGE READY</small><span><b></b><kbd></kbd></span></span>`
  const part = <T extends Element>(q: string): T => root.querySelector<T>(q)!
  const fill = part<SVGCircleElement>('.ebus-fill'), mark = part<SVGElement>('.ebus-mark')
  const name = part<HTMLElement>('.ebus-name b'), key = part<HTMLElement>('.ebus-name kbd'), dial = part<HTMLElement>('.ebus-dial')
  const still = props.reduceMotion ?? matchMedia('(prefers-reduced-motion: reduce)').matches
  root.classList.toggle('ebus-still', still)
  root.classList.toggle('ebus-tap', !!onUnleash)

  let faction = props.faction
  let shown = -1
  let full = false, busy = false

  const speak = (): void => {
    const u = ULTIMATES[faction].name
    root.setAttribute('aria-label', full ? `${u}: ready` : `${FACTION_NAMES[faction]} surge, ${Math.max(0, shown)} percent`)
  }
  const setFaction = (f: FactionId): void => {
    faction = f
    root.style.setProperty('--c', LIGHT[f])
    root.dataset.faction = f
    mark.innerHTML = MARKS[f]
    name.textContent = ULTIMATES[f].name
    speak()
  }

  const press = (e: MouseEvent): void => {
    // (the game under it must not take the touch as a look or a punch)
    e.stopPropagation()
    if (!full || e.button !== 0) return
    e.preventDefault()
    // a finger or a mouse is answered as it goes down; the click after it counts as 1, one from a keyboard as 0
    if (e.type === 'click' && e.detail > 0) return
    onUnleash?.()
  }
  if (onUnleash) {
    root.addEventListener('pointerdown', press as (e: Event) => void)
    root.addEventListener('click', press as (e: Event) => void)
  }

  setFaction(faction)
  key.textContent = props.keyHint ?? ''
  const update = (v: SurgeGaugeView): void => {
    const now = !!v.busy
    // (whole percents, and never 100 before it is)
    const share = Number.isFinite(v.share) ? clamp(v.share, 0, 1) : 0
    const pct = now || share >= 1 ? 100 : Math.min(99, Math.floor(share * 100 + 1e-6))
    const ready = !now && pct === 100
    if (pct === shown && ready === full && now === busy) return
    const came = ready && !full && shown >= 0
    shown = pct
    full = ready
    busy = now
    fill.style.strokeDashoffset = String(ROUND - pct)
    // (a round end at nothing would show as a dot)
    fill.style.opacity = pct > 0 ? '1' : '0'
    root.classList.toggle('ebus-full', full)
    root.classList.toggle('ebus-busy', busy)
    if (root instanceof HTMLButtonElement) root.tabIndex = full ? 0 : -1
    speak()
    if (came && !still) dial.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.22)' }, { transform: 'scale(1)' }], { duration: 320, easing: 'ease-out' })
  }
  update({ share: 0 })
  ;(props.parent ?? document.body).append(root)

  return {
    root,
    update,
    setFaction,
    setKeyHint(hint) {
      key.textContent = hint
    },
    setVisible(on) {
      root.hidden = !on
    },
    destroy() {
      root.remove()
    },
  }
}

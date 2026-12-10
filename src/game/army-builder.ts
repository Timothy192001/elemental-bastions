// The Army Builder (Fortress Siege 10.3): design your war band before a siege. Rules live in warband.ts; this
// file is the panel and storage. CSS prefix `ebv-`. Stored in localStorage `eb_warband` (up to 3 designs).
//
// One row per squad (two lines each so it fits a phone held sideways, 844x390): a small figure in the squad's
// dyes and crest, its name, element, class, size, dyes, crest, Taishō, champion, starting order, its cost and
// a remove button. Above: the war band's banner and name, the points left and the three design slots. Below:
// add a squad, share code, cancel, save, use. Keys typed here never reach the game (capture phase); Escape
// closes a picker first, then the panel. A controller moves through it with the usual `.ebg-focus` ring.
//
// Exports for chat A (10.6): `openArmyBuilder(onDone)`, `getWarband()`, `warbandLabel()`.

import { ELEMENTS, ORDER, type ElementId } from './elements.ts'
import { CLASSES } from './classes.ts'
import { levelFor } from './account.ts'
import { getAccount } from './account-panel.ts'
import {
  CRESTS, DYES, ORDER_NAME, SQUAD_CLASSES, SQUAD_ORDERS, WARBAND, decodeWarband, encodeWarband, newSquad, normalizeStore, squadCost,
  tidyBandName, warbandCost, warbandPoints, warbandProblem, type Squad, type Warband, type WarbandStore,
} from './warband.ts'

const KEY = 'eb_warband'

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

function loadStore(): WarbandStore {
  let raw: unknown = null
  try {
    raw = JSON.parse(localStorage.getItem(KEY) ?? 'null')
  } catch {
    raw = null
  }
  return normalizeStore(raw, accountElement())
}

function saveStore(s: WarbandStore): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    /* private mode / full: the design lasts this visit */
  }
}

function accountElement(): ElementId {
  try {
    return getAccount().crest
  } catch {
    return 'fire'
  }
}

function accountPoints(): number {
  try {
    return warbandPoints(levelFor(getAccount().xp).level)
  } catch {
    return WARBAND.points
  }
}

/** The war band picked for the next siege. */
export function getWarband(): Warband {
  const s = loadStore()
  return s.designs[s.use]
}

/** The match setup's line: "War band: Red Lanterns · Edit". */
export function warbandLabel(): string {
  return `War band: ${getWarband().name} · Edit`
}

// ---- crests: small SVG mon, 24 x 24 ----

const CREST_SVG: readonly string[] = [
  // Tomoe: three commas chasing round a ring
  '<circle cx="12" cy="12" r="10.2" fill="none" stroke="currentColor" stroke-width="1.6"/><g>' +
    [0, 120, 240].map((a) => `<g transform="rotate(${a} 12 12)"><circle cx="12" cy="7.2" r="3.1"/><path d="M15.1 7.2 A5.3 5.3 0 0 1 9.6 16.6 A4.6 4.6 0 0 0 12.6 10.2 Z"/></g>`).join('') + '</g>',
  // Bellflower: a five-point star of petals
  '<path d="M12 2.5 14.6 8.6 21.2 9 16.2 13.3 17.8 19.8 12 16.3 6.2 19.8 7.8 13.3 2.8 9 9.4 8.6Z"/><circle cx="12" cy="11.8" r="2" fill="var(--ebv-bg)"/>',
  // Diamonds: four in a diamond
  '<g>' + [[12, 6.5], [6.5, 12], [17.5, 12], [12, 17.5]].map(([x, y]) => `<path d="M${x} ${y - 4.6} ${x + 4.6} ${y} ${x} ${y + 4.6} ${x - 4.6} ${y}Z"/>`).join('') + '</g>',
  // Bamboo: two stems and leaves
  '<path d="M9 3v18M15 5v16" stroke="currentColor" stroke-width="2.2" fill="none"/><path d="M9 8c-4-1-6 1-7 3 3 0 5-1 7-3Zm6 3c4-2 6 0 7 2-3 0-5-.5-7-2Zm-6 4c3 .5 5 2.5 5 4.5-2.5-.5-4.5-2-5-4.5Z"/>',
  // Paulownia: three stems of blossoms over leaves
  '<path d="M3 15c4-4 14-4 18 0-3 3-6 4-9 4s-6-1-9-4Z"/><g>' + [7, 12, 17].map((x) => `<circle cx="${x}" cy="${x === 12 ? 4 : 6}" r="1.6"/><circle cx="${x}" cy="${x === 12 ? 7.4 : 9.2}" r="1.6"/>`).join('') + '</g>',
  // Crane: wings round a body
  '<path d="M12 4c-1 0-2 1-2 2l2 2 2-2c0-1-1-2-2-2Z"/><path d="M12 8c-5 0-9 3-10 8 4-2 7-2 10 2 3-4 6-4 10-2-1-5-5-8-10-8Z"/>',
  // Plum blossom: five round petals
  '<g>' + [0, 72, 144, 216, 288].map((a) => `<circle transform="rotate(${a} 12 12)" cx="12" cy="6.2" r="4"/>`).join('') + '</g><circle cx="12" cy="12" r="2.2" fill="var(--ebv-bg)"/>',
  // Waves: three crests
  '<path d="M2 18c3-6 7-6 10 0M12 18c3-6 7-6 10 0M7 11c3-6 7-6 10 0" stroke="currentColor" stroke-width="2.4" fill="none"/>',
]

export function crestSvg(i: number, colour = 'currentColor'): string {
  return `<svg viewBox="0 0 24 24" aria-hidden="true" style="color:${colour};fill:${colour}">${CREST_SVG[i] ?? CREST_SVG[0]}</svg>`
}

/** A small standing soldier in the squad's two dyes, its crest on the chest (the 2D preview; plan 10.3). */
function figureSvg(s: Squad): string {
  const main = hex(DYES[s.dyes[0]].hex), trim = hex(DYES[s.dyes[1]].hex), el = hex(ELEMENTS[s.element].armor)
  const wide = s.cls === 'vanguard' ? 2 : s.cls === 'shinobi' ? -1.5 : 0
  return `<svg viewBox="0 0 40 52" aria-hidden="true">
    <path d="M10 13 Q20 3 30 13 L28 16 H12Z" fill="${main}" stroke="${trim}" stroke-width="1.4"/>
    <path d="M17 5 L20 1 L23 5" fill="none" stroke="${trim}" stroke-width="1.4"/>
    <circle cx="20" cy="17.5" r="3.6" fill="#d9b48f"/>
    <path d="M${11 - wide} 22 Q20 19 ${29 + wide} 22 L${27 + wide / 2} 37 H${13 - wide / 2}Z" fill="${main}" stroke="${trim}" stroke-width="1.4"/>
    <path d="M${8 - wide} 22 h${5 + wide / 2} v5 h-${6 + wide / 2}Z M${27 + wide / 2} 22 h${5 + wide / 2} l1 5 h-${6 + wide / 2}Z" fill="${trim}"/>
    <path d="M13 37 L12 44 H17 L19 37 M21 37 L23 44 H28 L27 37" fill="${main}" stroke="${trim}" stroke-width="1.2"/>
    <rect x="11" y="44" width="7" height="3" rx="1" fill="#222"/><rect x="22" y="44" width="7" height="3" rx="1" fill="#222"/>
    <g transform="translate(15 24) scale(0.42)" style="color:${trim};fill:${trim}">${CREST_SVG[s.crest]}</g>
    <circle cx="33" cy="6" r="3.4" fill="${el}" stroke="#0008" stroke-width="0.8"/>
    ${s.taisho ? `<path d="M31 9 V30" stroke="#ddd" stroke-width="1"/><path d="M31 9 h7 v8 h-7Z" fill="${trim}"/>` : ''}
    ${s.champion ? '<path d="M3 4 l2 3 2-3 2 3 2-3 v5 H3Z" fill="#e8c23a"/>' : ''}
  </svg>`
}

// ---- the panel ----

let styled = false
function ensureStyles(): void {
  if (styled) return
  styled = true
  const css = document.createElement('style')
  css.id = 'ebv-style'
  css.textContent = `
.ebv-overlay{--ebv-bg:#17161b;position:fixed;inset:0;z-index:40;display:flex;align-items:center;justify-content:center;background:#0009;padding:max(6px,env(safe-area-inset-top)) max(8px,env(safe-area-inset-right)) max(6px,env(safe-area-inset-bottom)) max(8px,env(safe-area-inset-left));font:13px/1.25 system-ui,sans-serif;color:#eee}
.ebv-modal{position:relative;display:flex;flex-direction:column;width:min(1120px,100%);max-height:100%;background:var(--ebv-bg);border:1px solid #4a4452;border-radius:12px;box-shadow:0 10px 40px #000a;overflow:hidden}
.ebv-head,.ebv-foot{display:flex;align-items:center;gap:8px;padding:8px 10px;background:#211f27;flex-wrap:wrap}
.ebv-head h2{margin:0;font-size:15px;font-weight:700;letter-spacing:.02em;white-space:nowrap}
.ebv-foot{border-top:1px solid #3a3541}.ebv-head{border-bottom:1px solid #3a3541}
.ebv-list{overflow-y:auto;padding:6px 8px;display:flex;flex-direction:column;gap:6px;min-height:0;flex:1}
.ebv-row{display:grid;grid-template-columns:44px 1fr;gap:2px 8px;align-items:center;background:#24222b;border:1px solid #37323f;border-radius:9px;padding:5px 7px}
.ebv-fig{grid-row:span 2;width:44px;height:56px}.ebv-fig svg{width:100%;height:100%}
.ebv-line{display:flex;align-items:center;gap:5px;flex-wrap:wrap;min-width:0}
.ebv-input{background:#111015;color:#fff;border:1px solid #4a4452;border-radius:7px;padding:4px 7px;font:inherit;width:9.5em;min-width:0}
.ebv-input.band{width:11em;font-weight:600}
.ebv-chips{display:inline-flex;border:1px solid #3f3a48;border-radius:8px;overflow:hidden}
.ebv-chip{background:#1b1a20;color:#cfcbd6;border:0;border-left:1px solid #3f3a48;padding:4px 7px;font:inherit;font-size:12px;cursor:pointer;display:inline-flex;align-items:center;gap:4px}
.ebv-chip:first-child{border-left:0}
.ebv-chip[aria-pressed=true]{background:#efe6cf;color:#17161b;font-weight:600}
.ebv-chip i{width:9px;height:9px;border-radius:50%;display:inline-block;box-shadow:0 0 0 1px #0007}
.ebv-btn{background:#2e2b36;color:#eee;border:1px solid #4a4452;border-radius:8px;padding:5px 10px;font:inherit;cursor:pointer;white-space:nowrap}
.ebv-btn:hover,.ebv-chip:hover{filter:brightness(1.15)}
.ebv-btn.main{background:#c8402a;border-color:#e2654c;color:#fff;font-weight:700}
.ebv-btn[disabled]{opacity:.45;cursor:default}
.ebv-btn.icon{padding:3px 7px;min-width:28px}
.ebv-step{display:inline-flex;align-items:center;gap:2px}.ebv-step b{min-width:1.6em;text-align:center}
.ebv-sw{width:24px;height:24px;border-radius:6px;border:2px solid #0008;box-shadow:0 0 0 1px #fff3;cursor:pointer;padding:0}
.ebv-crest{width:28px;height:28px;padding:3px;border-radius:7px;background:#1b1a20;border:1px solid #4a4452;color:#efe6cf;cursor:pointer;display:inline-flex}
.ebv-crest svg{width:100%;height:100%}
.ebv-tog[aria-pressed=true]{background:#e8c23a;color:#17161b;border-color:#e8c23a;font-weight:600}
.ebv-cost{margin-left:auto;font-variant-numeric:tabular-nums;color:#cfcbd6;white-space:nowrap}
.ebv-pts{padding:4px 9px;border-radius:999px;background:#2d3a2a;color:#cfe8c4;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}
.ebv-pts.over{background:#5a2222;color:#ffd0c8}
.ebv-slots{margin-left:auto;display:inline-flex;gap:4px;align-items:center}
.ebv-msg{flex:1;min-width:8em;color:#ffb4a6;font-size:12px}
.ebv-msg.ok{color:#bfe3b0}
.ebv-pop{position:absolute;z-index:2;background:#211f27;border:1px solid #5a5462;border-radius:10px;padding:6px;display:grid;grid-template-columns:repeat(6,28px);gap:5px;box-shadow:0 6px 24px #000b}
.ebv-pop.crests{grid-template-columns:repeat(4,34px)}
.ebv-pop .ebv-crest{width:34px;height:34px}
.ebv-share{position:absolute;inset:0;background:#17161bf2;display:flex;flex-direction:column;gap:6px;padding:12px;z-index:3}
.ebv-share textarea{flex:1;min-height:40px;background:#111015;color:#eee;border:1px solid #4a4452;border-radius:8px;font:12px/1.3 ui-monospace,monospace;padding:6px;resize:none}
.ebv-share .ebv-line{gap:8px}
@media (max-height:440px){.ebv-overlay{font-size:12px}.ebv-head,.ebv-foot{padding:5px 8px;gap:6px}.ebv-row{padding:3px 6px;grid-template-columns:36px 1fr}.ebv-fig{width:36px;height:46px}.ebv-chip{padding:3px 6px;font-size:11px}.ebv-btn{padding:4px 8px}.ebv-sw{width:22px;height:22px}.ebv-crest{width:24px;height:24px}.ebv-input{padding:3px 6px;width:8.5em}.ebv-list{gap:4px;padding:4px 6px}.ebv-head h2{font-size:13px}}
`
  document.head.append(css)
}

/**
 * Open the Army Builder over the menu. `onDone(warband)` runs when the player presses Use (the design is saved
 * and picked) or with null on Cancel / Escape.
 */
export function openArmyBuilder(onDone?: (w: Warband | null) => void): void {
  if (document.getElementById('ebv-overlay')) return
  ensureStyles()
  const store = loadStore()
  const points = accountPoints()
  let slot = store.use
  // edits happen on copies; Save / Use write them back
  const drafts: Warband[] = store.designs.map((w) => structuredClone(w))
  let w = drafts[slot]
  const blur = document.activeElement as HTMLElement | null

  const overlay = document.createElement('div')
  overlay.id = 'ebv-overlay'
  overlay.className = 'ebv-overlay'
  overlay.innerHTML = `
    <section class="ebv-modal" role="dialog" aria-modal="true" aria-labelledby="ebv-title">
      <header class="ebv-head">
        <h2 id="ebv-title">War band</h2>
        <button type="button" class="ebv-crest" data-act="banner" aria-label="Banner"></button>
        <input class="ebv-input band" data-f="band" maxlength="${WARBAND.name.max}" spellcheck="false" aria-label="War band name">
        <span class="ebv-pts" aria-live="polite"></span>
        <span class="ebv-slots" role="tablist" aria-label="Designs"></span>
      </header>
      <div class="ebv-list"></div>
      <footer class="ebv-foot">
        <button type="button" class="ebv-btn" data-act="add">+ Squad</button>
        <button type="button" class="ebv-btn" data-act="share">Share code</button>
        <span class="ebv-msg" aria-live="polite"></span>
        <button type="button" class="ebv-btn" data-act="cancel">Cancel</button>
        <button type="button" class="ebv-btn" data-act="save">Save</button>
        <button type="button" class="ebv-btn main" data-act="use">Use</button>
      </footer>
    </section>`
  const q = <T extends HTMLElement>(sel: string) => overlay.querySelector<T>(sel)!
  const modal = q('.ebv-modal')
  const list = q('.ebv-list')
  const msg = q('.ebv-msg')
  const bandIn = q<HTMLInputElement>('[data-f="band"]')
  let pop: HTMLElement | null = null
  let share: HTMLElement | null = null

  const say = (text: string, ok = false) => {
    msg.textContent = text
    msg.className = ok ? 'ebv-msg ok' : 'ebv-msg'
  }

  const paintHead = () => {
    const cost = warbandCost(w)
    const pts = q('.ebv-pts')
    pts.textContent = cost > points ? `${cost - points} over · ${cost} of ${points} points` : `${points - cost} of ${points} points left`
    pts.classList.toggle('over', cost > points)
    q('[data-act="banner"]').innerHTML = crestSvg(w.banner)
    if (document.activeElement !== bandIn) bandIn.value = w.name
    const slots = q('.ebv-slots')
    slots.innerHTML = ''
    for (let k = 0; k < WARBAND.designs; k++) {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'ebv-chip'
      b.dataset.slot = String(k)
      b.setAttribute('role', 'tab')
      b.setAttribute('aria-pressed', String(k === slot))
      b.textContent = drafts[k] ? `${k + 1}` : `${k + 1} +`
      b.title = drafts[k] ? drafts[k].name : 'New design'
      slots.append(b)
    }
    const problem = warbandProblem(w, points)
    q<HTMLButtonElement>('[data-act="use"]').disabled = !!problem
    q<HTMLButtonElement>('[data-act="add"]').disabled = w.squads.length >= WARBAND.squads
    if (problem) say(problem)
    else if (!msg.classList.contains('ok')) say('')
  }

  const chips = <T extends string>(field: string, k: number, opts: readonly T[], now: T, label: (o: T) => string) =>
    `<span class="ebv-chips" role="group">${opts
      .map((o) => `<button type="button" class="ebv-chip" data-k="${k}" data-f="${field}" data-v="${o}" aria-pressed="${o === now}">${label(o)}</button>`)
      .join('')}</span>`

  const paintList = () => {
    list.innerHTML = ''
    w.squads.forEach((s, k) => {
      const row = document.createElement('div')
      row.className = 'ebv-row'
      row.innerHTML = `
        <div class="ebv-fig">${figureSvg(s)}</div>
        <div class="ebv-line">
          <input class="ebv-input" data-k="${k}" data-f="name" value="${esc(s.name)}" maxlength="${WARBAND.name.max}" spellcheck="false" aria-label="Squad ${k + 1} name">
          ${chips('element', k, ORDER, s.element, (e) => `<i style="background:${hex(ELEMENTS[e].armor)}"></i>${ELEMENTS[e].name}`)}
          ${chips('cls', k, SQUAD_CLASSES, s.cls, (c) => `${CLASSES[c].name} <small>${WARBAND.cost[c]}</small>`)}
          <span class="ebv-step" role="group" aria-label="Soldiers"><button type="button" class="ebv-btn icon" data-k="${k}" data-act="less" aria-label="Fewer"${s.size <= WARBAND.size[0] ? ' disabled' : ''}>−</button><b>${s.size}</b><button type="button" class="ebv-btn icon" data-k="${k}" data-act="more" aria-label="More"${s.size >= WARBAND.size[1] ? ' disabled' : ''}>+</button></span>
        </div>
        <div class="ebv-line">
          <button type="button" class="ebv-sw" data-k="${k}" data-act="dye0" style="background:${hex(DYES[s.dyes[0]].hex)}" aria-label="Armour dye: ${DYES[s.dyes[0]].name}" title="Armour: ${DYES[s.dyes[0]].name}"></button>
          <button type="button" class="ebv-sw" data-k="${k}" data-act="dye1" style="background:${hex(DYES[s.dyes[1]].hex)}" aria-label="Trim dye: ${DYES[s.dyes[1]].name}" title="Trim: ${DYES[s.dyes[1]].name}"></button>
          <button type="button" class="ebv-crest" data-k="${k}" data-act="crest" aria-label="Crest: ${CRESTS[s.crest]}" title="${CRESTS[s.crest]}">${crestSvg(s.crest)}</button>
          <button type="button" class="ebv-btn ebv-tog" data-k="${k}" data-act="taisho" aria-pressed="${s.taisho}" title="${esc(CLASSES.taisho.blurb)}">Taishō +${WARBAND.taisho - WARBAND.cost[s.cls]}</button>
          <button type="button" class="ebv-btn ebv-tog" data-k="${k}" data-act="champion" aria-pressed="${s.champion}" title="A named full captain leads the squad">Champion +${WARBAND.champion}</button>
          ${chips('order', k, SQUAD_ORDERS, s.order, (o) => ORDER_NAME[o])}
          <span class="ebv-cost">${squadCost(s)} pts</span>
          <button type="button" class="ebv-btn icon" data-k="${k}" data-act="remove" aria-label="Remove ${esc(s.name)}"${w.squads.length <= 1 ? ' disabled' : ''}>✕</button>
        </div>`
      list.append(row)
    })
    paintHead()
  }

  const closePop = () => {
    pop?.remove()
    pop = null
  }

  const openPop = (anchor: HTMLElement, kind: 'dye0' | 'dye1' | 'crest' | 'banner', k: number) => {
    closePop()
    pop = document.createElement('div')
    pop.className = kind === 'crest' || kind === 'banner' ? 'ebv-pop crests' : 'ebv-pop'
    pop.setAttribute('role', 'listbox')
    if (kind === 'crest' || kind === 'banner') {
      CRESTS.forEach((name, i) => {
        const b = document.createElement('button')
        b.type = 'button'
        b.className = 'ebv-crest'
        b.title = name
        b.setAttribute('aria-label', name)
        b.innerHTML = crestSvg(i)
        b.addEventListener('click', () => {
          if (kind === 'banner') w.banner = i
          else w.squads[k].crest = i
          closePop()
          paintList()
          anchorFocus(kind, k)
        })
        pop!.append(b)
      })
    } else {
      const which = kind === 'dye0' ? 0 : 1
      DYES.forEach((d, i) => {
        const b = document.createElement('button')
        b.type = 'button'
        b.className = 'ebv-sw'
        b.style.background = hex(d.hex)
        b.title = d.name
        b.setAttribute('aria-label', d.name)
        b.addEventListener('click', () => {
          w.squads[k].dyes[which] = i
          closePop()
          paintList()
          anchorFocus(kind, k)
        })
        pop!.append(b)
      })
    }
    modal.append(pop)
    // under the button, kept inside the panel
    const r = anchor.getBoundingClientRect(), m = modal.getBoundingClientRect()
    const pw = pop.offsetWidth, ph = pop.offsetHeight
    let x = r.left - m.left, y = r.bottom - m.top + 4
    if (x + pw > m.width - 6) x = m.width - pw - 6
    if (y + ph > m.height - 6) y = r.top - m.top - ph - 4
    pop.style.left = `${Math.max(6, x)}px`
    pop.style.top = `${Math.max(6, y)}px`
    pop.querySelector<HTMLElement>('button')?.focus()
  }

  const anchorFocus = (act: string, k: number) => {
    const sel = act === 'banner' ? '[data-act="banner"]' : `[data-act="${act}"][data-k="${k}"]`
    overlay.querySelector<HTMLElement>(sel)?.focus()
  }

  const openShare = () => {
    share = document.createElement('div')
    share.className = 'ebv-share'
    share.innerHTML = `
      <div class="ebv-line"><b>Share this war band</b><span style="flex:1"></span><button type="button" class="ebv-btn" data-act="copy">Copy</button></div>
      <textarea readonly aria-label="This war band's code"></textarea>
      <div class="ebv-line"><b>Load a war band from a code</b><span class="ebv-msg" data-share-msg></span></div>
      <textarea data-paste placeholder="EBW1-…" spellcheck="false" aria-label="Paste a code"></textarea>
      <div class="ebv-line"><span style="flex:1"></span><button type="button" class="ebv-btn" data-act="unshare">Back</button><button type="button" class="ebv-btn main" data-act="load">Load into this design</button></div>`
    share.querySelector('textarea')!.value = encodeWarband(w)
    modal.append(share)
    share.querySelector<HTMLElement>('[data-act="copy"]')!.focus()
  }

  const closeShare = () => {
    share?.remove()
    share = null
    q<HTMLElement>('[data-act="share"]').focus()
  }

  const close = (result: Warband | null) => {
    document.removeEventListener('keydown', onKey, true)
    overlay.remove()
    blur?.focus?.()
    onDone?.(result)
  }

  const commit = (use: boolean) => {
    const designs = drafts.filter(Boolean)
    const at = designs.indexOf(w)
    const s: WarbandStore = { designs, use: use ? at : Math.min(store.use, designs.length - 1) }
    saveStore(s)
    if (use) store.use = at
  }

  const onKey = (e: KeyboardEvent) => {
    // capture phase: keys typed here never reach the game (WASD in a name box)
    e.stopImmediatePropagation()
    if (e.key !== 'Escape') return
    e.preventDefault()
    if (pop) {
      closePop()
      return
    }
    if (share) {
      closeShare()
      return
    }
    close(null)
  }
  document.addEventListener('keydown', onKey, true)

  overlay.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement
    if (t.dataset.f === 'band') w.name = tidyBandName(t.value) || ''
    else if (t.dataset.f === 'name') {
      const s = w.squads[Number(t.dataset.k)]
      s.name = tidyBandName(t.value)
      const fig = t.closest('.ebv-row')?.querySelector('.ebv-fig')
      if (fig) fig.innerHTML = figureSvg(s)
    }
    say('')
    paintHead()
  })
  // the tidied name back into the box when it loses focus
  overlay.addEventListener('focusout', (e) => {
    const t = e.target as HTMLInputElement
    if (t.dataset.f === 'band') t.value = w.name
    if (t.dataset.f === 'name') t.value = w.squads[Number(t.dataset.k)]?.name ?? t.value
  })

  overlay.addEventListener('pointerdown', (e) => {
    if (pop && !pop.contains(e.target as Node)) closePop()
    e.stopPropagation()
  })

  overlay.addEventListener('click', async (e) => {
    e.stopPropagation()
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act],[data-f][data-v],[data-slot]')
    if (!el || (el as HTMLButtonElement).disabled) return
    const k = Number(el.dataset.k ?? -1)
    const s = w.squads[k]
    if (el.dataset.slot) {
      let n = Number(el.dataset.slot)
      // an empty slot starts as a copy of the design on screen (slots fill in order, no gaps)
      if (!drafts[n]) {
        n = drafts.length
        drafts[n] = structuredClone(w)
        drafts[n].name = tidyBandName(`${w.name} ${n + 1}`)
      }
      slot = n
      w = drafts[n]
      say('')
      paintList()
      return
    }
    if (el.dataset.f && el.dataset.v && s) {
      const f = el.dataset.f, v = el.dataset.v
      if (f === 'element') {
        const old = s.element
        s.element = v as ElementId
        // the dyes follow the element unless the player changed them
        const was = newSquad(old, 0).dyes
        if (s.dyes[0] === was[0] && s.dyes[1] === was[1]) s.dyes = newSquad(s.element, 0).dyes
      }
      if (f === 'cls') s.cls = v as Squad['cls']
      if (f === 'order') s.order = v as Squad['order']
      paintList()
      overlay.querySelector<HTMLElement>(`[data-f="${f}"][data-k="${k}"][data-v="${v}"]`)?.focus()
      return
    }
    const act = el.dataset.act
    switch (act) {
      case 'less':
      case 'more':
        s.size = Math.max(WARBAND.size[0], Math.min(WARBAND.size[1], s.size + (act === 'more' ? 1 : -1)))
        paintList()
        anchorFocus(act === 'more' && s.size >= WARBAND.size[1] ? 'less' : act === 'less' && s.size <= WARBAND.size[0] ? 'more' : act, k)
        break
      case 'taisho':
      case 'champion':
        s[act] = !s[act]
        paintList()
        anchorFocus(act, k)
        break
      case 'dye0':
      case 'dye1':
      case 'crest':
      case 'banner':
        if (pop) closePop()
        else openPop(el, act, k)
        break
      case 'remove':
        w.squads.splice(k, 1)
        paintList()
        q<HTMLElement>('[data-act="add"]').focus()
        break
      case 'add': {
        const used = new Set(w.squads.map((x) => x.element))
        const el2 = ORDER.find((x) => !used.has(x)) ?? ORDER[w.squads.length % ORDER.length]
        w.squads.push({ ...newSquad(el2, w.squads.length), size: 2 })
        paintList()
        list.scrollTop = list.scrollHeight
        break
      }
      case 'share':
        openShare()
        break
      case 'unshare':
        closeShare()
        break
      case 'copy': {
        const ta = share?.querySelector('textarea')
        if (!ta) break
        ta.select()
        const m = share!.querySelector<HTMLElement>('[data-share-msg]')!
        try {
          await navigator.clipboard.writeText(ta.value)
          m.textContent = 'Copied.'
        } catch {
          m.textContent = 'Select the code and copy it.'
        }
        m.className = 'ebv-msg ok'
        break
      }
      case 'load': {
        const got = decodeWarband(share?.querySelector<HTMLTextAreaElement>('[data-paste]')?.value ?? '')
        const m = share!.querySelector<HTMLElement>('[data-share-msg]')!
        if ('error' in got) {
          m.textContent = got.error
          m.className = 'ebv-msg'
          break
        }
        drafts[slot] = got.warband
        w = got.warband
        closeShare()
        paintList()
        say(`Loaded "${w.name}" into design ${slot + 1}. Save or Use to keep it.`, true)
        break
      }
      case 'cancel':
        close(null)
        break
      case 'save':
        if (!tidyBandName(w.name)) {
          say('Give your war band a name.')
          break
        }
        commit(false)
        say(`Saved design ${slot + 1}.`, true)
        break
      case 'use':
        if (warbandProblem(w, points)) break
        commit(true)
        close(w)
        break
    }
  })

  document.body.append(overlay)
  paintList()
  bandIn.focus()
}

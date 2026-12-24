// The Moves tab of the settings: puts the moves you like on the buttons you like, five to a page (loadouts.ts).
// Choose a bender, choose a page, tap one of its five buttons and then a move. A move that is on the page already
// changes places. Everything is saved as it is tapped, and the HUD follows at once, also in the middle of a match.
// `ebl5-` CSS (`ebl-` is the loading screen's).

import { FAMILY_CSS, icon, shortName } from './bend-icons.ts'
import { bendKitId } from './bending-input.ts'
import { BEND_MOVES, FAMILY_NAME, type BendKitId } from './bending-moves.ts'
import { KIT_IDS, LOADOUT, addPage, defaultPages, getPages, pageMoves, placeMove, removePage, resetPages, setPages, shiftPage, unplaced } from './loadouts.ts'

const NAMES: Record<BendKitId, string> = { earth: 'Earth', water: 'Water', fire: 'Fire', air: 'Air' }

const CSS = `
${FAMILY_CSS}
.ebl5{display:flex;flex-direction:column;gap:8px;min-height:236px;color:#f3e6c8;font:600 13px/1.2 "Avenir Next","Segoe UI",system-ui,sans-serif}
.ebl5[hidden]{display:none!important}
.ebl5 button{font:inherit;color:inherit;margin:0;min-height:0;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent}
.ebl5 svg{display:block;fill:currentColor}
.ebl5 .l{fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}.ebl5 .t{stroke-width:1.5}
.ebl5 .k{fill:none;stroke:#17130f;stroke-width:1.2;stroke-linejoin:round}
.ebl5-bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px 14px}
.ebl5-set{display:flex;gap:5px}
.ebl5-chip{height:40px;min-width:40px;padding:0 9px;border:1px solid rgba(243,230,200,.25);border-radius:9px;background:rgba(255,244,220,.04)}
.ebl5-chip[aria-pressed=true]{background:color-mix(in srgb,var(--ebs-accent,#e2b84a) 24%,#14110e);border-color:var(--ebs-accent,#e2b84a);color:#fff4dc}
.ebl5-chip:disabled{opacity:.35;cursor:default}
.ebl5-five{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:7px}
.ebl5-slot{position:relative;display:grid;justify-items:center;gap:4px;padding:8px 4px 7px;border:1.5px solid color-mix(in srgb,var(--c) 45%,transparent);border-radius:12px;background:rgba(255,244,220,.05)}
.ebl5-slot svg{width:32px;height:32px;color:var(--c)}
.ebl5-slot b{position:absolute;left:6px;top:6px;min-width:18px;height:18px;border-radius:5px;background:#f4ead2;color:#1a140d;font-size:12px;line-height:18px;text-align:center}
.ebl5-slot[aria-pressed=true]{border-color:#ffe08a;background:color-mix(in srgb,var(--c) 26%,#1b1611);box-shadow:0 0 0 1.5px #ffe08a}
.ebl5-pool{flex:1 1 0;min-height:104px;max-height:min(330px,calc(100dvh - 330px));overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:6px;align-content:start;padding-right:4px;scrollbar-width:thin;scrollbar-color:rgba(243,230,200,.4) transparent}
.ebl5-move{display:flex;align-items:center;gap:8px;min-width:0;height:44px;padding:0 9px 0 7px;border:1px solid rgba(243,230,200,.16);border-radius:10px;background:rgba(255,244,220,.035);text-align:left;touch-action:pan-y!important}
.ebl5-move svg{flex:none;width:26px;height:26px;color:var(--c)}
.ebl5-move span{min-width:0;flex:1}
.ebl5-move small{display:block;margin-top:2px;color:var(--c);font-size:11px;font-weight:600}
.ebl5-move[aria-pressed=true]{border-color:var(--c);background:color-mix(in srgb,var(--c) 18%,#14110e)}
.ebl5-move i{flex:none;font-style:normal;font-size:11px;color:#c9bda2}
.ebl5-say{min-height:16px;font-size:12.5px;font-weight:500;color:#d8ccb2}
.ebl5 button:focus-visible{outline:2px solid #ffe08a;outline-offset:1px}
@media (max-height:500px){
  .ebl5{gap:5px;min-height:216px}
  .ebl5-chip{height:36px;min-width:36px}
  .ebl5-slot{grid-template-columns:auto 1fr;align-items:center;justify-items:start;gap:6px;height:46px;padding:0 5px 0 28px;font-size:12px;text-align:left;hyphens:auto}
  .ebl5-slot b{top:13px}
  .ebl5-slot svg{width:24px;height:24px}
  .ebl5-pool{max-height:calc(100dvh - 268px);min-height:84px}
  .ebl5-say{font-size:12px;min-height:14px}
}
@media (max-width:560px){.ebl5-slot{display:grid;grid-template-columns:1fr;justify-items:center;height:auto;padding:26px 2px 6px;font-size:11px;text-align:center}.ebl5-slot b{top:5px}}
`

let kit: BendKitId | null = null

export interface LoadoutPanel {
  el: HTMLElement
  /** Reset to Default: this bender's pages as a new player gets them */
  reset(): void
}

export function makeLoadoutPanel(): LoadoutPanel {
  if (!document.getElementById('ebl5-css')) {
    const st = document.createElement('style')
    st.id = 'ebl5-css'
    st.textContent = CSS
    document.head.appendChild(st)
  }
  // in a match the bender being played; in the menu the one looked at last
  if (!kit || document.body.dataset.state === 'play') kit = bendKitId()
  let page = 0
  let at = 0
  let said = ''
  const el = document.createElement('div')
  el.className = 'ebl5'

  const draw = (): void => {
    const k = kit as BendKitId
    const pages = getPages(k)
    page = Math.min(page, pages.length - 1)
    const now = pages[page]
    const left = unplaced(k, pages)
    const scroll = el.querySelector('.ebl5-pool')?.scrollTop ?? 0
    const chip = (act: string, label: string, text: string, pressed: boolean | null, off = false): string =>
      `<button type="button" class="ebl5-chip" data-act="${act}" aria-label="${label}" title="${label}"${pressed === null ? '' : ` aria-pressed="${pressed}"`}${off ? ' disabled' : ''}>${text}</button>`
    el.innerHTML = `
      <div class="ebl5-bar">
        <div class="ebl5-set" role="group" aria-label="Warrior">${KIT_IDS.map((id) => chip(`kit:${id}`, `${NAMES[id]} moves`, NAMES[id], id === k)).join('')}</div>
        <div class="ebl5-set" role="group" aria-label="Sets">${pages.map((_, i) => chip(`page:${i}`, `Set ${i + 1}`, pages.length > 4 || innerWidth < 600 ? `${i + 1}` : `Set ${i + 1}`, i === page)).join('')}
          ${chip('add', 'Add a set', '+', null, pages.length >= LOADOUT.maxPages)}
          ${chip('left', `Move set ${page + 1} forward`, '◂', null, page === 0)}
          ${chip('right', `Move set ${page + 1} back`, '▸', null, page === pages.length - 1)}
          ${chip('drop', `Remove set ${page + 1}`, '✕', null, pages.length < 2)}</div>
      </div>
      <div class="ebl5-five" role="group" aria-label="Set ${page + 1}: buttons 1 to 5">${now
        .map((id, i) => `<button type="button" class="ebl5-slot ebe-${BEND_MOVES[id].family}" data-act="slot:${i}" data-move="${id}" aria-pressed="${i === at}" aria-label="Button ${i + 1}: ${BEND_MOVES[id].name}"><b>${i + 1}</b>${icon(id)}<span>${shortName(id)}</span></button>`)
        .join('')}</div>
      <div class="ebl5-say" role="status">${said || (left.length ? `On no set: ${left.map(shortName).join(', ')}.` : `Button ${at + 1} is chosen: tap the move you want on it.`)}</div>
      <div class="ebl5-pool" role="group" aria-label="All moves">${pageMoves(k)
        .map((id) => {
          const m = BEND_MOVES[id]
          const on = pages.flatMap((p, i) => (p.includes(id) ? [i + 1] : []))
          return `<button type="button" class="ebl5-move ebe-${m.family}" data-act="move:${id}" aria-pressed="${now.includes(id)}" title="${m.note.replace(/"/g, '&quot;')}">${icon(id)}<span>${shortName(id)}<small>${FAMILY_NAME[m.family]}</small></span><i>${on.length ? `set ${on.join(', ')}` : ''}</i></button>`
        })
        .join('')}</div>`
    ;(el.querySelector('.ebl5-pool') as HTMLElement).scrollTop = scroll
  }

  el.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('[data-act]')
    if (!b || b.disabled) return
    const k = kit as BendKitId
    const [act, arg] = (b.dataset.act as string).split(':')
    const pages = getPages(k)
    said = ''
    if (act === 'kit') {
      kit = arg as BendKitId
      page = at = 0
      el.querySelector('.ebl5-pool')?.scrollTo(0, 0)
    } else if (act === 'page') {
      page = +arg
      at = 0
    } else if (act === 'slot') at = +arg
    else if (act === 'add') {
      setPages(k, addPage(k, pages))
      page = pages.length
      at = 0
    } else if (act === 'drop') setPages(k, removePage(pages, page))
    else if (act === 'left' || act === 'right') {
      const by = act === 'left' ? -1 : 1
      setPages(k, shiftPage(pages, page, by))
      page += by
    } else if (act === 'move') {
      const id = pageMoves(k).find((m) => m === arg)
      if (id) {
        const swapped = pages[page].includes(id) && pages[page][at] !== id
        setPages(k, placeMove(pages, page, at, id))
        said = `${BEND_MOVES[id].name} is on button ${at + 1} of set ${page + 1}${swapped ? '; the two changed places' : ''}.`
        at = (at + 1) % LOADOUT.size
      }
    }
    const act0 = b.dataset.act
    draw()
    // (the button was drawn again: the controller's and the keyboard's place stays on it)
    el.querySelector<HTMLElement>(`[data-act="${act0}"]`)?.focus({ preventScroll: true })
  })
  draw()
  return {
    el,
    reset() {
      resetPages(kit as BendKitId)
      page = at = 0
      said = `${NAMES[kit as BendKitId]} is back to its ${defaultPages(kit as BendKitId).length} default sets.`
      draw()
    },
  }
}

// The title screen of Elemental Bases: the name, Continue / New game, the modes and Settings. It lies over the live main
// menu (src/hub), whose fighter stays in the picture; "Modes" takes it away and shows that menu whole, and "Home" there
// brings it back. It never enters a base or opens Settings by itself: the host does.
import { FACTION_COLORS, FACTION_IDS, toElement, type FactionId } from '../core/index.ts'
import { createFactionPicker, emblemSvg, type FactionPicker } from '../factions/picker/index.ts'
import { loadBasesSave, writeBasesSave } from '../factions/save/index.ts'
import { applyBrand, GAME_NAME, TAGLINE } from './brand.ts'
import { menuActs, routeOf, saveLine, startNew, type MenuAct, type Route } from './routes.ts'
import { addStyles } from './styles.ts'

export interface BasesMenuHost {
  /** Into the base. `fresh`: a new game, so forget what the page still holds of an older base. False: it did not open. */
  enterBase(faction: FactionId, o: { fresh: boolean }): boolean | void
  openSettings(): void
  reduceMotion?(): boolean
}

export interface BasesMenu {
  /** Show the title screen (it is there from the start). */
  open(): void
  /** Show the modes in its place. */
  close(): void
  readonly isOpen: boolean
}

const LABEL: Readonly<Record<MenuAct, string>> = { continue: 'Continue', new: 'New game', modes: 'Modes', settings: 'Settings' }
const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`

/** Put it into #menu. Call once, after `mountHub`. */
export function mountBasesMenu(menu: HTMLElement, host: BasesMenuHost): BasesMenu {
  addStyles()
  applyBrand(menu)

  const root = document.createElement('div')
  root.className = 'ebmn'
  // (a dialog: the hub under it leaves the keys alone, and a controller stays on these buttons)
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-modal', 'true')
  root.setAttribute('aria-label', GAME_NAME)
  root.innerHTML = `<div class="ebmn-col"><h1>${GAME_NAME}</h1><p class="ebmn-tag">${TAGLINE}</p>
    <div class="ebmn-signs" aria-hidden="true">${FACTION_IDS.map((f) => `<span data-sign="${f}" style="--e:${hex(FACTION_COLORS[f].accent)}">${emblemSvg(f)}</span>`).join('')}</div>
    <p class="ebmn-line" role="status"></p>
    <div class="ebmn-acts"></div></div>`
  const line = root.querySelector<HTMLElement>('.ebmn-line')!
  const acts = root.querySelector<HTMLElement>('.ebmn-acts')!

  let asking = false
  let drawn = ''
  let faction: FactionId | null = loadBasesSave().faction

  function button(id: string, text: string, press: () => void, main = false): HTMLButtonElement {
    const b = document.createElement('button')
    b.type = 'button'
    b.dataset.act = id
    b.textContent = text
    b.classList.toggle('main', main)
    b.addEventListener('click', press)
    return b
  }

  /** Draw what the save says now; nothing to do while it says the same. */
  function refresh(): void {
    const save = loadBasesSave()
    const key = `${asking} ${saveLine(save)}`
    if (key === drawn) return
    drawn = key
    if (save.faction !== faction) {
      faction = save.faction
      // the fighter on the stage puts on the new faction
      if (faction) menu.querySelector<HTMLElement>(`.ebhub-els [data-el="${toElement(faction)}"]`)?.click()
    }
    root.style.setProperty('--c', faction ? hex(FACTION_COLORS[faction].accent) : '#e2b84a')
    for (const s of root.querySelectorAll<HTMLElement>('[data-sign]')) s.classList.toggle('on', s.dataset.sign === faction)
    line.textContent = asking ? `Start over? This base is lost for good: ${saveLine(save)}. Coins, looks and mode records stay.` : saveLine(save)
    const list = asking ? [] : menuActs(save)
    acts.className = `ebmn-acts${asking ? ' two' : list.length === 3 ? ' pair' : ''}`
    acts.replaceChildren(
      ...(asking
        ? [button('keep', 'Keep my base', () => ask(false)), button('over', 'Start over', pick)]
        : list.map((a, i) => button(a, LABEL[a], () => go(routeOf(a, loadBasesSave())), i === 0))),
    )
  }

  function ask(on: boolean): void {
    asking = on
    refresh()
    acts.querySelector<HTMLElement>(on ? '[data-act="keep"]' : '[data-act="new"]')?.focus({ preventScroll: true })
  }

  function go(r: Route): void {
    if (r.to === 'confirm') ask(true)
    else if (r.to === 'picker') pick()
    else if (r.to === 'modes') close()
    else if (r.to === 'settings') host.openSettings()
    else if (host.enterBase(r.faction, { fresh: r.fresh }) === false) {
      line.textContent = 'The base did not open. Try again.'
    }
  }

  function pick(): void {
    // (made anew each time, and taken off the page after: Settings has a picker of its own)
    const picker: FactionPicker = createFactionPicker({
      reduceMotion: host.reduceMotion?.(),
      onChoose: (f) => {
        picker.destroy()
        const { save, route } = startNew(f)
        writeBasesSave(save)
        asking = false
        refresh()
        go(route)
      },
      // the old base is untouched until a faction is chosen
      onCancel: () => {
        picker.destroy()
        ask(false)
      },
    })
    picker.open({ canCancel: true })
  }

  const isOpen = (): boolean => menu.classList.contains('ebmn-on')
  function open(): void {
    asking = false
    refresh()
    menu.classList.add('ebmn-on')
  }
  function close(): void {
    menu.classList.remove('ebmn-on')
    home.focus({ preventScroll: true })
  }

  /** On the screen with nothing over it. */
  function onTop(): boolean {
    if (!isOpen() || document.body.dataset.state !== 'menu' || document.getElementById('boot')?.hidden === false) return false
    if (document.querySelector('.ebi, #ebcd-overlay')) return false
    const up = [...document.querySelectorAll('[aria-modal="true"]')].filter((d) => d.getClientRects().length > 0)
    return up[up.length - 1] === root
  }

  // before the classic menu's number keys hear them
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || !onTop()) return
    if (e.key === 'Escape' && asking) ask(false)
    else if (e.key === 'Enter' && !e.repeat && !asking && document.activeElement === document.body) acts.querySelector<HTMLElement>('.main')?.click()
    else if (!/^Digit[1-9]$/.test(e.code)) return
    e.preventDefault()
    e.stopImmediatePropagation()
  }, true)

  const home = document.createElement('button')
  home.type = 'button'
  home.dataset.act = 'home'
  home.textContent = 'Home'
  home.addEventListener('click', () => {
    open()
    acts.querySelector<HTMLElement>('button')?.focus({ preventScroll: true })
  })
  menu.querySelector('.ebhub-foot')?.append(home)

  // The save can change under it: a faction picked in Settings, gold won in a match. Both end with a layer going away or
  // the page's state changing.
  // (told after the click that did it is through, so the save is written by then)
  const watch = new MutationObserver(() => {
    if (isOpen() && document.body.dataset.state === 'menu') refresh()
  })
  watch.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-state', 'hidden'] })

  menu.prepend(root)
  open()
  return { open, close, get isOpen() { return isOpen() } }
}

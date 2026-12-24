// The showcase's bar: four factions, a slider for the tiers, another city of the same kind, the tour and the level-up.
// It lies over the whole page, so the picture can be turned and pinched anywhere outside it.
import { FACTION_IDS, FACTION_NAMES } from '../../core/index.ts'
import { emblemSvg } from '../../factions/picker/index.ts'
import { button, createCaption, el, type Caption } from './caption.ts'
import type { CityShowcaseController, ShowcaseState } from './showcase.ts'
import { addStyles, paint } from './styles.ts'
import { SHOWCASE_TIERS, TIER_NAMES } from './types.ts'

export interface ShowcaseBarOptions {
  controller: CityShowcaseController
  /** The page's body by default. */
  parent?: HTMLElement
  /** Shows a Close button and lets Escape close; the host disposes of the bar and the controller. */
  onClose?: () => void
}

export interface ShowcaseBar {
  readonly root: HTMLElement
  setVisible(on: boolean): void
  dispose(): void
}

export function createShowcaseBar(o: ShowcaseBarOptions): ShowcaseBar {
  addStyles(document)
  const c = o.controller
  const root = el('div', 'ebfv-root')
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-label', 'City showcase')
  const surface = el('div', 'ebfv-surface')

  const head = el('div', 'ebfv-head')
  const title = el('div', 'ebfv-title')
  const status = el('div', 'ebfv-line')
  status.setAttribute('role', 'status')
  const again = button('ebfv-btn', 'Try again', () => c.retry())
  head.append(title, status, again)

  const bar = el('div', 'ebfv-bar')
  const picks = el('div', 'ebfv-picks')
  picks.setAttribute('role', 'group')
  picks.setAttribute('aria-label', 'Faction')
  const factions = FACTION_IDS.map((id) => {
    const b = button('ebfv-pick', '', () => c.setFaction(id))
    b.innerHTML = emblemSvg(id)
    b.append(el('span', '', FACTION_NAMES[id]))
    paint(b, id)
    picks.append(b)
    return b
  })

  const tiers = el('label', 'ebfv-tiers')
  const tierName = el('span', 'ebfv-tier')
  const slider = el('input', 'ebfv-slider')
  Object.assign(slider, { type: 'range', min: '1', max: '5', step: '1' })
  slider.setAttribute('aria-label', 'City level')
  slider.addEventListener('input', () => c.setTier(Number(slider.value)))
  const ticks = el('span', 'ebfv-ticks')
  ticks.setAttribute('aria-hidden', 'true')
  for (const t of SHOWCASE_TIERS) ticks.append(el('span', '', String(t)))
  tiers.append(tierName, slider, ticks)

  const acts = el('div', 'ebfv-acts')
  const vary = button('ebfv-btn', 'New layout', () => c.setSeed(c.state.seed + 1))
  const tour = button('ebfv-btn ebfv-main', 'Tour City', () => void c.tour())
  const level = button('ebfv-btn ebfv-main', 'Level Up', () => void c.levelUp())
  acts.append(vary, tour, level)
  const close = o.onClose ? button('ebfv-btn ebfv-close', 'Close', () => o.onClose?.()) : null

  bar.append(picks, tiers, acts)
  root.append(surface, head, bar)
  if (close) root.append(close)
  ;(o.parent ?? document.body).append(root)

  let caption: Caption | null = null
  let wasFlying = false
  const draw = (s: ShowcaseState): void => {
    paint(root, s.faction)
    const flying = s.mode !== 'inspect'
    title.textContent = `${FACTION_NAMES[s.faction]} · ${TIER_NAMES[s.tier]}`
    status.textContent = s.failed ? 'This city could not be built.' : s.loading ? 'Building the city' : `Level ${s.tier} of 5`
    again.hidden = !s.failed
    factions.forEach((b, i) => b.setAttribute('aria-pressed', String(FACTION_IDS[i] === s.faction)))
    tierName.textContent = `Level ${s.tier}`
    slider.value = String(s.tier)
    slider.setAttribute('aria-valuetext', `Level ${s.tier}, ${TIER_NAMES[s.tier]}`)
    tour.disabled = s.loading
    level.disabled = s.loading || s.tier === 5
    head.hidden = bar.hidden = flying
    if (close) close.hidden = flying
    if (flying) {
      // One for each flight: the growing city changes its name on the way.
      const name = `${FACTION_NAMES[s.faction]} · ${TIER_NAMES[s.tier]}`
      if (caption && caption.root.dataset.name !== name) {
        caption.dispose()
        caption = null
      }
      if (!caption) {
        caption = createCaption({ parent: root, faction: s.faction, title: name, tier: s.tier, onSkip: () => c.skip() })
        caption.root.dataset.name = name
        // The button that had the focus is gone: keep the keyboard inside.
        caption.root.querySelector('button')?.focus({ preventScroll: true })
      }
      if (s.label) caption.say(s.label)
    } else {
      caption?.dispose()
      caption = null
      if (wasFlying) tour.focus({ preventScroll: true })
    }
    wasFlying = flying
  }

  const off = [c.onChange(draw), c.attach(surface)]
  const key = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape' || root.hidden) return
    if (c.state.mode !== 'inspect') c.skip()
    else if (o.onClose) o.onClose()
    else return
    e.preventDefault()
    e.stopImmediatePropagation()
  }
  document.addEventListener('keydown', key, true)
  // The slider's arrow keys and a button's Space are not the game's.
  const quiet = (e: Event): void => e.stopPropagation()
  root.addEventListener('keydown', quiet)
  draw(c.state)

  return {
    root,
    setVisible(on) {
      root.hidden = !on
    },
    dispose() {
      document.removeEventListener('keydown', key, true)
      for (const f of off) f()
      caption?.dispose()
      root.remove()
    },
  }
}

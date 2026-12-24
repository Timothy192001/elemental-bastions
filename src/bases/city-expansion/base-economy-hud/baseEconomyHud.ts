// The walkable base's economy HUD: pills, badge and floats as one. It is told what the player holds and works out itself
// what came in or went out, so it can never show a gain the wallet did not take. It reads no save and stores nothing.
import { FACTION_COLORS, type FactionId } from '../../core/index.ts'
import { createCityTierBadge } from './cityTierBadge.ts'
import { FLOAT, createFloatingGains, type PagePoint } from './floatingGainToast.ts'
import { createResourceBar } from './resourceBarHud.ts'
import { TIER_NAMES, changeOf, isNothing, queueChange, spokenChange, tidyHoldings, type Caps, type Cause, type CityTier, type Holdings, type ResourceId, type Waiting } from './rules.ts'
import { addStyles, el } from './styles.ts'

export interface BaseEconomyHudOptions {
  faction: FactionId
  holdings: Holdings
  caps?: Caps
  /** 1-5. */
  cityLevel: number
  /** Makes the badge a button (44 px of touch), say for the upgrade screen. Without it the whole HUD lets touches through. */
  onCity?: () => void
  /** The page's body by default. */
  parent?: HTMLElement
  /** Left out: the device's own setting. */
  reduceMotion?: () => boolean
}

export interface BaseEconomyHud {
  readonly root: HTMLElement
  readonly cityTier: CityTier
  /**
   * What the player holds now; what is left out stays. With a `cause` the difference floats, out of `at` if the place is
   * in view. Without one the numbers are only put right (a save loaded, another base).
   */
  update(holdings: Partial<Holdings>, cause?: Cause | null, at?: PagePoint | null): void
  setCaps(caps: Caps): void
  setCityLevel(level: number): void
  setFaction(faction: FactionId): void
  /** Away under a full-screen panel. What happens meanwhile is shown when it is back. */
  setVisible(on: boolean): void
  destroy(): void
}

const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`
const COLORS: Readonly<Record<ResourceId, string>> = { gold: '#f2c14e', stone: '#c3cad0', timber: '#d99a5b', elementalShards: 'var(--ebeh-accent)' }

export function createBaseEconomyHud(options: BaseEconomyHudOptions): BaseEconomyHud {
  addStyles(document)
  const still = (): boolean => options.reduceMotion?.() ?? matchMedia('(prefers-reduced-motion: reduce)').matches
  const root = el('div', 'ebeh-root')
  const strip = el('div', 'ebeh-strip')
  strip.setAttribute('role', 'group')
  strip.setAttribute('aria-label', 'City and resources')
  const said = el('div', 'ebeh-said')
  said.setAttribute('role', 'status')
  root.append(strip, said)

  const badge = createCityTierBadge(strip, options.cityLevel, options.onCity)
  const bar = createResourceBar(strip, COLORS)
  const floats = createFloatingGains({ root, colors: COLORS, place: bar.place, touch: (id) => still() || bar.bump(id), still })

  let held = tidyHoldings(options.holdings)
  let caps = options.caps ?? {}
  let level = options.cityLevel
  let waiting: Waiting[] = []
  let timer = 0

  function setFaction(f: FactionId): void {
    root.style.setProperty('--ebeh-accent', hex(FACTION_COLORS[f].accent))
  }

  function float(w: Waiting, at: PagePoint | null): void {
    root.classList.toggle('ebeh-still', still())
    floats.show(w.cause, w.change, at)
    said.textContent = spokenChange(w.cause, w.change)
  }

  /** What happened while it was away, one cause after another. */
  function catchUp(): void {
    timer = 0
    const next = waiting.shift()
    if (!next) return
    float(next, null)
    if (waiting.length) timer = window.setTimeout(catchUp, FLOAT.gapMs)
  }

  function setCity(): void {
    if (badge.set(level, !still())) said.textContent = `City Level ${badge.tier}: ${TIER_NAMES[badge.tier]}`
  }

  setFaction(options.faction)
  bar.show(held, caps, false)
  ;(options.parent ?? document.body).append(root)

  return {
    root,
    get cityTier() {
      return badge.tier
    },
    update(holdings, cause = null, at = null) {
      const before = held
      held = tidyHoldings({ ...held, ...holdings })
      const change = changeOf(before, held)
      if (root.hidden) {
        if (cause) waiting = queueChange(waiting, cause, change)
        return
      }
      bar.show(held, caps, !still())
      if (cause && !isNothing(change)) float({ cause, change }, at)
    },
    setCaps(next) {
      caps = next
      if (!root.hidden) bar.show(held, caps, !still())
    },
    setCityLevel(next) {
      level = next
      if (!root.hidden) setCity()
    },
    setFaction,
    setVisible(on) {
      if (on === !root.hidden) return
      root.hidden = !on
      if (on) {
        bar.show(held, caps, !still())
        setCity()
        if (waiting.length) timer = window.setTimeout(catchUp, 250)
      } else {
        clearTimeout(timer)
        floats.clear()
      }
    },
    destroy() {
      clearTimeout(timer)
      floats.clear()
      bar.destroy()
      root.remove()
    },
  }
}

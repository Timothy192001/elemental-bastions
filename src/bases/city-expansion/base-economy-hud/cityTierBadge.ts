// The city's badge: its level in a battlemented shield, its name, and one pip for each of the five tiers.
import { CITY_TIERS, TIER_NAMES, cityTier, type CityTier } from './rules.ts'
import { el } from './styles.ts'

const SHIELD = '<svg viewBox="0 0 24 24" fill="currentColor" fill-opacity=".38" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 3h3.8v2h2.8V3h3.8v2h2.8V3h3.8v9.2c0 4.7-3.5 7.7-8.5 9.5-5-1.8-8.5-4.8-8.5-9.5Z"/></svg>'

export interface CityTierBadge {
  readonly tier: CityTier
  /** True if the city stands higher than before. */
  set(level: number, celebrate: boolean): boolean
}

export function createCityTierBadge(strip: HTMLElement, level: number, onPress?: () => void): CityTierBadge {
  const root = el(onPress ? 'button' : 'div', 'ebeh-city')
  if (root instanceof HTMLButtonElement) {
    root.type = 'button'
    root.addEventListener('click', () => onPress?.())
  } else root.setAttribute('role', 'img')
  const crest = el('span', 'ebeh-crest')
  crest.innerHTML = SHIELD
  const number = el('b', '')
  crest.append(number)
  const words = el('span', 'ebeh-words')
  const name = el('span', 'ebeh-name')
  const pips = el('span', 'ebeh-pips')
  const dots = CITY_TIERS.map(() => el('i', ''))
  pips.append(...dots)
  words.append(name, pips)
  root.append(crest, words)
  strip.append(root)

  let tier = cityTier(level)
  function draw(): void {
    number.textContent = String(tier)
    name.textContent = TIER_NAMES[tier]
    dots.forEach((d, i) => d.classList.toggle('on', i < tier))
    root.setAttribute('aria-label', `City Level ${tier} of 5: ${TIER_NAMES[tier]}`)
  }
  draw()

  return {
    get tier() {
      return tier
    },
    set(next, celebrate) {
      const before = tier
      tier = cityTier(next)
      if (tier === before) return false
      draw()
      if (celebrate && tier > before) {
        const glow = '0 0 0 0 var(--ebeh-accent)'
        root.animate([{ boxShadow: glow }, { boxShadow: '0 0 18px 3px var(--ebeh-accent)', offset: 0.25 }, { boxShadow: '0 0 26px 8px transparent' }], { duration: 1400, easing: 'ease-out' })
        crest.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.5) rotate(-6deg)', offset: 0.25 }, { transform: 'scale(1)' }], { duration: 700, easing: 'ease-out' })
        dots[tier - 1].animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: 500, delay: 250, fill: 'backwards', easing: 'ease-out' })
      }
      return tier > before
    },
  }
}

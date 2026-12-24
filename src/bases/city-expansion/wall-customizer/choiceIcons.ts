// The small pictures on the customizer's tiles, as SVG text. Pure.
import type { StyleField, WallStyle } from './wallStylePresets.ts'
import { clothOf, crestOf, glowOf, masonryOf, roofToneOf, threadOf, CRESTS } from './wallStylePresets.ts'

const css = (c: number): string => `#${c.toString(16).padStart(6, '0')}`
const svg = (inner: string): string => `<svg viewBox="0 0 48 48" aria-hidden="true">${inner}</svg>`
const p = (d: string, fill: string, extra = ''): string => `<path d="${d}" fill="${fill}"${extra}/>`
const IRON = '#85888f'

const TOOTH: Readonly<Record<string, (x: number) => string>> = {
  square: (x) => `M${x} 26V13H${x + 11}V26Z`,
  forked: (x) => `M${x} 26V10L${x + 4} 12L${x + 5.5} 17L${x + 7} 12L${x + 11} 10V26Z`,
  rounded: (x) => `M${x} 26V18A5.500 5.500 0 0 1 ${x + 11} 18V26Z`,
  pointed: (x) => `M${x} 26V17L${x + 5.5} 9L${x + 11} 17V26Z`,
}
const ROOF: Readonly<Record<string, string>> = {
  spire: 'M8 26Q18 22 24 4Q30 22 40 26Z',
  dome: 'M9 26Q6 14 18 11Q23 9 24 3Q25 9 30 11Q42 14 39 26Z',
  tiered: 'M6 26L14 18H34L42 26ZM14 16L20 11L24 4L28 11L34 16Z',
  broad: 'M3 26Q16 22 24 12Q32 22 45 26Z',
  open: '',
}
const TOWER: Readonly<Record<string, string>> = {
  round: 'M24 8A16 16 0 1 1 23.900 8ZM24 14A10 10 0 1 0 24.100 14Z',
  eight: 'M17 8H31L40 17V31L31 40H17L8 31V17ZM19.500 14L14 19.500V28.500L19.500 34H28.500L34 28.500V19.500L28.500 14Z',
  square: 'M9 9H39V39H9ZM15 15V33H33V15Z',
}
const CUT: Readonly<Record<string, string>> = {
  straight: 'M13 6H35V42H13Z', swallow: 'M13 6H35V42L24 33L13 42Z', point: 'M13 6H35V34L24 43L13 34Z',
}
const ARCH = 'M10 44V22A14 14 0 0 1 38 22V44Z'
const GATE: Readonly<Record<string, (s: WallStyle) => string>> = {
  banded: (s) => p(ARCH, '#7b5535') + p('M10 24H38V27H10ZM10 35H38V38H10Z', IRON) + dots(s, [25.5, 36.5]),
  plated: () => p(ARCH, '#70737a') + p('M23 9H25V44H23ZM10 23H38V24.500H10ZM10 33H38V34.500H10Z', '#34363b'),
  lattice: () => p('M10 44V22L13 14V44ZM17 44V10L20 8.500V44ZM24 44V8H27V44ZM31 44V10L34 13V44ZM10 22H38V25H10ZM10 32H38V35H10Z', IRON),
  crested: (s) => p(ARCH, '#7b5535') + `<circle cx="24" cy="27" r="9" fill="${css(threadOf(s).color)}"/><circle cx="24" cy="27" r="6.500" fill="#4a4c52"/>`,
}
const dots = (s: WallStyle, ys: number[]): string => ys.flatMap((y) => [14, 21, 27, 34].map((x) => `<circle cx="${x}" cy="${y}" r="1" fill="${css(threadOf(s).color)}"/>`)).join('')
const LIGHT = 'M24 4C29 11 31 15 28 20C26 23 22 23 20 20C17 15 20 11 24 4Z'
const BEACON: Readonly<Record<string, string>> = {
  bowl: 'M10 21H38Q36 31 27 32V38H32V43H16V38H21V32Q12 31 10 21Z',
  cage: 'M14 40H34V44H14ZM14 14H16.500V40H14ZM22.700 8H25.300V40H22.700ZM31.500 14H34V40H31.500ZM14 25H34V27.500H14ZM15 14L23 6H25L33 14L31 15L24 9L17 15Z',
  pillar: 'M20 27H28V40H33V44H15V40H20ZM11 14L14 13Q14 22 20 24V27Q11 25 11 14ZM37 14L34 13Q34 22 28 24V27Q37 25 37 14Z',
}
const CANNON: Readonly<Record<string, string>> = {
  long: 'M5 20Q5 16 10 16L40 12V10H44V24H40V22L10 27Q5 26 5 20Z',
  mortar: 'M14 30L21 6L38 11L30 34Z',
  tide: 'M4 21Q5 15 12 15H18V28H12Q5 27 4 21ZM19 17L38 16L46 21.500L38 27L19 26Z',
  stone: 'M4 14H40V12H45V29H40V27H4ZM12 14V27H14V14ZM26 14V27H28V14Z',
  flame: 'M4 14H16L20 17V26L16 29H4ZM21 15H23V28H21ZM25 15H27V28H25ZM29 15H31V28H29ZM33 17L43 12V31L33 26Z',
  gale: 'M4 20H18Q32 19 42 7L45 9V34L42 36Q32 24 18 23H4Z',
}

/** What one choice of a field looks like in the player's present look. Empty where the tile shows a colour instead. */
export function choiceIcon(field: StyleField, id: string, s: WallStyle): string {
  const stone = css(masonryOf(s).tones[0])
  const thread = css(threadOf(s).color)
  const edge = ' stroke="rgba(243,230,200,.4)" stroke-width="1"'
  switch (field) {
    case 'battlement': return svg(p(`${TOOTH[id](3)}${TOOTH[id](18.5)}${TOOTH[id](34)}M2 26H46V40H2Z`, stone, edge))
    case 'tower': return svg(p(TOWER[id], stone, `${edge} fill-rule="evenodd"`))
    case 'roof': return svg(p(id === 'open' ? 'M12 24V18H18V24H21V18H27V24H30V18H36V24Z' : 'M13 26H16V32H13ZM32 26H35V32H32Z', id === 'open' ? stone : '#7b5535', edge) + p('M11 32H37V45H11Z', stone, edge) + p(ROOF[id], css(roofToneOf(s).color), edge) + (id === 'open' ? p('M12 24H36V32H12Z', stone, edge) : ''))
    case 'gate': return svg(GATE[id](s))
    case 'beacon': return svg(p(LIGHT, css(glowOf(s).color)) + p(BEACON[id], IRON))
    case 'cut': return svg(p(CUT[id], css(clothOf(s).color), ` stroke="${thread}" stroke-width="2"`))
    case 'crest': {
      const c = CRESTS[s.faction].find((k) => k.id === id) ?? crestOf(s)
      return svg(`<rect x="2" y="2" width="44" height="44" rx="5" fill="${css(clothOf(s).color)}"/><g transform="translate(6 6) scale(.36)">${p(c.path, thread, ' fill-rule="evenodd"')}</g>`)
    }
    default: return ''
  }
}

export function cannonIcon(body: string, faction: WallStyle['faction'], barrel: number, bands: number): string {
  return svg(p(CANNON[body === 'signature' ? faction : body], css(barrel), ' fill-rule="evenodd" stroke="rgba(243,230,200,.4)" stroke-width="1"') +
    (body === 'mortar' ? p('M8 36H40V43H8Z', css(bands)) : `<circle cx="13" cy="36" r="6.500" fill="${css(bands)}"/><circle cx="29" cy="36" r="6.500" fill="${css(bands)}"/><circle cx="13" cy="36" r="2" fill="#1a1713"/><circle cx="29" cy="36" r="2" fill="#1a1713"/>`))
}

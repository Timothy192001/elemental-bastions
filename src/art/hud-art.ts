import type { FactionId } from '../bases/core/index.ts'
import { artId, bronze, gradient } from './svg.ts'

// Broad metal silhouettes, polished facets and a bright edge for thumb-sized controls.
const moves = {
  strike: [
    'M8 46L13 32L17 31L17 14L21 11H26V25H28V8H36V24H38V11H45V26H47V16L54 18V34L44 46L42 55H17Z',
    'M9 46L13 33L29 24L37 28L22 39L26 46ZM21 49H43L41 55H18Z',
    'M4 7L15 14L13 20ZM42 3L51 5L48 11ZM56 10L63 9L57 17ZM20 14H24V22H20Z',
  ],
  heavy: [
    'M12 46L30 28L17 15L29 4L55 30L43 42L35 34L17 52ZM5 47L10 42L21 53L16 58Z',
    'M18 15L29 4L34 9L23 20ZM40 37L50 25L55 30L43 42ZM12 46L30 28L32 30L14 48Z',
    'M6 12Q4 29 18 33Q1 33 6 12M34 56L29 47L40 52L46 45L48 52L61 46L54 56ZM55 39L61 33L59 43Z',
  ],
  cast: [
    'M6 39L14 35L28 43L48 36L55 38L37 53L19 56ZM16 22Q15 7 34 4Q18 13 23 23L17 32L10 24ZM47 17Q54 27 41 37Q63 30 54 12Z',
    'M32 8L43 24L32 39L22 24ZM6 39L14 35L28 43L48 36L35 47L21 48Z',
    'M32 11L32 35L24 24ZM46 0L48 8L54 10L48 12L46 18L44 12L38 10L44 8Z',
  ],
  guard: [
    'M32 4L56 13L53 36Q49 50 32 60Q15 50 11 36L8 13ZM32 11L15 17L17 35Q20 44 32 53Q44 44 47 35L49 17Z',
    'M32 14L45 20L43 34L32 49L21 34L19 20Z',
    'M32 14V46L22 33L19 20ZM8 5L10 13L18 15L10 17L8 26L6 17L0 15L6 13Z',
  ],
  dodge: [
    'M3 39Q12 29 26 27L42 20L52 32L60 32L57 38L48 38L41 31L32 41L49 48L43 56L20 47L23 37ZM41 10L51 6L57 13L51 22L43 19Z',
    'M2 51L22 43L26 49L13 55ZM5 28L19 16L34 19L22 23L18 21ZM15 37L26 28L40 23L28 34Z',
    'M44 11L51 7L55 11L47 15ZM0 43L19 37L13 42ZM5 16L17 10L27 13Z',
  ],
  flip: [
    'M7 42C-4 16 28 -5 48 13L53 4L59 27L36 22L44 17Q16 7 7 42M24 26L31 22L39 30L36 40L47 35L51 41L34 51L21 42L18 34Z',
    'M13 43L20 41L26 49L21 57H13L9 49ZM24 26L31 22L39 30L34 35Z',
    'M5 26Q14 1 39 9Q16 9 5 26M44 50L58 39L53 50L35 57Z',
  ],
  dash: [
    'M9 8L36 32L9 56L21 32ZM28 6L59 32L28 58L44 32Z',
    'M9 8L36 32H21ZM28 6L59 32H44Z',
    'M2 29L16 31L2 35ZM5 18L16 24L9 23ZM4 45L16 39L8 46Z',
  ],
  orders: [
    'M9 56V11L14 3L19 11V56ZM22 13C36 4 42 22 60 12L50 26L59 38C42 48 37 30 22 40Z',
    'M22 13C36 4 42 22 60 12L52 22Q44 25 36 20T22 21ZM9 11L14 3V55H9Z',
    'M32 20L39 28L32 35L26 28Z',
  ],
  build: [
    'M7 30V11H17V20H27V11H37V20H47V11H57V30L51 35V55H39V43Q32 31 25 43V55H13V35Z',
    'M7 28H57L51 35H13ZM13 36H22V55H13ZM39 43H51V47H39Z',
    'M7 11H17V15H7ZM27 11H37V15H27ZM47 11H57V15H47ZM7 28H57V31H10Z',
  ],
}

export type Ability = keyof typeof moves

export function abilitySvg(move: Ability) {
  const id = artId()
  const [metal, bevel, light] = moves[move]
  return `<svg class="eb-art-ability" aria-hidden="true" viewBox="0 0 64 64">
    <defs>${bronze(id)}${gradient(id + 'edge', ['#fffcec', move === 'cast' ? '#6ee8ff' : '#ffd783', '#ce7a32'])}</defs>
    <circle cx="32" cy="32" r="30" fill="#090f19" stroke="url(#${id})" stroke-width="2"/>
    <path d="${metal}" fill="url(#${id})" fill-rule="evenodd" stroke="#301c16" stroke-linejoin="round"/>
    <path d="${bevel}" fill="url(#${id}edge)" stroke="#392015" stroke-width="1.5"/>
    <path d="${light}" fill="#fffbe2"/>
  </svg>`.replace(/>\s+</g, '><')
}

// Each helm gets a different silhouette, visor and cheek guards.
const heroes: Record<FactionId, { color: string; helm: string; trim: string; eyes: string }> = {
  flame: {
    color: '#ff5a22',
    helm: 'M18 49L20 31L12 19L24 25Q20 15 34 6L31 17L44 9L40 26L52 19L44 34L46 49L32 55Z',
    trim: 'M12 19L29 31L32 19L35 31L52 19L41 35L32 42L23 35ZM20 37L29 43L32 55L19 48L26 47Z',
    eyes: 'M22 32L30 35V38L24 36ZM42 32L40 36L34 38V35Z',
  },
  tide: {
    color: '#48dfff',
    helm: 'M11 44L17 38L19 21L32 10L45 21L47 38L53 44L39 48L32 56L25 48Z',
    trim: 'M12 15L27 26L32 10L37 26L52 15L45 36L40 28L32 34L24 28L19 36ZM22 38L32 42L42 38L32 53Z',
    eyes: 'M21 31L30 34L28 37L23 36ZM43 31L41 36L36 37L34 34Z',
  },
  stone: {
    color: '#ffb74f',
    helm: 'M14 45V24L20 15L32 11L44 15L50 24V45L40 52L32 54L24 52Z',
    trim: 'M14 24L20 15L32 11L24 24L32 19L40 24L32 11L44 15L50 24L46 30H18ZM14 33L23 37V49L14 45ZM50 33L41 37V49L50 45ZM26 40H38L36 51H28Z',
    eyes: 'M19 31H30L29 35L22 34ZM45 31H34L35 35L42 34Z',
  },
  gale: {
    color: '#72f2c3',
    helm: 'M12 46L20 34L18 24L26 16L50 9L40 17L54 16L45 25L43 36L49 47L33 53Z',
    trim: 'M8 19L26 26L42 17L36 24L56 15L47 27L33 32L18 29ZM17 35Q23 45 52 33L40 44L48 42L30 53Z',
    eyes: 'M21 30L30 32L28 35L23 34ZM42 29L40 33L35 35L34 32Z',
  },
}

export function portraitSvg(faction: FactionId) {
  const id = artId()
  const { color, helm, trim, eyes } = heroes[faction]
  return `<svg class="eb-art-portrait" viewBox="0 0 64 64" aria-hidden="true">
    <defs>${bronze(id)}${gradient(id + 'silk', ['#fffbd4', color, '#371e2a'], 'x2=".4" y2="1"')}
      ${gradient(id + 'mask', ['#465066', '#080c19', '#282333'])}</defs>
    <circle cx="32" cy="32" r="31" fill="url(#${id})" stroke="#221814"/>
    <circle cx="32" cy="32" r="28" fill="#0b0f19" stroke="#3b2011" stroke-width="2"/>
    <circle cx="32" cy="32" r="24" fill="none" stroke="${color}" stroke-dasharray="15 4" opacity=".8"/>
    <path fill="url(#${id}silk)" stroke="url(#${id})" d="M10 48L15 41L32 38L49 41L54 48Q32 71 10 48Z"/>
    <path fill="url(#${id}mask)" stroke="${color}" stroke-width="1.6" d="${helm}"/>
    <path fill="url(#${id}silk)" stroke="url(#${id})" d="${trim}"/>
    <path fill="#fffcea" d="${eyes}"/>
  </svg>`.replace(/>\s+</g, '><')
}

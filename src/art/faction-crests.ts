import type { FactionId } from '../bases/core/index.ts'
import { artId, bronze, gradient } from './svg.ts'

// Each sign is cut in two passes. The second path catches light on the high edges.
const seals: Record<FactionId, { hue: string; shade: string; cut: string; light: string }> = {
  flame: {
    hue: '#ff833d', shade: '#c52a14',
    cut: 'M29 52C13 48 10 35 19 24Q18 33 23 35C19 24 32 21 29 11Q41 20 34 31C40 29 42 23 41 18C53 31 39 36 41 42Q47 38 48 31Q53 46 35 52L39 43L32 32L25 43ZM32 39L35 44L32 52L29 44Z',
    light: 'M29 11Q37 20 26 31Q27 25 30 22Q24 27 23 35C19 24 32 21 29 11M41 18Q49 28 39 34L34 31Q43 27 41 18M19 24Q14 39 24 45Q10 39 19 24M32 39V52L29 44Z',
  },
  tide: {
    hue: '#52dffe', shade: '#2379de',
    cut: 'M12 37C26 34 20 14 37 15Q47 15 49 26C45 21 38 23 39 28Q40 32 45 30Q42 36 36 32Q30 28 36 22C26 25 32 40 12 37ZM16 40C29 41 28 31 31 30Q35 37 42 36Q36 41 31 37Q25 43 16 40ZM14 42Q36 52 52 31Q41 65 14 42Z',
    light: 'M12 37C26 34 20 14 37 15Q46 15 49 26Q39 10 28 27Q23 37 12 37M14 42Q36 52 52 31Q39 56 14 42M31 30L34 36L30 34Z',
  },
  stone: {
    hue: '#ffc565', shade: '#ba682c',
    cut: 'M12 40L20 26L24 28L27 17L32 12L37 17L40 28L44 26L52 40L44 42L39 34L41 44L32 51L23 44L25 34L20 42ZM32 23L28 39L32 43L36 39Z',
    light: 'M32 12V23L28 39L23 44L27 17ZM20 26V36L12 40ZM44 26V36L39 34L40 28ZM32 43L41 44L32 51Z',
  },
  gale: {
    hue: '#8dffdb', shade: '#2caa97',
    cut: 'M52 19C44 39 29 19 25 34Q25 40 32 41C14 43 18 22 31 20L40 19L36 22L46 20L43 23ZM12 46C20 26 35 46 39 31Q39 25 32 24C50 22 46 43 33 45L24 46L28 43L18 45L21 42ZM14 33Q13 17 35 13L29 17L31 17Q20 20 14 33M50 32Q51 48 29 52L35 48L33 48Q44 45 50 32M32 28L36 32L32 37L28 33Z',
    light: 'M52 19C44 39 29 19 25 34C25 18 42 31 52 19M12 46C20 26 35 46 39 31C39 47 22 34 12 46M32 28V37L28 33Z',
  },
}

// The load track is cloned verbatim for the outpost veil. Keep those stamps ID-free.
export function stampSvg(f: FactionId): string {
  return `<svg viewBox="9 9 46 46" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="${seals[f].cut}"/></svg>`
}

export function crestSvg(f: FactionId): string {
  const id = artId()
  const { hue, shade, cut, light } = seals[f]
  const brass = `url(#${id}rim)`
  // 64 units also matches the texture inset in the showcase's bronze clasp.
  return `<svg viewBox="0 0 64 64" aria-hidden="true" fill="none"><defs>
    ${bronze(id + 'rim')}
    ${gradient(id + 'enamel', ['#fff9dc', hue, shade, hue])}
    <radialGradient id="${id}well" cy=".58"><stop stop-color="${shade}"/><stop offset=".89" stop-color="#070c16"/><stop offset="1" stop-color="#211d1b"/></radialGradient>
    <filter id="${id}halo" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="2.1"/></filter>
  </defs>
  <circle cx="32" cy="32" r="30" fill="${brass}" stroke="#26170e"/>
  <circle cx="32" cy="32" r="28" stroke="#381f13" fill="#4d3324"/>
  <circle cx="32" cy="32" r="26.5" stroke="${brass}" stroke-dasharray=".7 1.61" stroke-width="2.2"/>
  <circle cx="32" cy="32" r="24.4" fill="url(#${id}well)" stroke="${brass}" stroke-width="1.6"/>
  <circle cx="32" cy="32" r="22" stroke="${hue}" opacity=".5" stroke-width=".45" stroke-dasharray="13 4.28"/>
  ${[0, 90, 180, 270].map(a => `<g transform="rotate(${a} 32 32)">
    <path fill="${brass}" stroke="#4c2b16" stroke-width=".5" d="M24 5L32 .5L40 5L32 10Z"/>
    <path fill="#462116" d="M26 5L32 2L38 5L32 8Z"/><path fill="${hue}" d="M28 5L32 3L36 5L32 7Z"/>
    <circle cx="51" cy="13" r="1.8" fill="${brass}" stroke="#3b1d0e" stroke-width=".7"/>
  </g>`).join('')}
  <path d="${cut}" filter="url(#${id}halo)" fill="${hue}" opacity=".72"/>
  <path d="${cut}" fill-rule="evenodd" fill="url(#${id}enamel)" stroke="${hue}" stroke-width=".55" stroke-linejoin="round"/>
  <path d="${light}" fill="#fffde5" opacity=".83"/>
  </svg>`
}

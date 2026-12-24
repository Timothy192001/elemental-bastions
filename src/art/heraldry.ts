import { stampSvg } from './faction-crests.ts'
import { artId, bronze, gradient } from './svg.ts'

export function bannerSvg(): string {
  const id = artId()
  const wing = `
    <path fill="#21131a" stroke="url(#${id})" d="M14 20L145 32L130 61L7 51L28 37Z"/>
    <path fill="url(#${id}silk)" stroke="url(#${id})" d="M58 14L216 26V60L58 48Z"/>
    <path fill="none" stroke="currentColor" opacity=".6" d="M58 18L190 28M58 44L174 53M19 47L50 49"/>
    <path fill="url(#${id})" d="M6 33L42 30L37 34L61 36L61 39L37 36L41 41ZM58 48L94 51L62 55Z"/>
    <path fill="#110f17" stroke="url(#${id})" d="M73 12L93 32L73 52L53 32ZM112 15L132 35L112 55L92 35Z"/>
    <path fill="url(#${id})" d="M211 57Q157 56 139 4Q163 52 211 54Z"/>
    ${[0,1,2,3,4].map(i => `<g transform="translate(${146 + i * 9} ${18 + i * (13 - i * 1.25)}) rotate(${-10 - 8 * i})">
      <path fill="url(#${id})" d="M0 0Q-10 -2 -20 -14Q-2 -10 0 0M1 0Q-2 -10 3 -21Q7 -6 1 0"/>
    </g>`).join('')}
    <path fill="currentColor" d="M137 34L140 40L137 46L134 40Z"/>`
  return `<svg class="eb-art-banner" viewBox="0 0 432 76" aria-hidden="true">
    <defs>${bronze(id)}${gradient(id + 'silk', ['#130e16', 'currentColor', '#241216', '#100f19', '#43231c'])}</defs>
    ${wing}<g transform="translate(432 0) scale(-1 1)">${wing}</g>
    ${(['flame', 'tide', 'stone', 'gale'] as const).map((f, i) =>
      `<svg x="${[61,100,308,347][i]}" y="${i === 0 || i === 3 ? 20 : 23}" width="24" height="24" color="${['#ff9b54', '#83deff', '#ffda87', '#99ffdd'][i]}">${stampSvg(f)}</svg>`).join('')}
    <path fill="url(#${id})" stroke="#221413" d="M216 0L250 31L243 54L216 75L189 54L182 31Z"/>
    <path fill="#10101a" stroke="#542c13" stroke-width="2" d="M216 6L245 33L239 51L216 69L193 51L187 33Z"/>
    <path fill="none" stroke="currentColor" d="M216 11L241 34L235 49L216 64L197 49L191 34Z"/>
    <path class="eb-art-crown" fill="url(#${id})" d="M197 29L209 36L216 19L223 36L235 29L228 46H204ZM204 48H228V51H204Z"/>
    <path class="eb-art-break" fill="currentColor" d="M216 15L223 24V31L218 29L210 34V24ZM211 39L218 33L222 36V41H230L233 38V46H219V55L216 59L213 55V46H199V38L202 41H211Z"/>
  </svg>`
}

export const cornerSvg = `<svg class="eb-art-corner" viewBox="0 0 52 52" aria-hidden="true">
  <path fill="currentColor" d="M1 1H52L22 4L14 8L10 4H4V10L8 14L4 22L1 52ZM7 7H10L17 14L14 17L7 10Z"/>
  <path fill="none" stroke="#af7c4d" d="M6 36V23L23 6H36"/>
</svg>`

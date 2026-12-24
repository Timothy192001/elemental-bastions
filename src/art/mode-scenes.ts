import type { ModeId } from '../game/modes.ts'
import type { HubModeId } from '../hub/modes.ts'
import { artId, gradient } from './svg.ts'

// Panoramas share a horizon and a central safe area for narrow crops.
type Mode = ModeId | HubModeId
const ink = '#0b101b'
const gold = '#ffdc88'
const blue = '#70e6ff'
const red = '#ff5832'
const paint = (fill: string, d: string) => `<path fill="${fill}" d="${d}"/>`
const place = (x: number, y: number, scale: number, art: string) =>
  `<g transform="translate(${x} ${y}) scale(${scale})">${art}</g>`
const flip = (art: string) => `<g transform="translate(240 0) scale(-1 1)">${art}</g>`
const repeat = (n: number, draw: (i: number) => string) => Array.from({ length: n }, (_, i) => draw(i)).join('')

function pennant(x: number, y: number, s: number, color: string) {
  return place(x, y, s, paint(ink, 'M-1 33V2L0 -4L1 2V33Z') +
    paint(color, 'M1 1C14 -3 15 8 33 4L24 10L30 15C12 19 15 9 1 13Z') +
    paint('#260e2166', 'M10 1Q15 4 13 13L20 16Q17 10 21 5Z') +
    paint('#fff4bf', 'M2 1Q10 -2 17 4L9 2L2 4ZM5 7L8 4L11 8L8 11Z'))
}

function turret(x: number, y: number, s: number, edge: string) {
  return place(x, y, s,
    paint(ink, 'M-13 58L-10 14L-14 11V1H-8V6H-3V1H3V6H8V1H14V11L10 14L13 58Z') +
    paint('#3e3842', 'M-10 15L1 16V55H-12ZM-14 9H2V13H-10Z') +
    paint(edge, 'M-14 0H-8V2H-12V8L-14 10ZM-10 15H0L-8 17L-12 50ZM-3 0H3V2H-3ZM8 0H14V2H8Z') +
    paint(gold, 'M-5 21H-3V29H-5ZM4 21H6V29H4ZM-5 38H-3V43H-5Z'))
}

function rampart(y: number, edge: string) {
  return place(0, y, 1, paint(ink, 'M0 5H240V60H0Z') +
    repeat(20, i => place(i * 12, 0, 1, paint(ink, 'M0 0H7V7H0Z') + paint(edge, 'M0 0H7V1H1V5H0Z'))) +
    paint('#37313c', 'M0 10H240V12H0ZM0 15H240V16H0Z'))
}

function legion(n: number, y: number, edge: string) {
  return repeat(n, i => place(9 + i * 226 / n, y + i * 17 % 11, .62 + i % 4 * .18,
    `<g transform="rotate(${i * 19 % 34 - 17})">${paint(ink, 'M-1 18V-17L-3 -19L0 -30L3 -19L1 -17V18Z')}${paint(edge, 'M0 -30V-20L-3 -19Z')}</g>` +
    paint(ink, 'M-12 30L-9 4L-4 1L-5 -5Q0 -13 5 -5L4 1L10 5L12 30Z') +
    paint(edge, 'M-5 -5Q0 -14 5 -5Q0 -9 -5 -4M-4 1L-10 7L-9 3Z')))
}

const knight = paint(ink, 'M-6 -32L-8 -41Q-6 -51 2 -50L9 -44L6 -36L3 -35L4 -32L12 -29L15 -20L26 -22L29 -18L12 -14L6 -18L7 -9L14 -4L18 14L24 18H12L6 2L-3 -1L-13 16L-11 19H-22L-18 14L-14 -2L-9 -10L-14 -24L-25 -17L-29 -22L-16 -34Z') +
  paint('#575055', 'M-6 -41L-3 -48L3 -48L7 -43ZM-4 -40L0 -39L-2 -36ZM-16 -27L-12 -33L-3 -31L-7 -25ZM-8 -22L2 -16L-5 -12ZM-9 -9L1 -9L-11 -3ZM-9 -5L-4 -4L-13 5Z') +
  paint(red, 'M5 -32C-13 -42 -20 -18 -50 -33C-29 -16 -23 -29 -14 -26L-29 -20L-10 -24Z') +
  paint(gold, 'M2 -42H9L3 -40ZM4 -32L12 -29L15 -21L9 -27ZM7 -9L15 -5L16 3ZM-9 -12L6 -14L5 -11Z')

function blade(x: number, angle: number, edge: string) {
  return `<g transform="translate(${x} 57) rotate(${angle})">
    ${paint(ink, 'M-6 26V-33L0 -63L6 -33V26L22 21L17 30L5 33V49L8 54L0 59L-8 54L-5 49V33L-17 30L-22 21Z')}
    ${paint(edge, 'M0 -61L5 -32V26H-5V-32Z')}
    ${paint('#fffbd6', 'M0 -61V25H-5V-32Z')}
    ${paint('#443449', 'M1 -37L4 -30V22L1 25Z')}
    ${paint(gold, 'M-20 23L0 28L20 23L16 28L0 32L-16 28ZM0 50L6 54L0 57L-6 54Z')}
    ${paint(ink, 'M-7 29L0 22L7 29L0 36Z')}${paint(edge, 'M-4 29L0 25L4 29L0 33Z')}
  </g>`
}

function fireball(x: number, y: number, scale: number) {
  return place(x, y, scale, paint('#ff4827', 'M0 0Q-22 -25 -68 -31L-21 -16L-44 -22L-6 4Z') +
    paint(gold, 'M0 1Q-14 -15 -32 -17L-7 5Z') + '<circle r="5" fill="#fff9bc"/>')
}

function scene(mode: Mode): string {
  switch (mode) {
    case 'siege':
      return pennant(104, 10, 1, red) + turret(103, 32, 1.25, gold) + turret(138, 47, .86, gold) +
        rampart(69, gold) + turret(64, 52, 1, gold) + turret(174, 57, .9, gold) +
        paint('#ffa449', 'M104 98V83Q120 53 136 83V98Z') +
        paint(ink, 'M107 98V84Q120 59 133 84V98Z') +
        paint(blue, 'M120 70L127 82L120 94L113 82Z') + paint('white', 'M120 70V89L115 82Z')
    case 'city':
      return repeat(11, i => {
        const h = 30 + Math.abs(5 - i) * 5 + i % 2 * 8
        return place(30 + i * 18, h, 1, paint('#212035', 'M-9 63V1L-14 3L0 -16L14 3L8 1V63Z') +
          paint('#fbada4', 'M-14 3L0 -16L-4 -2ZM-4 8H-2V15H-4ZM3 8H5V15H3Z'))
      }) + rampart(59, '#ffba9c') + turret(87, 37, 1.15, gold) + turret(153, 37, 1.15, gold) +
        pennant(87, 15, .85, '#b12650') + pennant(153, 15, .85, '#b12650') +
        paint(gold, 'M108 96V76Q120 53 132 76V96Z') +
        paint('#d95b44', 'M110 96V77Q120 58 130 77V96Z') + legion(16, 96, '#ff9075')
    case 'stand':
      return turret(120, 26, .76, gold) + pennant(120, 10, .58, red) +
        paint(ink, 'M37 99L74 78L93 74L103 66L111 68L135 61L145 70L150 69L191 100Z') +
        paint('#794559', 'M74 78L104 66L88 81L99 77L75 96ZM145 70L150 69L170 85L151 79Z') +
        fireball(93, 56, .72) + flip(fireball(89, 42, .85)) + legion(19, 90, '#fc7661')
    case 'assault':
      return turret(165, 23, 1.53, '#ffa26a') + pennant(165, 7, .67, red) + rampart(66, '#fdac6c') +
        paint(ink, 'M67 92L81 24L114 30L115 35L147 43V47L116 42L130 92H122L111 46H85L76 92Z') +
        paint('#a05e41', 'M80 23L115 29V42L78 37ZM78 50L118 53V59L76 56ZM74 74L123 75V81H73Z') +
        paint(gold, 'M80 23L115 29L111 31L80 26ZM115 35L147 43L119 39ZM78 50L118 53L78 52Z') +
        '<path d="M81 42L124 86M113 42L75 84" stroke="#48262c" stroke-width="5"/>' +
        '<circle cx="76" cy="89" r="9" fill="#100f18" stroke="#a05e41" stroke-width="3"/><circle cx="121" cy="89" r="9" fill="#100f18" stroke="#a05e41" stroke-width="3"/>' + legion(10, 100, gold)
    case 'conquest':
      return paint('#6c4026', 'M36 88L63 43L97 52L138 40L193 51L205 97L146 89L93 104Z') +
        paint('#fab864', 'M36 85L63 41L97 49L93 100ZM97 49L138 36L146 85L93 100ZM138 36L193 48L205 94L146 85Z') +
        paint('#8a403788', 'M97 49L138 36L146 85L93 100Z') +
        paint('#287d85', 'M108 45L102 55L122 62L128 71L149 74L157 87L167 89L154 71L130 68L126 59L109 54L116 43Z') +
        '<path d="M76 76Q80 50 99 70T132 76Q132 49 163 63" fill="none" stroke="#582120" stroke-width="2" stroke-dasharray="4 3"/>' +
        paint('#793f29', 'M51 79L60 65L63 70L68 62L73 71L68 67L63 76L60 71ZM151 80L159 69L165 76L170 72L181 86L170 77L165 81L159 74Z') +
        '<circle cx="180" cy="61" r="10" fill="none" stroke="#793f29"/>' +
        paint('#793f29', 'M180 47L183 58L193 61L183 63L180 75L177 63L167 61L177 58Z') +
        pennant(76, 40, 1.1, '#076096') + pennant(123, 24, 1.5, red) + pennant(156, 35, .9, '#1655a9')
    case 'duel':
      return blade(120, -47, red) + blade(120, 47, blue) +
        paint('#fffac3', 'M120 26L123 53L150 57L123 60L120 81L117 60L91 57L117 53Z')
    case 'arena1':
      return place(81, 71, .95, knight) + flip(place(81, 71, .95, knight.replace(red, blue))) +
        paint('#bd4716', 'M121 21L118 48L128 47L114 78L120 53L112 55Z') +
        paint(ink, 'M0 84H240V90L152 96H89L0 90Z')
    case 'arena3':
      return place(83, 70, .78, knight) + flip(place(83, 70, .78, knight)) +
        place(120, 69, 1.19, knight) + paint(ink, 'M0 85L65 84L131 87L176 81L240 90V105H0Z')
    case 'battle3':
      return legion(29, 63, blue) + pennant(68, 34, 1.2, red) + pennant(147, 18, 2, '#1269b2') +
        pennant(102, 10, 2.48, '#d0301c') + legion(16, 83, gold) + legion(10, 96, blue)
    case 'depth':
      return paint(red, 'M28 85L148 32L101 63L209 28L129 77Z') +
        place(114, 70, 1.24, knight) +
        paint(gold, 'M61 80Q188 20 139 13Q203 17 61 80M118 73Q201 33 172 16Q213 37 118 73Z') +
        paint('#fffbe8', 'M70 76Q185 21 139 13Q193 19 70 76Z')
    case 'trial':
      return paint('#5ba6ab', 'M0 70H240V101H0Z') +
        paint('#fffad1', 'M53 74H177L110 77L144 80L84 81L110 84H63L148 85L125 89L167 91H76L104 87L20 85L103 83L64 80L98 77Z') +
        place(119, 64, .81, knight) + paint(ink, 'M128 50L175 23L132 51ZM101 34L119 18L136 34Z') +
        paint(gold, 'M119 18L136 34L123 30Z') +
        paint('#134045', 'M99 78H134L115 81L143 83L108 84L133 87L104 89L128 85L95 83L112 80Z')
    case 'trial2':
      return place(74, 72, .8, knight) + flip(place(74, 72, .8, knight.replace(red, blue))) +
        paint(red, 'M74 12Q119 18 121 59L110 41L115 61Q107 35 85 40Q98 35 105 40Z') +
        paint(blue, 'M166 84Q118 78 119 43L126 54Q123 22 166 25Q142 27 137 49L147 39Q129 65 166 84Z') +
        paint('#fffddc', 'M84 18Q117 30 116 46Q107 29 84 18M166 84Q126 76 119 43Q136 75 166 84M120 21L124 51L119 84L116 50Z')
  }
}

// Zenith, haze, horizon, sun position.
const skies: Record<Mode, [string, string, string, number]> = {
  siege: ['#342237', '#db6940', '#ffd765', 135],
  stand: ['#291934', '#ba4059', '#ffbd76', 114],
  conquest: ['#133153', '#318798', '#ffe19c', 96],
  assault: ['#271e47', '#855581', '#ff854e', 124],
  depth: ['#461332', '#da371f', '#ffbf35', 132],
  duel: ['#111327', '#9a533e', '#ffb331', 120],
  trial: ['#315966', '#abceba', '#ffe893', 99],
  trial2: ['#141b46', '#4978a0', '#99ffe8', 118],
  arena1: ['#351b2b', '#c36b37', '#ffdd77', 120],
  arena3: ['#541730', '#fd5932', '#ffe186', 112],
  battle3: ['#17224b', '#428db8', '#ffe4bb', 128],
  city: ['#301c49', '#c16481', '#ffb879', 104],
}

export function modeSvg(key: string): string {
  const mode = Object.hasOwn(skies, key) ? key as Mode : 'city'
  const id = artId()
  const [sky, mist, glow, sun] = skies[mode]
  return `<svg class="eb-art-scene" viewBox="0 0 240 112" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      ${gradient(id, [sky, mist, glow, sky], 'x2="0" y2=".91"')}
      <radialGradient id="${id}shade">
        <stop offset=".5" stop-color="#0a0c16" stop-opacity="0"/>
        <stop offset="1" stop-color="#0a0c16" stop-opacity=".45"/>
      </radialGradient>
      <radialGradient id="${id}sun">
        <stop stop-color="#fffde2"/><stop offset=".35" stop-color="${glow}"/><stop offset="1" stop-color="${glow}" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="240" height="112" fill="url(#${id})"/>
    <circle cx="${sun}" cy="46" r="63" fill="url(#${id}sun)"/>
    <circle cx="${sun}" cy="46" r="21" fill="#fff9cd"/>
    ${paint('#fff4b773', 'M0 18L59 27L75 26L116 36L47 29L8 29ZM240 10L166 27L201 24L143 37L239 23ZM0 39L57 42L136 52L64 47Z')}
    ${paint(sky + '66', 'M0 71V24L55 56L78 43L112 66L162 48L176 51L209 21L240 39V77Z')}
    ${paint('#fff1b57a', 'M25 39L55 56L78 43L68 54L70 50L53 61ZM162 48L176 51L209 21L193 42L195 37L178 55Z')}
    ${paint(sky + 'aa', 'M0 38L27 56L42 52L75 68L103 73L155 66L180 54L185 57L240 34V93H0Z')}
    ${['city', 'siege', 'conquest', 'trial'].includes(mode)
      ? paint(ink + 'b3', 'M45 26Q49 25 52 28Q54 24 60 24L52 30ZM58 18L64 20L68 16L64 22ZM35 22L39 24L42 21L39 25Z')
      : ''}
    ${scene(mode)}
    ${paint(ink, 'M0 62L24 77L33 76L53 88L80 92L75 95L120 98L161 95L192 85L200 86L240 68V112H0Z')}
    ${repeat(29, i => place((i * 57) % 211 + 14, 72 + (i * 23) % 29, .4 + i % 3 * .35, paint(i % 4 ? glow : '#fff', 'M0 0L4 -3L2 0Z')))}
    <rect width="240" height="112" fill="url(#${id}shade)"/>
  </svg>`.replace(/>\s+</g, '><')
}

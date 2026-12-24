import type { Structure } from '../bases/integration/city-details/construction.ts'
import { artId, bronze, gradient } from './svg.ts'

// Miniatures lit from upper left. Reuse the same plinth, brass trim and slate shadows.
const stone = `<path fill="#bca182" d="M24 68V39L47 33V76Z"/><path fill="#645464" d="M47 76V33L68 40V68Z"/>
  <path stroke="#453641" opacity=".55" fill="none" d="M24 60L47 67L68 60M24 52L47 59L68 52M28 61V69M39 57V65M60 55V63M54 65V73"/>`
const gate = `<path fill="#1c1620" d="M30 70V55Q34 45 40 58V74Z"/><path fill="#ffd373" d="M31 70V57Q34 49 36 56L33 58V71Z"/>`

function model(kind: Structure, metal: string, roof: string): string {
  switch (kind) {
    case 'tower':
      return stone + gate + `
        <path fill="#574333" d="M18 40L17 29L47 22L75 29V40L47 51Z"/>
        <path fill="${metal}" d="M16 35L47 43L76 34V40L47 50L16 41Z"/>
        <path stroke="#40232a" stroke-width="4" d="M22 35V21M46 42V25M70 35V22"/>
        <path fill="#ffc14d" d="M26 25L42 30V39L26 35ZM50 31L55 30V37L50 39Z"/>
        <path fill="${roof}" d="M11 22L46 3L81 22L47 34Z"/>
        <path fill="#361525" opacity=".65" d="M46 3L81 22L47 34Z"/>
        <path fill="${metal}" d="M11 22L47 30L81 22L76 26L47 35L16 26ZM46 3L48 31L44 30Z"/>
        <path fill="#ffeaa1" d="M51 54L56 52V61L51 63ZM60 51L64 49V58L60 60Z"/>`
    case 'lodge':
      return stone + gate + `
        <path fill="#67586a" d="M48 76V41L82 31V62Z"/>
        <path fill="#d8b698" d="M15 63V41L32 20L49 41V76L40 73V53L30 49V70Z"/>
        <path fill="#422e30" d="M15 44L32 21L50 41L47 72L44 47L20 41V65L15 64Z"/>
        <path fill="#ffc068" d="M26 34L32 27L38 38ZM54 51L59 49V59L54 61ZM64 47L69 45V55L64 57ZM74 43L79 41V51L74 53Z"/>
        <path fill="${roof}" d="M7 41L31 16L68 7L89 32L48 47L31 25Z"/>
        <path fill="${metal}" d="M7 41L31 16L68 7L70 10L35 20L51 43L89 32L86 37L48 51L31 24Z"/>
        <path fill="none" stroke="#451f2b" stroke-width="2" d="M46 19L60 40M57 15L71 37"/>`
    case 'stall':
      return `<path fill="#44262a" d="M15 65V28H20V65ZM49 76V33H54V76ZM76 63V27H81V63Z"/>
        <path fill="#a95d35" d="M12 65V49L49 58V76Z"/><path fill="#592f28" d="M49 76V58L85 46V63Z"/>
        <path fill="${metal}" d="M10 48L46 39L85 46V52L49 64L10 54Z"/>
        <path fill="#d53e25" d="M18 49L22 41L28 44L33 40L39 52Z"/>
        <path fill="#91ad45" d="M42 51L47 44L51 47L58 42L67 49L51 55Z"/>
        <path fill="${roof}" d="M6 30L24 10L63 6L90 20V30L50 44L6 37Z"/>
        <path fill="#ffe2a0" d="M12 38V31L30 10L39 9L21 33V39ZM30 41V34L46 8L55 7L39 36V42ZM63 6L90 20L48 37Z"/>
        <path fill="#723032" d="M49 37L90 20V30L49 45Z"/><path fill="${metal}" d="M6 29L49 36L90 20V23L50 40L6 32Z"/>`
    case 'forge':
      return `<path fill="#685862" d="M28 42V10L53 7V45Z"/><path fill="#bba087" d="M28 41V10L42 15V43Z"/>
        <path fill="${metal}" d="M24 6L41 10L56 5V14L41 20L24 15Z"/>
        ${stone}<path fill="#3b3038" d="M10 64L12 40L27 27L56 22L75 38V65L47 76Z"/>
        <path fill="#ac7858" d="M10 64L12 40L28 27L48 45V76Z"/>
        <path fill="${metal}" d="M8 42L28 24L57 20L78 36L48 49V44L71 36L56 25L34 28L49 43L45 47L28 31Z"/>
        <path fill="#471f23" d="M16 66V54Q25 29 42 57V74Z"/>
        <path fill="#ff5d19" d="M19 67Q16 60 26 49L24 58L32 45Q45 63 37 73Z"/>
        <path fill="#fff198" d="M23 68L27 57L29 64L35 55L34 71Z"/>
        <path fill="${metal}" stroke="#2d1e23" d="M50 49H90Q85 57 77 58V65L85 69H58L66 64V57H55Z"/>`
    case 'standard':
      return `<path fill="${metal}" d="M20 64L47 54L73 64V70L47 79L20 70Z"/>
        <path fill="#66505a" d="M27 56L47 50L67 56V65L47 72L27 65Z"/>
        <path fill="${metal}" d="M44 60V15L40 12L47 1L54 12L50 15V60L60 64H34Z"/>
        <path fill="${roof}" d="M16 18Q40 6 65 20L84 20L76 37L84 50Q57 49 48 43L31 44L16 52Z"/>
        <path fill="#661c32" d="M57 16L70 20L65 48L52 44Z"/>
        <path fill="${metal}" fill-rule="evenodd" d="M10 21V16Q32 6 60 15L85 18V21Q63 21 56 18Q33 12 10 21ZM36 16L48 30L36 41L24 29ZM36 22L31 29L36 36L41 30Z"/>`
    case 'cannon':
      return `<path fill="#713a27" d="M3 57L40 41L66 44L76 60L44 72Z"/>
        <g transform="translate(45 38) rotate(-26)">
          <path fill="#292537" d="M-27 -15H31V14L-27 16Q-48 1 -27 -15Z"/>
          <path fill="#837a7c" d="M-34 -7L-28 -12H32V-6Z"/>
          <path fill="${metal}" d="M-23 -17H-16V17H-23ZM11 -15H17V15H11ZM24 -18H37V18H24Z"/>
          <ellipse cx="37" rx="9" ry="18" fill="#fbd08a"/><ellipse cx="38" rx="6" ry="14" fill="#140f16"/>
        </g>
        <circle cx="42" cy="56" r="18" fill="#301e21" stroke="${metal}" stroke-width="5"/>
        <path stroke="#b47742" stroke-width="4" d="M42 39V73M25 56H59M30 44L54 68M30 68L54 44"/>
        <circle cx="42" cy="56" r="7" fill="${metal}"/>`
  }
}

export function buildingSvg(kind: Structure): string {
  const id = artId()
  return `<svg viewBox="0 0 94 84" aria-hidden="true">
    <defs>${bronze(id)}${gradient(id + 'roof', ['#ff9956', '#c84129', '#692031'])}</defs>
    <path fill="#100f1c" d="M4 61L48 48L91 60V66L47 83L4 68Z"/>
    <path fill="#967554" d="M4 61L48 48L91 60L47 79Z"/>
    ${model(kind, 'url(#' + id + ')', 'url(#' + id + 'roof)')}
  </svg>`
}


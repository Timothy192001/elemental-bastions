import type { FactionId } from '../bases/core/index.ts'
import { gradient } from './svg.ts'

// Standalone SVG images. The central 304 units survive a 9:16 crop, with the
// silhouette above the title and the approach to the gate under the load bar.
const path = (fill: string, d: string) => `<path fill="${fill}" d="${d}"/>`
const at = (x: number, y: number, s: number, art: string) =>
  `<g transform="translate(${x} ${y}) scale(${s})">${art}</g>`
const mirror = (art: string) => `<g transform="translate(960) scale(-1 1)">${art}</g>`
const pair = (art: string) => art + mirror(art)
const repeat = (n: number, draw: (i: number) => string) => Array.from({ length: n }, (_, i) => draw(i)).join('')
const paint = (id: string) => 'url(#' + id + ')'
const disk = (x: number, y: number, r: number, fill: string) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`
const glow = (id: string, color: string) =>
  `<radialGradient id="${id}"><stop stop-color="${color}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`
const mist = (x: number, y: number, w: number, h: number) =>
  `<ellipse cx="${x}" cy="${y}" rx="${w}" ry="${h}" fill="url(#mist)"/>`
const gleam = 'M0 -8L1 -1L5 0L1 1L0 8L-1 1L-5 0L-1 -1Z'
const birds = path('#172235', 'M0 4Q9 2 14 8Q15 1 29 0Q18 3 15 13Q7 5 0 4M35 11L43 14L53 8L43 18ZM25 23L32 25L38 23L32 28Z')

function flame() {
  const basalt = '#1c1322'
  const fire = paint('fire')
  const spire = path(basalt, 'M-26 157L-19 95V64L-24 60L-21 26L-14 44L-6 26L0 -16L6 26L14 44L21 26L24 60L19 64V95L26 157Z') +
    path('#522338', 'M0 -16L-6 31L-14 44L-1 61ZM-21 26L-24 59L-17 63L-12 126L-6 79L0 66L-15 51Z') +
    path(fire, 'M-21 26L-14 44L-6 26L0 -16L-4 28L-14 50ZM-19 66L-16 70L-15 113ZM0 42L6 57L0 67L-6 57ZM-7 119L-8 79L-5 73V99ZM7 119L8 79L5 73V99Z') +
    path('#fffaab', 'M0 49L3 57L0 63L-3 57ZM-16 54L-5 64L-14 60ZM16 54L5 64L14 60Z')
  const arc = path('#ff340c', 'M0 215C-6 143 56 104 40 70L54 86Q84 26 202 0Q102 32 87 72L112 51Q39 137 52 181L65 164L42 227Z') +
    path('#ff9425', 'M10 211Q8 162 32 125L27 145Q72 40 163 15Q106 42 73 93L92 77C26 151 45 199 45 212Z') +
    path('#fff695', 'M22 200Q33 101 104 50Q52 95 38 176L56 138L39 210ZM65 73Q81 36 155 14Q88 38 65 73')
  return gradientScene(
    gradient('fire', ['#fff4a0', '#ff9323', '#ff330c', '#ad1621']) +
    gradient('lava', ['#691a2a', '#fa3610', '#ffad33', '#831425', '#1e101e']),
    path('#32152eaa', 'M0 0H960V88L822 109L635 119L750 90L602 106L542 85L669 64L472 78L395 47L174 56L314 76L145 87L284 111L0 84Z') +
    path('#f44a32', 'M0 105L301 132L236 139L427 158L156 143ZM614 137L960 65V96L800 109L855 115Z') +
    path('#8d2536', 'M0 165L98 196L182 151L218 152L244 173L260 169L394 238H584L697 193L779 127L806 130L855 181L960 153V319H0Z') +
    path(fire, 'M110 222L182 151L218 152L244 173L216 159L223 177L203 159L185 161L149 195L169 164ZM779 127L806 130L840 171L803 138L783 136L753 180L767 150L694 203Z') +
    mist(475, 263, 484, 76) +
    path('#511631', 'M0 63L41 111L65 104L137 211L149 207L220 248L287 231L372 292H632L713 209L745 223L838 161L882 71L887 121L960 5V380H0Z') +
    pair(at(303, 116, .99, arc)) + at(480, 78, 1.34, spire) +
    pair(at(368, 194, .74, spire) + at(420, 142, 1.02, spire) +
      path(basalt, 'M309 301L348 272L349 237L365 262L461 206L480 224V328Z') +
      path('#702133', 'M349 237L365 262L455 211L448 227L364 270ZM380 300L398 263L394 297Z') +
      repeat(6, i => at(372 + i * 13, 272 - i * 7, 1, path('#ff9e37', 'M0 0L4 -2L2 10Z')))) +
    path(basalt, 'M0 337L209 311L269 325L343 295L411 290L442 248L480 206L518 248L555 292L694 311L960 247V540H0Z') +
    disk(480, 286, 95, paint('mist')) +
    path('#3c1325', 'M430 310L448 246L480 210L512 246L530 310Z') +
    path(fire, 'M448 304L460 254L480 228L500 254L512 304ZM410 291L431 263L417 294L366 311ZM523 278L541 297L600 307L534 302Z') +
    path('#fffab4', 'M463 297L468 259L480 238L492 259L497 297Z') +
    path(paint('lava'), 'M459 286L397 315L438 322L236 394L400 380L302 478L729 493L513 374L607 364L488 318L523 303L499 286Z') +
    path('#ffe070', 'M466 286L420 314L465 319L313 375L484 318L435 312L476 286ZM494 321L571 363L481 369L518 391L495 373L593 364Z') +
    pair(at(90, 227, 1.32, arc) + path('#100d1a', 'M0 116L84 257L73 190L173 333L208 298L294 400L407 413L337 443L448 496L480 540H0Z') +
      path('#822239', 'M0 117L84 257L58 238L115 326ZM74 190L173 333L147 319L137 346ZM208 298L294 400L221 341L211 379ZM332 408L407 413L377 426Z')) +
    path('#0d0b17', 'M0 417L182 469L263 458L351 505L528 502L610 487L599 468L768 475L960 361V540H0Z') +
    path('#ef4a23', 'M260 458L318 477L362 499L309 483ZM528 502L610 487L599 468L645 457L613 472L625 490Z') +
    path('#ffcc53', 'M70 347C212 340 161 137 444 101C170 144 232 327 70 347M544 122Q716 146 816 341Q713 160 544 122') +
    path('#ff550f', 'M366 193Q361 169 379 151Q372 166 377 173L391 154L374 194ZM568 202Q589 190 577 158Q606 199 582 220Z') +
    repeat(76, i => at(i * 173 % 960, 95 + i * 131 % 375, .4 + i % 5 / 4,
      path(i % 3 ? '#ff8626' : '#fff195', 'M0 0L5 -9L3 -1L0 2Z'))))
}

function tide() {
  const snow = '#e3ffff'
  const blue = '#112b55'
  const ice = paint('ice')
  const shard = path(ice, 'M-43 119L-21 34L0 0L14 16L33 119Z') +
    path('#ffffffad', 'M-43 119L-21 34L0 0L-14 68L-13 48Z') +
    path('#144983ae', 'M0 0L14 16L33 119L11 76L3 92Z') +
    path(snow, 'M-21 34L0 0L14 16L3 9L5 45L-3 12Z')
  const keep = path(blue, 'M-30 142L-21 61L-27 55L-30 28L-17 37L-12 16L0 -7L12 16L17 37L30 28L27 55L21 61L30 142Z') +
    path(ice, 'M-21 61L-1 67L-2 131L-28 142ZM-30 28L0 44L30 28L24 53L0 62L-24 53ZM-12 16L0 -7L12 16L0 38Z') +
    path(snow, 'M-30 28L0 44L30 28L24 38L22 59L19 40L11 44L7 58L7 46L0 53L-16 42L-18 72L-22 39ZM-12 16L0 -7V27ZM8 109V77L13 71L16 91Z') +
    path(blue, 'M-17 103V77L-12 71L-10 97L-14 113ZM0 42L6 49L0 59L-6 49Z')
  const wave = path(paint('wave'), 'M0 144C100 114 94 -29 208 9Q244 21 224 72C192 12 145 88 238 118L361 153L0 225Z') +
    path('#3ce9ee', 'M21 150C135 107 103 -4 202 16C106 23 147 150 21 150M133 128Q176 101 165 44Q163 115 243 137L190 128L210 139Z') +
    path(snow, 'M23 139C110 95 95 19 163 8L151 0L180 6L207 0L200 7Q259 15 221 79Q220 52 196 64L201 53L181 60Q187 33 216 45Q212 19 183 25L161 37L171 23Q142 27 128 66L128 50L105 90L106 75Q76 126 23 139M96 140Q140 136 153 94Q153 119 189 142L154 131L170 148L139 135Z') +
    path('#99ffff', 'M10 157Q120 139 146 49Q126 148 10 157M212 90L220 108L247 118L230 106L243 103Z')
  return gradientScene(
    gradient('ice', ['#fbfffe', '#76ecfa', '#277bba', '#18366c']) +
    gradient('wave', ['#51eaea', '#1162a1', '#0b1941']) +
    gradient('aurora', ['#12dfc000', '#47ffcaad']),
    path(paint('aurora'), 'M0 0H960V54Q841 26 618 131T355 96Q333 49 0 168Z') +
    path('#caffec73', 'M0 164Q325 47 355 96Q315 41 0 146M358 99Q408 199 652 115Q409 216 358 99') +
    repeat(47, i => at(i * 197 % 960, i * 73 % 165, .15 + i % 4 * .09, path(snow, gleam))) +
    repeat(16, i => at(i * 65, 130 + i * 49 % 81, 1.65, shard)) +
    mist(445, 264, 620, 98) +
    pair(at(291, 184, 1.6, shard) + at(367, 176, .9, keep) + at(433, 134, 1.26, keep)) +
    at(480, 68, 1.52, keep) +
    path(blue, 'M321 339L348 234L398 249L480 207L562 249L612 234L639 339Z') +
    pair(path(ice, 'M355 241L398 256L480 215V324H368Z') +
      path(snow, 'M355 241L398 250L480 211V222L434 244L431 271L425 248L398 261L374 253L371 270Z') +
      at(400, 198, .86, keep)) +
    path(blue, 'M448 328L453 244L480 216L507 244L512 328Z') +
    path('#52ecff', 'M458 322L462 251L480 226L498 251L502 322Z') +
    path(snow, 'M466 322V257L480 237L494 257V322Z') +
    mist(480, 313, 220, 53) +
    path(paint('wave'), 'M0 313H960V540H0Z') +
    path('#99ffff', 'M368 317H603L472 322L543 327L451 333L572 340L497 349L576 367L399 356L492 345L391 334L489 328Z') +
    pair(at(-48, 181, 1.68, wave) + at(237, 256, .87, wave) + at(221, 324, 1.35, shard) +
      path('#081733', 'M0 284L189 387L223 382L401 448L480 540H0Z') +
      path(ice, 'M0 284L189 387L223 382L401 448L280 424L222 449L237 405L165 409Z')) +
    path('#081631', 'M0 393L210 461L486 499L713 466L960 388V540H0Z') +
    path('#b0fcff', 'M0 320Q206 513 437 384Q247 510 0 320M635 400Q758 366 791 250Q767 369 635 400M320 415L468 427L522 414L453 435Z') +
    repeat(14, i => at(330 + i * 119 % 314, 78 + i * 73 % 246, .45 + i % 4 * .31, path(snow, gleam))) +
    repeat(64, i => at(i * 179 % 960, 169 + i * 61 % 252, .18 + i % 6 * .15, path(snow, 'M0 -6L3 1L0 6L-2 1Z'))))
}

function stone() {
  const ochre = paint('sand')
  const shade = '#672b32'
  const bright = '#ffe293'
  const pillar = path(shade, 'M-39 187L-31 114L-33 106L-26 66L-30 16L-22 5L7 0L29 9L32 40L25 47L30 88L28 95L41 187Z') +
    path(ochre, 'M-30 16L-2 11L24 14L17 37L20 42L8 47L10 78L0 116L7 136L-19 167L-32 175L-23 67Z') +
    path('#9a4337', 'M-2 11L8 62L4 84L-3 53L-6 90ZM-26 64L7 59L-17 68L-28 97ZM-31 115L21 101L-10 115L-12 128L-34 141Z') +
    path(bright, 'M-30 16L-22 5L7 0L29 9L17 10L7 6L-22 12L-24 36ZM-23 69L-15 67L-25 92ZM-21 22L-15 19L-18 52Z')
  const tower = path(shade, 'M-34 125L-24 31L-30 22V7H-24V0H-14V7H-5V0H5V7H14V0H24V7H30V22L24 31L34 125Z') +
    path(ochre, 'M-34 125L-24 31H9L15 125ZM-30 7H-24V0H-14V7H-5V0H5V7H14V0H24V7H30V15H-30Z') +
    path('#3e2130', 'M-16 87V44L-12 40L-9 44V84ZM-3 79V44L1 40L4 44V76ZM15 79V44L18 41L21 45V81ZM-30 17H30V21H-30Z') +
    path(bright, 'M-30 21H30L25 25H-26ZM-24 31H10L-18 35L-28 116Z')
  return gradientScene(gradient('sand', ['#ffe292', '#e8893f', '#a23a2c', '#5c2430'], 'x2=".15" y2="1"'),
    path('#fff0a680', 'M0 67L440 122L257 111L35 111ZM960 51L656 95L734 76L533 107L960 23ZM648 151L960 114V131Z') +
    path('#c5643c', 'M0 96H162L175 132L208 139L230 198L376 245H610L676 213L689 166L739 160L763 90L844 87L859 125L960 108V378H0Z') +
    mist(490, 240, 600, 102) + at(584, 102, .84, birds) +
    pair(at(290, 153, 1.21, pillar) + at(337, 196, .91, pillar)) +
    path('#602331', 'M477 130V75L480 65L483 75V130Z') +
    path('#b32820', 'M483 78C509 64 531 99 565 74L553 91L568 94Q545 106 518 94T483 96Z') +
    at(480, 112, 1.37, tower) +
    path(shade, 'M300 345L337 263L480 151L623 263L660 345Z') +
    pair(at(407, 165, 1.15, tower) + at(356, 227, .88, tower)) +
    path(ochre, 'M391 321L408 223L480 177L552 223L569 321Z') +
    path('#55202b', 'M405 230L480 182L555 230L551 238L480 198L409 238ZM438 323V239L480 207L522 239V323Z') +
    path(bright, 'M407 223L480 174L553 223L480 183ZM438 323V239L480 207L522 239L480 214L446 241Z') +
    pair(repeat(2, i => at(412 + i * 13, 243 - i * 6, 1, path(shade, 'M0 0L9 -5V72H-7Z') +
      path(bright, 'M0 0L4 -2L-6 67Z')))) +
    path('#fba744', 'M456 321V262Q480 219 504 262V321Z') +
    path('#fffbbe', 'M464 321V265Q480 232 496 265V321Z') +
    path('#a54332', 'M0 277L406 302L554 302L960 265V540H0Z') +
    path(ochre, 'M460 301H500L657 482H267Z') +
    repeat(12, i => {
      const x = 20 + i * i
      return path('#6e2f31', `M${480 - x} ${302 + i * i}h${2 * x}l5 ${1 + i / 2}h-${2 * x + 10}Z`)
    }) +
    mist(478, 305, 240, 45) +
    at(92, 5, 2.74, pillar) + at(228, 215, 1.78, pillar) +
    mirror(at(35, 54, 3, pillar) + at(202, 149, 2.27, pillar)) +
    pair(at(357, 308, .84, pillar) +
      path('#391c2e', 'M0 235L107 324L150 320L175 382L323 402L402 468L480 530V540H0Z') +
      path('#9e4936', 'M107 324L150 320L175 382L323 402L402 468L294 414L179 399L135 354ZM0 235L107 324L0 271Z') +
      path('#ffbc56', 'M135 371Q245 320 419 383Q247 339 135 371M282 390Q346 403 435 374Q404 401 282 390')) +
    pair(at(405, 193, .82, path('#932533', 'M-11 0H11V64L0 79L-11 64Z') +
      path(bright, 'M-9 0H-7V63L0 74L7 63V0H9V64L0 77L-9 64ZM0 9L6 25L0 41L-6 25Z'))) +
    path('#2c182b', 'M0 383L171 460L274 471L510 521L637 501L677 461L960 344V540H0Z') +
    repeat(34, i => at((i % 2 ? 960 : 0) + (i % 2 ? -1 : 1) * (i * 157 % 403), 180 + i * 31 % 249, .28 + i % 5 / 4,
      path(shade, 'M-6 2L-3 -6L5 -3L7 3L1 9Z') + path(bright, 'M-6 2L-3 -6L5 -3L-1 -2Z'))))
}

function gale() {
  const cedar = '#183945'
  const light = '#fff6cf'
  const cloud = path(paint('cloud'), 'M-15 68Q2 32 34 42Q44 17 65 22C86 -18 145 -1 146 30Q178 21 187 48Q218 40 246 72L279 83L0 108Z') +
    path('#fffdebab', 'M0 53Q17 35 34 42Q44 17 65 22C86 -18 145 -1 146 30Q178 21 187 48Q163 26 135 40Q120 -9 71 33Q51 25 34 48Z')
  const pine = path(cedar, 'M-5 91L0 54L-32 46L-14 48L-36 43L-27 38L-19 39L-15 34L-2 38L1 42L-2 26L-21 24L-8 16L-13 15L1 3L16 14L10 15L22 22L3 25L6 37L14 30L28 34L35 41L14 43L5 49L6 65L19 54L35 56L44 64L17 63L5 71L4 91Z') +
    path('#54896b', 'M-36 43L-27 38L-19 39L-15 34L-2 38ZM-21 24L-8 16L6 17ZM1 3L16 14L0 10ZM14 30L28 34L6 37Z')
  const roof = path('#97513a', 'M-51 10H51V23H-51ZM-44 21H-36V71H-44ZM36 21H44V71H36ZM-23 21H-15V71H-23ZM15 21H23V71H15Z') +
    path(cedar, 'M-76 2Q-60 8 -34 0L0 -23L34 0Q60 8 76 2L60 17H-60ZM-43 23H44L37 29H-37Z') +
    path('#417771', 'M-76 2Q-60 8 -34 0L0 -23L34 0Q60 8 76 2Q47 19 0 -12Q-39 17 -76 2') +
    path(light, 'M-75 2Q-47 9 0 -23Q-38 12 -75 2M-61 16H61L51 19H-51ZM-44 27H-41V66H-44ZM15 27H18V66H15ZM-53 57H53V67H-53Z')
  return gradientScene(gradient('cloud', ['#fff6d7', '#bce6dc', '#73afbf']) +
    gradient('cliff', ['#ffdda5', '#aab09a', '#466672', '#172c43']),
    path('#effffeba', 'M0 80Q167 132 398 71Q195 139 0 98M321 62Q676 110 960 27Q646 124 321 62') +
    path('#508993', 'M0 101L59 85L121 277L170 240L207 147L225 142L284 250L324 220L430 366H625L735 131L761 111L812 231L893 149L960 154V456H0Z') +
    repeat(7, i => at(i * 164 - 100, 173 + i * 31 % 54, 1.49, cloud)) +
    at(362, 99, .84, birds) + at(565, 141, .56, birds) +
    path(cedar, 'M478 144V45L480 30L482 45V144ZM472 60L480 44L488 60L480 70Z') +
    path('#d75c30', 'M482 42Q499 32 528 45T591 36Q576 61 530 55T482 62Z') +
    at(480, 95, .7, roof) + at(480, 148, .99, roof) +
    at(376, 241, .67, roof) + at(593, 224, .66, roof) +
    at(480, 202, 1.24, roof) +
    path(paint('cliff'), 'M294 311L351 274L413 274L413 281L551 279L610 257L647 279L625 306L602 314L566 488L452 540L379 431L351 421Z') +
    path('#304960', 'M294 311L351 274L412 281L353 295L378 317L392 396L404 304L417 303L440 481L375 461ZM454 331L484 302L470 513ZM573 289L647 279L625 306L602 314L566 488L523 502Z') +
    path(light, 'M408 265H552V277H408ZM351 274L413 274L371 283L361 306ZM560 296L579 292L536 417ZM434 303L456 296L447 377Z') +
    path(cedar, 'M618 266Q730 335 883 213Q730 354 618 273ZM618 249Q719 310 883 192Q718 316 618 252Z') +
    repeat(12, i => at(620 + i * 15, Math.round(250 + i * (7.6 - i * .65)), 1, path(cedar, 'M0 -4H2V22H0Z'))) +
    at(409, 219, .72, pine) + at(560, 198, .89, pine) + at(337, 253, .44, pine) +
    at(-110, 278, 2.05, cloud) + at(594, 294, 1.78, cloud) + at(320, 378, 1.65, cloud) +
    path('#daffefcf', 'M0 264C201 87 395 265 231 275C104 283 171 138 402 266C601 374 744 307 960 138C737 348 551 375 398 272C201 141 130 270 230 267C354 256 214 115 0 284M251 295C452 445 753 313 673 246Q612 210 577 271Q613 194 681 241C770 312 458 464 251 295') +
    path('#fffef1', 'M276 210C392 201 546 436 864 222C531 451 414 218 276 210M308 325Q509 413 656 317Q522 416 308 325') +
    pair(path('#102737', 'M0 280L138 342L226 409L321 422L407 511L480 540H0Z') +
      at(112, 159, 2.19, pine) + at(232, 322, 1.1, pine)) +
    path('#132738', 'M0 420L213 445L259 483L312 477L507 529L832 412L960 420V540H0Z') +
    repeat(27, i => at(i * 211 % 960, 120 + i * 61 % 296, .36 + i % 5 / 5,
      path(i % 3 ? '#267256' : light, 'M-6 3Q-4 -4 7 -3Q5 2 -6 3'))))
}

function gradientScene(defs: string, scene: string) {
  return { defs, scene }
}

const lands = {
  flame: { draw: flame, sky: ['#1c1232', '#92213d', '#ff7328', '#ffc54e'], sun: 471, haze: '#ff7e24' },
  tide: { draw: tide, sky: ['#071938', '#12517a', '#1bb4bd', '#bfffdc'], sun: 535, haze: '#87fff6' },
  stone: { draw: stone, sky: ['#9b333c', '#fc8540', '#ffcb51', '#ffedb0'], sun: 431, haze: '#ffcc63' },
  gale: { draw: gale, sky: ['#225396', '#559fc2', '#a7e8d8', '#fff6cd'], sun: 542, haze: '#fff4bc' },
}

export function keyArtSvg(faction: FactionId): string {
  const { draw, sky, sun, haze } = lands[faction]
  const { defs, scene } = draw()
  return `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540">
    <defs>${gradient('sky', sky, 'x2="0" y2=".59"')}${glow('mist', haze)}${glow('halo', '#fffadc')}${defs}
      <radialGradient id="edge"><stop offset=".44" stop-color="#060921" stop-opacity="0"/><stop offset="1" stop-color="#080822" stop-opacity=".56"/></radialGradient>
    </defs>
    <rect width="960" height="540" fill="url(#sky)"/>
    ${disk(sun, 149, 192, paint('halo'))}${disk(sun, 149, faction === 'tide' ? 41 : 77, '#fff9ce')}
    ${scene}
    <rect width="960" height="540" fill="url(#edge)"/>
  </svg>`
}

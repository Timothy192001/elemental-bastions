// Where everything stands on a phone in a one-on-one match (Duel, Dojo, Trial, Practice), as numbers (pure): the page's CSS
// is written from them (`phoneCss`), and the test lays the same numbers out as boxes (`phoneBoxes`). Nothing here makes an
// element: it only gives those of the game and of other features a place of their own, clear of the move buttons and of the
// two fighters. `u` is the size of the move buttons (`--ebe-u`), `px` is a fixed length.

export interface Len {
  u: number
  px: number
}
export interface Spot {
  /** from which edge of the usable screen, and how far */
  side: 'left' | 'right'
  x: Len
  /** from its foot */
  y: Len
}
const len = (u: number, px = 0): Len => ({ u, px })

/** The Dodge, a little smaller: at its old size its corner lay in the box of the move over it. In `u`, the middle counted from the bottom right. */
export const DODGE = { x: 136, y: 116, w: 62, h: 62 }
/** Break Free: still the biggest button while held, but no longer over half the ring of moves. */
export const FREE = { x: 158, y: 152, w: 132, h: 84 }

/** px */
export const SIZE = { surge: 56, gauge: 52, line: 4, challenge: { w: 150, h: 44 }, margin: 8 }

/** How far the moves reach: the box of the third (over Dodge) to the left, the second one's top, the fifth one's top. In `u`. */
export const REACH = { third: 222, second: 141, fifth: 250, all: 322 }

/** Held upright: a column at the left edge, over the second move and beside the third; the middle is the fighters'. */
export const UPRIGHT = {
  surge: { side: 'left', x: len(0, 8), y: len(148) } as Spot,
  /** punches' own breath, a thin line right under the stamina */
  line: { side: 'left', x: len(0, 10), y: len(148, 62) } as Spot,
  /** stamina, and over it what charges, why a press did nothing, "Again" */
  column: { side: 'left', x: len(0, 10), y: len(148, 72) } as Spot,
  /** where that column ends, from the right */
  columnEnd: len(REACH.third, 8),
  challenge: { side: 'right', x: len(0), y: len(258) } as Spot,
}

/** Held sideways: stamina at the foot between the stick and the moves, Surge in the gap beside the first move. */
export const SIDEWAYS = {
  surge: { side: 'right', x: len(256), y: len(4) } as Spot,
  line: { side: 'left', x: len(0, 130), y: len(0) } as Spot,
  column: { side: 'left', x: len(0, 130), y: len(0, 8) } as Spot,
  columnEnd: len(326),
  challenge: { side: 'left', x: len(0, 8), y: len(0, 130) } as Spot,
}

const UPRIGHT_ONLY = '(max-width:600px) and (orientation:portrait)'
const GATE = 'body.eb-duel.eb-phone.ebe-ontouch'
const env = (side: string, least: number): string => `max(${least}px,env(safe-area-inset-${side},0px))`
const sum = (base: string, l: Len): string => `calc(${base} + ${l.u}*var(--ebe-u,1px) + ${l.px}px)`

/** `right` / `bottom` as the move buttons count them; `left` from the notch, with its distance as the least. */
const across = (s: Spot): string =>
  s.side === 'right'
    ? `right:${sum(env('right', 4), s.x)}!important;left:auto!important`
    : `left:${s.x.px > 100 ? `calc(env(safe-area-inset-left,0px) + ${s.x.px}px)` : env('left', s.x.px)}!important;right:auto!important`
const up = (s: Spot, least = 4): string => `bottom:${sum(env('bottom', least), s.y)}!important;top:auto!important`
const button = (name: string, b: typeof DODGE): string =>
  `${GATE} #ebe-touch ${name}{--x:${b.x}!important;--y:${b.y}!important;--w:${b.w}!important;--h:${b.h}!important}`

const places = (o: typeof UPRIGHT, foot: number): string => `
${GATE}.ebe-open #ebb-surge-btn,${GATE} .ebus-gauge{${across(o.surge)};${up(o.surge)};transform:none}
${GATE} #ebe-hud .ebe-base{left:${o.column.x.px > 100 ? `calc(env(safe-area-inset-left,0px) + ${o.column.x.px}px)` : env('left', o.column.x.px)};right:${sum(env('right', 4), o.columnEnd)};bottom:${sum(env('bottom', foot), o.column.y)}}
${GATE} #eb-tac-stamina{left:${o.line.x.px > 100 ? `calc(env(safe-area-inset-left,0px) + ${o.line.x.px}px)` : env('left', o.line.x.px)}!important;right:${sum(env('right', 4), o.columnEnd)}!important;${up(o.line, foot)}}
${GATE} #ebb-challenge{${across(o.challenge)};${up(o.challenge)};transform:none}`

export function phoneCss(): string {
  return `
${button('.ebe-dodge', DODGE)}
${GATE} .ebe-dodge .ebe-pic{top:calc(8*var(--ebe-u,1px))}
${GATE} .ebe-dodge .ebe-name{bottom:calc(11*var(--ebe-u,1px))}
${GATE} .ebe-dodge .ebe-sec{inset:calc(6*var(--ebe-u,1px)) 0 calc(22*var(--ebe-u,1px))}
${button('.ebe-free', FREE)}
${GATE} .ebe-free .ebe-pic{top:calc(10*var(--ebe-u,1px));width:calc(34*var(--ebe-u,1px));height:calc(34*var(--ebe-u,1px));margin-left:calc(-17*var(--ebe-u,1px))}
${GATE} .ebe-free .ebe-name{bottom:calc(12*var(--ebe-u,1px))}
${places(SIDEWAYS, 10)}
${GATE} #eb-tac-stamina{box-sizing:border-box;width:auto!important;max-width:180px;height:${SIZE.line}px!important;margin-inline:auto;transform:none!important}
${GATE} #ebe-hud .ebe-row{max-width:100%}
${GATE} #ebe-hud .ebe-stam{box-sizing:border-box;max-width:100%}
${GATE} #ebe-hud .ebe-stam>div{flex:0 1 auto;min-width:0;width:clamp(80px,15vw,170px)}
${GATE} #ebe-hud .ebe-note{box-sizing:border-box;max-width:100%;text-align:center}
/* one word on the full gauge itself, as on the Duel's own Surge button: its two lines lay over the moves */
${GATE} .ebus-name{display:none}
${GATE} .ebus-full .ebus-mark{top:7px}
${GATE} .ebus-full .ebus-dial::after{content:'Surge';position:absolute;left:0;right:0;bottom:9px;text-align:center;font:700 10px/1 system-ui,-apple-system,"Segoe UI",sans-serif;color:#fff}
/* the hits in a row end where the third move begins */
${GATE} #ebco{right:max(calc(50% - 178px),${sum(env('right', 4), len(REACH.third, 10))})}
/* one line at a time over the stamina */
${GATE} :is(.ebe-note,.ebch).on~.ebe-row .ebzu-say{visibility:hidden}
/* who fell is plain with one foe, and the line lay over your own bar */
${GATE} #hud .ebc-feed{display:none!important}
/* the Dojo's read-out: two short lines and Reset beside them, clear of pause, the clock and the moves */
${GATE} #ebj-dojo{box-sizing:border-box;display:grid;grid-template-columns:minmax(0,1fr) 66px;column-gap:8px;align-items:center;top:calc(${env('top', 6)} + 84px);left:${env('left', 8)};right:auto;width:300px;padding:5px 7px}
${GATE} #ebj-dojo[hidden]{display:none}
${GATE} #ebj-dojo>:not(button){grid-column:1}
${GATE} #ebj-dojo .ebj-line{font-size:11.5px;line-height:1.2;min-height:14px}
${GATE} #ebj-dojo .ebj-strip{height:7px;margin:3px 0 2px}
${GATE} #ebj-dojo .ebj-cap{font-size:9px;line-height:1.1}
${GATE} #ebj-dojo .ebj-stats{margin-top:2px;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
${GATE} #ebj-dojo button{grid-column:2;grid-row:1/span 4;width:66px;margin:0;padding:0;font-size:11.5px;letter-spacing:.04em}
${GATE}.ebfh-dojo #ebx-brief{display:none!important}
@media ${UPRIGHT_ONLY}{${places(UPRIGHT, 4)}
${GATE} #ebe-hud .ebe-base{align-items:flex-start}
${GATE} #eb-tac-stamina{max-width:none}
${GATE} #ebe-hud .ebe-row{width:100%;justify-content:flex-start}
${GATE} #ebe-hud .ebe-stam{flex-direction:column;align-items:stretch;gap:3px;width:100%;padding:4px 8px 5px}
${GATE} #ebe-hud .ebe-stam>span{font-size:9px;line-height:1}
${GATE} #ebe-hud .ebe-stam>div{width:100%}
${GATE} #ebe-hud .ebe-held{box-sizing:border-box;max-width:100%;padding:7px 8px 8px;white-space:normal}
${GATE} #ebe-hud .ebe-left div{width:70px}
${GATE} .ebzu-say{left:0;transform:none;box-sizing:border-box;width:100%;white-space:normal}
${GATE} #ebco{right:calc(50% - 178px);top:calc(${env('top', 6)} + 218px)}
${GATE} #ebj-dojo{top:calc(${env('top', 6)} + 92px);left:${env('left', 10)};width:calc(100% - 20px)}
${GATE}.ebfh-dojo #hud .ebm-minimap{display:none!important}
}`
}

export interface Box {
  x: number
  y: number
  w: number
  h: number
}
export interface Phone {
  w: number
  h: number
  inset: { top: number; right: number; bottom: number; left: number }
}

export const isUpright = (p: Phone): boolean => p.w <= 600 && p.h >= p.w

/** What `phoneCss` places, as boxes on a phone whose move buttons have the size `u`. The column is as high as `rows` px. */
export function phoneBoxes(p: Phone, u: number, rows = 52): Record<'surge' | 'line' | 'column' | 'challenge', Box> {
  const upright = isUpright(p)
  const o = upright ? UPRIGHT : SIDEWAYS
  const foot = upright ? 4 : 10
  const of = (l: Len): number => l.u * u + l.px
  const right = Math.max(4, p.inset.right)
  const left = (s: Spot): number => (s.x.px > 100 ? p.inset.left + s.x.px : Math.max(s.x.px, p.inset.left))
  const put = (s: Spot, w: number, h: number, least = 4): Box => ({
    x: s.side === 'left' ? left(s) : p.w - right - of(s.x) - w,
    y: p.h - Math.max(least, p.inset.bottom) - of(s.y) - h,
    w,
    h,
  })
  const room = p.w - right - of(o.columnEnd) - left(o.column)
  return {
    surge: put(o.surge, SIZE.surge, SIZE.surge),
    line: put(o.line, room, SIZE.line, foot),
    column: put(o.column, room, rows, foot),
    challenge: put(o.challenge, SIZE.challenge.w, SIZE.challenge.h),
  }
}

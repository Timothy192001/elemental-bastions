// Where the raid's buttons lie on a phone (pure: numbers, and the CSS made from them). All of them round the right thumb's own
// corner, as Punch, Jump and the moves lie in a match, instead of in five places of which two were over the hero.

/** Pixels in from the right and up from the bottom of what the notch and the home bar leave free. */
export interface Slot {
  right: number
  up: number
  w: number
  h: number
  round: boolean
}
const round = (right: number, up: number, size: number): Slot => ({ right, up, w: size, h: size, round: true })

/** Up on the wall and down on the road never show their first two at once, so they share the best places. */
export const SLOTS = {
  /** the quick throw; on the road Strike */
  main: round(0, 0, 66),
  /** the heavy throw; on the road Guard */
  second: round(74, 0, 60),
  surge: round(142, 0, 52),
  flip: { right: 9, up: 74, w: 50, h: 48, round: false },
  leap: { right: 68, up: 70, w: 52, h: 48, round: false },
} as const satisfies Record<string, Slot>

/** What the wall says (the arc, the threat) and the burst stand over them in one column, the burst nearest to the thumb. */
export const COLUMN = { up: 130, gap: 6, burst: 48 } as const

/** Upright, what a cannon offers has no room beside the corner: to the left of the middle, and the first press over it. */
export const GUN = { left: 40, row: 48, take: 130 } as const

/** Nothing a thumb is meant to meet may be smaller. */
export const LEAST = 44

export interface Box { left: number; top: number; right: number; bottom: number }

/** A slot on a page of this size; `side`, `foot`: what the notch and the home bar take. */
export function boxOf(s: Slot, width: number, height: number, side = 0, foot = 0): Box {
  const right = width - Math.max(12, side) - s.right
  const bottom = height - Math.max(12, foot) - s.up
  return { left: right - s.w, top: bottom - s.h, right, bottom }
}

/** A phone in the raid while the one Orders button is there: without it the gate's row still has this corner. */
export const ON = 'body.eb-phone .ebct-root.ebct-defend.ebod-on'
const R = 'max(12px,env(safe-area-inset-right))'
const B = 'max(12px,env(safe-area-inset-bottom))'

const at = (s: Slot): string => `position:absolute;right:${s.right}px;bottom:${s.up}px;box-sizing:border-box;width:${s.w}px;height:${s.h}px;min-width:0;min-height:0;margin:0;padding:2px${s.round ? ';border-radius:50%' : ''}`
/** An empty point in the corner that its buttons are measured from. */
const corner = `right:${R};bottom:${B};top:auto;left:auto;transform:none;width:0;height:0`

export const CSS = `
${ON} :is(.ebwd-throws,.ebsx-row){${corner}}
${ON} .ebwd-throw:first-child{${at(SLOTS.main)}}
${ON} .ebwd-throw:nth-child(2){${at(SLOTS.second)}}
${ON} .ebwd-throws .ebwd-throw{font-size:11px;letter-spacing:-.02em}
${ON} .ebsx-row button{font-size:11.5px}
${ON} .ebsx-row [data-act=strike]{${at(SLOTS.main)}}
${ON} .ebsx-row [data-act=guard]{${at(SLOTS.second)}}
${ON} .ebsx-row [data-act=flip]{${at(SLOTS.flip)}}

${ON} .ebut{right:${R};bottom:calc(${B} + ${COLUMN.up}px);top:auto;transform:none;width:auto;align-items:flex-end;gap:${COLUMN.gap}px}
${ON} .ebut-aim{order:1;font-size:11.5px;padding:4px 7px}
${ON} .ebut-warn{order:0;font-size:11.5px;padding:4px 7px}
${ON} .ebut .ebut-blast{order:2;min-height:${COLUMN.burst}px;padding:4px 12px}
${ON} .ebut .ebut-leap{${at({ ...SLOTS.leap, up: SLOTS.leap.up - COLUMN.up })};font-size:11.5px;line-height:1.1}

/* (its long name lay across the picture; the ring says what it is, as in a duel) */
${ON} .ebus-gauge{left:auto;right:calc(${R} + ${SLOTS.surge.right}px);bottom:calc(${B} + ${SLOTS.surge.up}px);transform:none}
${ON} .ebus-name{display:none}
${ON} .ebus-full .ebus-mark{top:7px}
${ON} .ebus-full .ebus-dial::after{content:"Surge";position:absolute;left:0;right:0;bottom:9px;text-align:center;font:700 10px/1 system-ui,-apple-system,"Segoe UI",sans-serif;color:#fff}

/* a phone has no E to press */
${ON} .ebwd-gun .ebwd-take{font-size:0;padding:0 18px}
${ON} .ebwd-gun .ebwd-take::before{content:"Fire cannon";font-size:15px}
${ON} .ebwd-gun .ebwd-name{font-size:12px}

/* the same Orders button as in a siege at the War Gate */
${ON} .ebod-raid .ebod-open{min-width:88px;height:44px;padding:0 10px 0 8px;gap:6px;border-radius:12px}

/* the card: as wide as its lines need */
${ON} .ebcw-state{box-sizing:border-box;width:140px;padding:5px 8px 7px}
${ON} .ebcw-state b{font-size:14px}
${ON} .ebcw-state span{margin:1px 0 3px;font-size:12px}
${ON} .ebcw-state .ebcw-bar{grid-template-columns:34px 1fr;margin-top:2px}
${ON} .ebcw-state .ebcw-bar i{height:5px}

@media (orientation:portrait){
${ON} .ebwd-gun{left:calc(50% - ${GUN.left}px);bottom:${B};align-items:flex-start}
${ON} .ebwd-gun .ebwd-take{margin-bottom:${GUN.take}px}
${ON} .ebsx-say{bottom:calc(${B} + 246px)}
}
`

// `siege-clear-words`: the words of a base siege (War Gate, Attack or Defend) as they can be read. Looks only: no element
// is made, nothing can be pressed and nothing is said that was not said before. Every rule waits for `body.eb-siege`, so
// the announcer of the other modes is as it was.

export const WORDS = {
  /** the announcer's letters, and the plate each of its lines lies on (sRGB; the plate lets a little of the field through) */
  ink: [250, 236, 204],
  plate: [17, 14, 11],
  plateAlpha: 0.74,
  /** px round a line's letters; a line is this many times its letters' size high, so two plates never lie over each other */
  pad: { x: 7, y: 1 },
  line: 1.5,
  /** the status card's least width, px (what `astra-siege-compact-hud` gives it), and its most */
  card: { phone: 112, desk: 124, most: 160 },
} as const

const rgb = (c: readonly number[], a?: number): string => (a === undefined ? `rgb(${c.join(',')})` : `rgba(${c.join(',')},${a})`)

/**
 * The announcer. Its span was an inline block without a ground of its own: thin gold letters on a golden evening sky. As
 * plain inline text with its box cloned a line, each line has a plate just as long as its words, like a film's subtitles,
 * and no more of the field is covered than has to be. (Only opacity moves on an inline box, so it fades in and does not rise.)
 */
const announcer = (): string => `
body.eb-siege #ebf-call,body.eb-siege.eb-phone.ebe-open #ebf-call{line-height:${WORDS.line}}
body.eb-siege #ebf-call span{display:inline;padding:${WORDS.pad.y}px ${WORDS.pad.x}px;border-radius:6px;background:${rgb(WORDS.plate, WORDS.plateAlpha)};color:${rgb(WORDS.ink)};
  font-weight:600;text-shadow:none;-webkit-box-decoration-break:clone;box-decoration-break:clone}
`

/**
 * The status card. "Break the wall" and the clock beside it are 8 px wider than the row they share, and "Take the Citadel"
 * wider still, so the clock ran over the card's edge. The card is now as wide as its longest row. It hangs on its right
 * edge (`right:`), so it grows into the free side; the figures all have one width, so it does not twitch as they count.
 */
const card = (): string => `
body.eb-siege .ebsg-root .ebsg-status,body.eb-siege.ebsc-on .ebsg-root .ebsg-status{box-sizing:border-box;width:max-content;min-width:${WORDS.card.desk}px;max-width:${WORDS.card.most}px}
body.eb-siege.eb-phone .ebsg-root .ebsg-status,body.eb-siege.ebsc-on.eb-phone .ebsg-root .ebsg-status{min-width:${WORDS.card.phone}px}
body.eb-siege .ebsg-root .ebsg-status .ebsg-top{gap:8px}
`

export const CSS = announcer() + card()

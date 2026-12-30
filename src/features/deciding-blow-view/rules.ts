// When a fight is decided, and what of the page makes room for it. Pure: no page. README.md.

/** The class on `body` from a duel's "K.O.", "Time" or "Draw" until the next round is called. */
export const DECIDED = 'eblb-round'

/** Is this the call that ends a round? (`DuelHud.say` in game.ts: "K.O. · You win the round", "Time · Round lost", "Draw") */
export const endsRound = (call: string): boolean => /^(K\.O\.|Time) · |^Draw$/.test(call)

/** What nobody can use once it is decided: the moves, the stick (and the ring that shows a new player where it is), the stamina,
 *  the tips, the orders and the sound button. */
const IDLE = ['#ebe-hud', '#touch', '.ebfr', '#hint', '#lookmsg', '.ebe-pillar', '#eb-tac-stamina', '#hud .ebod', '#hud #mute'] as const

/**
 * A round of a duel, and the last seconds of any match (`data-state` is the game's own). The end card brings its own picture.
 * The two and three a side of the Arena have calls and rounds of their own (`ebtm-on`): only the end of the match counts there.
 *
 * The buttons are out of sight, not gone: a thumb that waits on the stick for the next round is still on it when it starts.
 */
const WHEN = [`body.${DECIDED}:not(.ebtm-on)`, 'body[data-state]:is([data-state=ending],[data-state=ended])'] as const
const each = (what: string): string => WHEN.map((when) => `${when} ${what}`).join(',')
const idle = each(`:is(${IDLE.join(',')})`)
export const CSS = `
${idle}{opacity:0!important;transition:opacity .2s}
${each('#ebd-call')}{top:auto!important;bottom:max(7vh,calc(env(safe-area-inset-bottom) + 16px));transform:translateX(-50%)!important;width:max-content;white-space:nowrap;font-size:clamp(15px,4.4vw,30px)!important;padding:.5em 1.2em;background:radial-gradient(closest-side,#000b,#0006 60%,#0000);text-shadow:0 1px 2px #000,0 0 8px #000}
@media (prefers-reduced-motion:reduce){${idle}{transition:none}}`

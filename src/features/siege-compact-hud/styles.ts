// `ebtu-`: a base siege's buttons on a phone, smaller, and five of them away while there is nothing to throw at.
/** How big the fight's buttons are against a duel's. None may get smaller than 44 px: the lowest is 62 high in a duel, on the
 *  smallest phone 0.96 of that, so here 51 px. */
export const SIZE = 0.86
export const TUCKED = 'ebtu-tucked'

/** A siege on a phone with the move buttons on it. */
const ON = 'body.eb-siege.eb-phone.ebe-ontouch'
const MOVES = '#ebe-touch .ebe-mv:not(.ebe-dodge,.ebe-block)'

export const CSS = `
/* Every place and size round the buttons is a number of --ebe-u, which the fight's HUD writes on the body. A property cannot
   be reckoned from itself on one element: so the smaller one is made on the body and handed to all that is in it. */
${ON}{--ebtu-u:calc(var(--ebe-u,1px)*${SIZE})}
${ON}>*{--ebe-u:var(--ebtu-u)}
/* the names on one line: the longest ("Roundhouse", "Wall of Wind") has 54 px on the smallest phone */
${ON} #ebe-touch :is(.ebe-mv,.ebe-turn) .ebe-name{font-size:9.5px;font-weight:600;line-height:11px;letter-spacing:-.3px;white-space:nowrap}
${ON} #ebe-touch :is(.ebe-mv,.ebe-turn):not(.ebe-dodge,.ebe-block) .ebe-pic{top:calc(7*var(--ebe-u,1px))}
/* (it keeps its left edge, and the squads' row beside it begins where it did) */
${ON} .ebod-siege .ebod-open{min-width:88px;height:44px;padding:0 10px 0 8px;gap:6px;border-radius:12px}

/* on the march */
${ON} ${MOVES}{transition:opacity .16s ease-out,scale .16s ease-out,visibility 0s}
${ON}.${TUCKED} ${MOVES}{opacity:0;scale:.6;visibility:hidden;pointer-events:none;transition:opacity .16s ease-in,scale .16s ease-in,visibility 0s .16s}
${ON}.${TUCKED} #ebe-touch:not(.held) .ebe-turn :is(.ebe-page,.ebe-pips){display:none}
${ON}.${TUCKED} #ebe-touch .ebe-turn .ebe-name{inset:0;display:grid;place-content:center;font-size:0;line-height:1.1}
${ON}.${TUCKED} #ebe-touch .ebe-turn .ebe-name::before{content:"5";font-size:20px}
${ON}.${TUCKED} #ebe-touch .ebe-turn .ebe-name::after{content:"Moves";font-size:11px}
${ON} #ebe-touch.ebe-calm .ebe-mv{transition:none!important}
@media (prefers-reduced-motion:reduce){${ON} #ebe-touch .ebe-mv{transition:none!important}}
`

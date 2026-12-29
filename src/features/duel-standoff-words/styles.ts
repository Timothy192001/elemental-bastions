// `ebdu-`: the standoff's words, on a plate of their own and clear of the bars, the radar and the buttons. Every rule waits
// for a class that is only on the page while there is something to say.

export const LOOK = {
  /** letters, the title's gold, and the plate (sRGB; it lets a little of the arena through) */
  ink: [250, 240, 214],
  gold: [255, 213, 106],
  plate: [17, 14, 11],
  plateAlpha: 0.78,
} as const

const rgb = (c: readonly number[], a = 1): string => `rgba(${c.join(',')},${a})`
/** What a phone's notch leaves at the top. */
const TOP = 'max(6px,env(safe-area-inset-top))'

export const CSS = `
#ebdu-line{position:absolute;left:50%;top:30%;transform:translateX(-50%);z-index:7;pointer-events:none;box-sizing:border-box;width:max-content;
  max-width:min(460px,calc(100vw - 32px));padding:6px 14px 7px;border-radius:5px 12px;text-align:center;background:${rgb(LOOK.plate, LOOK.plateAlpha)};
  color:${rgb(LOOK.ink)};font:600 15px/1.3 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;text-wrap:balance}
#ebdu-line[hidden]{display:none}
#ebdu-line b{display:block;color:${rgb(LOOK.gold)};font-size:21px;line-height:1.2;letter-spacing:.04em}
body.ebdu-on #ebb-stand,body.ebdu-hush #ebd-call{visibility:hidden}
/* the start card would lie under it; it is only out of sight, so its nine seconds run on */
body.ebdu-on #hud #ebx-brief{visibility:hidden}

body.eb-phone #ebdu-line{top:22%;font-size:13px}
body.eb-phone #ebdu-line b{font-size:17px}
/* a duel held sideways: right under the clock and the rounds, over the foe's head */
@media (max-height:500px){body.eb-phone.eb-duel #ebdu-line{top:calc(${TOP} + 80px);padding:4px 12px 5px;line-height:1.2}}
/* so little height that the moves reach up beside it: left of them */
@media (max-height:350px){body.eb-phone.eb-duel #ebdu-line{left:max(10px,env(safe-area-inset-left));transform:none;font-size:12px;
  max-width:calc(100vw - max(10px,env(safe-area-inset-left)) - max(4px,env(safe-area-inset-right)) - 8px - 214*var(--ebe-u,1px))}
  body.eb-phone.eb-duel #ebdu-line b{font-size:15px}}
/* upright: beside the radar, where the start card stands */
@media (max-width:520px) and (orientation:portrait){body.eb-phone.eb-duel #ebdu-line{top:calc(${TOP} + 116px);left:max(10px,env(safe-area-inset-left));transform:none;max-width:calc(100vw - 138px)}}

/* Punch, while it is the button to hold (the button that was always there; a finger's own look is its "transform") */
body.ebdu-press #touch #btn-attack,body.ebdu-hold #touch #btn-attack{outline:3px solid ${rgb(LOOK.gold)};outline-offset:2px}
body.ebdu-press:not(.ebdu-calm) #touch #btn-attack{animation:ebdu-press .45s ease-in-out infinite alternate}
@keyframes ebdu-press{to{scale:1.06}}
`

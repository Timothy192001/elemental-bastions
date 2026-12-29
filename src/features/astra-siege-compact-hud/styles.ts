// `ebsc-`: the siege's controls made small and kept to the corners. Every rule waits for `body.ebsc-on`, which is there only
// while a base siege is played (War Gate, Attack or Defend): nothing else on any screen changes, and without the plugin all
// of it is as it was. Only sizes, places and looks: no element is made, and nothing that could be pressed goes away.
import { COMPACT, DODGE, ORDER_IDS, ORDER_TINT } from './rules.ts'

const ON = 'body.ebsc-on'
const PHONE = 'body.ebsc-on.eb-phone'
const C = COMPACT

/** The Orders button as a small square in the top-left corner: its flag alone, a dot in the colour of the order that
 *  stands, the words kept for screen readers and its title. */
const chip = (): string => `
${ON} .ebod-siege .ebod-open{display:grid;place-items:center;min-width:0;width:${C.chip.desk}px;height:${C.chip.desk}px;padding:0;gap:0;border-radius:13px;
  border-color:rgba(226,184,74,.7);background:rgba(34,27,15,.74);box-shadow:0 2px 8px rgba(0,0,0,.32);transition:opacity ${C.fade}s ease-out,transform .12s ease-out,background-color .15s}
${PHONE} .ebod-siege .ebod-open{width:${C.chip.phone}px;height:${C.chip.phone}px;border-radius:14px}
${ON} .ebod-siege .ebod-open svg{width:22px;height:22px}
${ON} .ebod-siege .ebod-open>span{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
${ON} .ebod-siege .ebod-open:active{transform:scale(.94)}
${ON} .ebod-siege .ebod-open::after{content:"";position:absolute;right:5px;top:5px;width:9px;height:9px;border-radius:50%;background:var(--ebsc-tint,transparent);
  box-shadow:0 0 0 2px rgba(17,15,12,.92);opacity:0;transition:opacity .2s,background-color .2s}
${ON} .ebod-siege[data-ebsc-order] .ebod-open::after{opacity:1}
${ON} .ebod-siege .ebod-open[aria-expanded=true]{background:#f1ce88;border-color:#ffe2a9;opacity:1}
${ON} .ebod-siege .ebod-open[aria-expanded=true] svg{color:#21180c}
${ON} .ebod-siege .ebod-open[aria-expanded=true]::after{box-shadow:0 0 0 2px #21180c}
${ORDER_IDS.map((id) => `${ON} .ebod-siege[data-ebsc-order=${id}]{--ebsc-tint:${ORDER_TINT[id]}}`).join('\n')}
/* a new order: one ring runs out from the dot */
${ON} .ebod-siege.ebsc-new .ebod-open::before{content:"";position:absolute;right:1px;top:1px;width:17px;height:17px;border-radius:50%;border:2px solid var(--ebsc-tint,#f1ce88);
  pointer-events:none;animation:ebsc-ring .6s ease-out forwards}
@keyframes ebsc-ring{from{opacity:.95;transform:scale(.5)}to{opacity:0;transform:scale(1.9)}}
/* quiet for a while: it steps back, never out of sight; any touch, key, order or warning brings it forward */
${ON}.ebsc-idle .ebod-siege .ebod-open[aria-expanded=false]{opacity:${C.faded}}
`

/** The open drawer: narrower, flatter tiles; on a phone the name alone (the line under it says what the name says). */
const drawer = (): string => `
${ON} .ebod-siege .ebod-drawer{width:min(${C.drawer.desk}px,calc(100vw - 24px));margin-top:5px;padding:6px;gap:5px;border-radius:14px}
${PHONE} .ebod-siege .ebod-drawer{width:min(${C.drawer.phone}px,calc(100vw - 20px))}
${ON} .ebod-siege :is(.ebod-tile,.ebho-order,.ebho-more,.ebrh-tile){min-height:${C.tile.desk}px;gap:2px;padding:4px 2px;border-radius:11px}
${PHONE} .ebod-siege :is(.ebod-tile,.ebho-order,.ebho-more,.ebrh-tile){min-height:${C.tile.phone}px}
${ON} .ebod-siege .ebod-tile[data-id=guns]{min-height:${C.touch}px;padding:3px 10px}
${ON} .ebod-siege :is(.ebod-tile,.ebho-order,.ebho-more) svg{width:19px;height:19px}
${ON} .ebod-siege :is(.ebod-tile,.ebho-order,.ebho-more)>b{font-size:12.5px}
${ON} .ebod-siege :is(.ebod-tile,.ebho-order)>small{font-size:10.5px}
${PHONE} .ebod-siege :is(.ebod-tile:not([data-id=guns]),.ebho-order)>small{display:none}
${ON} .ebod-siege .ebod-chip{min-height:${C.touch}px}
/* the squads' row and the warnings stand beside the button, which is narrower now */
${ON} .ebod-siege .ebmo{left:${C.chip.desk + 8}px}
${PHONE} .ebod-siege .ebmo{left:${C.chip.phone + 8}px}
${ON} .ebod-siege .ebmo-squads{max-width:calc(100vw - ${372 - (122 - (C.chip.phone + 8))}px - env(safe-area-inset-left) - env(safe-area-inset-right))}
`

/** Squad by squad (behind the drawer's last chip): the same pieces, closer together, none under a finger's size. */
const squads = (): string => `
${ON} .ebsg-left{gap:5px}
${ON} .ebsg-squads{grid-template-rows:repeat(2,${C.card.h}px);grid-auto-columns:${C.card.w}px;max-width:${C.card.w * 3 + 8}px}
${ON} .ebsg-root .ebsg-card{padding:2px 4px 5px 8px}
${ON} .ebsg-root .ebsg-order{width:${C.wheelOpener.w}px;height:${C.wheelOpener.h}px;border-radius:11px;font-size:11px}
${ON} .ebsg-root .ebsg-order svg{width:19px;height:19px}
${PHONE} .ebsg-root .ebsg-order small{display:none}
${ON} .ebsg-root .ebsg-lane{width:${C.lane.w}px;height:${C.lane.h}px;font-size:11px}
${ON} .ebsg-root[data-side=defend] .ebsg-lane{width:${C.laneDefend.w}px;height:${C.laneDefend.h}px}
${ON} .ebsg-root .ebsg-trap{width:${C.trap.w}px;height:${C.trap.h}px}
${ON} .ebsg-root .ebsg-stance{width:${C.stance.w}px;height:${C.stance.h}px;font-size:10.5px}
${ON} .ebsg-say{max-width:${C.card.w * 3 + 8}px}
`

/** What is only read (the status and the map), in the top-right corner: smaller and lighter, the same lines. */
const corner = (): string => `
${PHONE} .ebsg-root{--map:${C.map.phone}px}
${ON} .ebsg-map{background:rgba(20,17,14,.6);border-color:rgba(226,184,74,.38)}
${ON} .ebsg-status{width:${C.status.desk}px;padding:3px 7px 4px;border-radius:8px;background:rgba(20,17,14,.68);font-size:10.5px}
${PHONE} .ebsg-status{width:${C.status.phone}px}
${ON} .ebsg-status .ebsg-top strong{font-size:14px}
${ON} .ebsg-bar{height:3px;margin:2px 0}
@media (max-height:350px){${PHONE} .ebsg-root{--map:${C.map.short}px}}
`

/** Low quality draws no shadows or soft edges here; Reduce motion (the setting or the device's) moves nothing. */
const calm = (): string => `
${ON}.ebsc-lean :is(.ebod-siege .ebod-open,.ebod-siege .ebod-drawer){box-shadow:none}
${ON}.ebsc-calm :is(.ebod-siege .ebod-open,.ebod-siege .ebod-open::after){transition:none}
${ON}.ebsc-calm .ebod-siege.ebsc-new .ebod-open::before{animation:none;display:none}
@media (prefers-reduced-motion:reduce){
  ${ON} :is(.ebod-siege .ebod-open,.ebod-siege .ebod-open::after){transition:none}
  ${ON} .ebod-siege.ebsc-new .ebod-open::before{animation:none;display:none}
}
`

/** The combat buttons, drawn smaller (the unit the controller writes on the touch layer) and closer into their corner. The
 *  round Dodge as `duel-footwork-camera` has it in a one-on-one: at its old size its box lay in the move's over it and in
 *  Punch's. In the game's units, its middle counted from the bottom right. */
const pad = (): string => `
${PHONE} #ebe-touch .ebe-dodge{--x:${DODGE.x}!important;--y:${DODGE.y}!important;--w:${DODGE.w}!important;--h:${DODGE.w}!important}
${PHONE} #ebe-touch .ebe-dodge .ebe-pic{top:calc(8*var(--ebe-u,1px))}
${PHONE} #ebe-touch .ebe-dodge .ebe-name{bottom:calc(11*var(--ebe-u,1px))}
${PHONE} #ebe-touch .ebe-dodge .ebe-sec{inset:calc(6*var(--ebe-u,1px)) 0 calc(22*var(--ebe-u,1px))}
`

export const CSS = [chip(), drawer(), squads(), corner(), pad(), calm()].join('')

// The bending moves on screen, for the device in use: always the five of the page in use (loadouts.ts), in the player's
// own order, with the button that brings the next page and "1/3" on it. The runner builds this once per bender.
//  - Computer and controller: a strip along the bottom, the five moves with icon, name and key (or button), the Dodge,
//    and Switch Set with the next page's icons; the stamina bar over it.
//  - Phone: the five round Punch, Jump and a Dodge that is always there, the Set button at the right edge,
//    a small stamina bar at the bottom middle.
//  - Everywhere: a ring that runs down while a move cools, a dim look when stamina is short, the move under way lit,
//    a refused press shaken with the reason, and the Break-Free line (a big button on a phone) while held.
// It only shows and passes presses on (bending-input.ts); the rules are bending.ts. `ebe-` CSS, injected once
// (`ebo-` belongs to pad-hud.ts). Nothing is written to the page in a frame where nothing changed.

import { FAMILY_CSS, STRIP, icon, shortName } from './bend-icons.ts'
import { BENDING, type BendDeny, type BendHudState } from './bending.ts'
import { ringSteps } from './ring-steps.ts'
import { bendKit, bendKitId, DENY_WORDS, DODGE_KEY, PAGE_KEYS, PHONE_PAD, SET_KEY, breakingLine, heldLine, padCaps, phoneScale, type BendDevice, type BendInput, type PhoneSpot } from './bending-input.ts'
import { BEND_MOVES, type BendMoveId } from './bending-moves.ts'
import { getPages, loadoutVersion, turnPage } from './loadouts.ts'
import { PAD_NAMES, type PadStyle } from './gamepad.ts'
import { getSettings, onSettingsChange } from './settings.ts'

export interface BendHudView extends BendHudState {
  device: BendDevice
  /** which names a controller's buttons go by (gamepad.ts padStyle) */
  padStyle: PadStyle
}

const CSS = `
${FAMILY_CSS}
#ebe-hud,#ebe-touch{--plate:rgba(18,15,12,.84);--txt:#f9f1dd;--dark:#17130f;color:var(--txt);font:600 11px/1.1 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-user-select:none;user-select:none}
#ebe-hud{position:absolute;inset:0;z-index:5;pointer-events:none}
#ebe-hud[hidden],body:not(.ebe-ontouch) #ebe-touch{display:none!important}
#ebe-hud svg,#ebe-touch svg{display:block;width:100%;height:100%;fill:currentColor}
#ebe-hud .l,#ebe-touch .l{fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
#ebe-hud .t,#ebe-touch .t{stroke-width:1.5}
#ebe-hud .k,#ebe-touch .k{fill:none;stroke:var(--dark);stroke-width:1.2;stroke-linejoin:round}

/* the bottom middle, one over the other: the Break-Free line, why a press did nothing, stamina, the strip */
.ebe-base{position:absolute;left:0;right:0;bottom:calc(max(10px,env(safe-area-inset-bottom))/var(--ebe-zoom,1));display:flex;flex-direction:column;align-items:center;gap:6px;zoom:var(--ebe-zoom,1)}
.ebe-note{padding:4px 11px;border-radius:9px;background:rgba(92,20,12,.92);border:1px solid #ff9a7d;color:#ffe9e0;font-size:12.5px;opacity:0;transition:opacity .25s}
.ebe-note.on{opacity:1;transition:none}
.ebe-note.go{background:rgba(44,32,8,.92);border-color:#ffe08a;color:#fff0c4}
.ebe-stam{display:flex;align-items:center;gap:8px;padding:4px 10px;border-radius:9px;background:var(--plate)}
.ebe-row{display:flex;align-items:center;gap:8px}
.ebe-pillar{position:relative;display:flex;align-items:center;gap:5px;height:19px;padding:0 9px 0 6px;border-radius:9px;overflow:hidden;background:var(--plate);box-shadow:inset 0 0 0 1px rgba(233,178,84,.6);color:#f4d49a;font-size:11px;white-space:nowrap;font-variant-numeric:tabular-nums}
.ebe-pillar[hidden],.ebe-els[hidden]{display:none}
.ebe-pillar svg{position:relative;width:13px!important;height:13px!important;margin:0!important;flex:none;fill:currentColor;stroke:currentColor;stroke-width:1.5}
.ebe-pillar span{position:relative}
.ebe-pillar i{position:absolute;left:0;right:0;bottom:0;height:3px;transform-origin:0 50%;background:#e9b254}
.ebe-pillar.cooling{color:#b7ab93;box-shadow:inset 0 0 0 1px rgba(255,246,224,.25)}
.ebe-pillar.deny{color:#fff;background:rgba(140,30,18,.85);box-shadow:inset 0 0 0 1.5px #ff8a6b}
.ebe-els .ebe-fire{--c:#ff9a5c}.ebe-els .ebe-air{--c:#cfe9ea}
.ebe-els{display:flex;align-items:center;gap:6px;pointer-events:auto;margin-bottom:2px}
.ebe-els button{min-width:58px;height:30px;padding:0 10px;border-radius:9px;border:0;color:var(--c);background:var(--plate);box-shadow:inset 0 0 0 1.5px color-mix(in srgb,var(--c) 60%,transparent);font:700 12px/1 system-ui,-apple-system,"Segoe UI",sans-serif;touch-action:none;cursor:pointer}
.ebe-els button.pick{background:var(--c);color:var(--dark)}
.ebe-ontouch .ebe-els{gap:4px}
.ebe-ontouch .ebe-els button{min-width:46px;height:44px;padding:0 3px}
@media (max-width:660px){.ebe-ontouch .ebe-els{flex-wrap:wrap;justify-content:center;max-width:100px}}
.ebe-ontouch .ebe-els kbd{display:none!important}
.ebe-ontouch .ebe-row{flex-wrap:wrap;justify-content:center;gap:5px}
.ebe-stam span{letter-spacing:.09em;text-transform:uppercase;font-size:10px;color:#d8efbf}
.ebe-stam div{position:relative;width:300px;height:9px;border-radius:5px;background:#3a362e;overflow:hidden}
.ebe-stam i{position:absolute;inset:0;transform-origin:0 50%;background:linear-gradient(#c3f08c,#86cc55)}
.ebe-stam u{position:absolute;top:0;bottom:0;left:25%;width:1px;background:rgba(0,0,0,.45)}
.ebe-stam u+u{left:50%}.ebe-stam u+u+u{left:75%}
/* the cost of the move that was refused, under the fill */
.ebe-stam b{position:absolute;top:0;bottom:0;left:0;border-right:2px solid #fff;background:repeating-linear-gradient(115deg,#ff785a 0 4px,#78200f 4px 8px);opacity:0}
.ebe-stam.low i{background:linear-gradient(#ffb48f,#e8663f)}
.ebe-stam.no{outline:2px solid #ff8a6b}
.ebe-stam.no b{opacity:1}

.ebe-strip{display:flex;gap:9px;margin-top:6px}
.ebe-group{--c:#e9dcbc;position:relative;display:flex;gap:2px;padding:10px 5px 5px;border-radius:13px;background:var(--plate);border:1px solid color-mix(in srgb,var(--c) 55%,transparent)}
.ebe-head{position:absolute;left:10px;top:-9px;display:flex;align-items:center;gap:5px;height:18px;padding:0 8px 0 5px;border-radius:9px;background:var(--dark);border:1px solid color-mix(in srgb,var(--c) 55%,transparent);color:var(--c);font-size:10px;letter-spacing:.1em;text-transform:uppercase}
.ebe-group[hidden]{display:none}
/* Switch Set: the page in use, and the next one's moves */
.ebe-set{--c:#ffe3a6;pointer-events:auto;cursor:pointer;min-width:104px;font:inherit;color:inherit;text-align:center}
.ebe-set:hover .ebe-name{color:#fff}
.ebe-page{display:grid;place-items:center;height:40px;font:800 22px/1 system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--c);font-variant-numeric:tabular-nums}
.ebe-page small{font-size:13px;opacity:.75;font-weight:700}
.ebe-after{display:flex;justify-content:center;gap:2px}
.ebe-after svg{width:14px!important;height:14px!important;opacity:.8}
.ebe-turned{animation:ebe-turn .22s ease-out}
@keyframes ebe-turn{from{opacity:.25;translate:0 6px}}
.ebe-head svg{width:12px!important;height:12px!important}
.ebe-cell{position:relative;min-width:77px;display:grid;justify-items:center;align-content:start;gap:4px;padding:5px 5px 4px;border-radius:9px;border:1.5px solid transparent}
.ebe-ic{position:relative;width:40px;height:40px;padding:6px;border-radius:12px;color:var(--c);background:rgba(255,246,224,.07)}
.ebe-name{white-space:nowrap;font-size:11px;letter-spacing:-.01em;text-align:center}
#ebe-hud kbd{display:inline-grid;place-items:center;min-width:17px;height:17px;padding:0 4px;box-sizing:border-box;border-radius:5px;background:#f4ead2;color:#1a140d;font:700 11px/1 system-ui,-apple-system,"Segoe UI",sans-serif;letter-spacing:0;box-shadow:0 1px 0 #8c7a55}
#ebe-hud kbd[hidden]{display:none}
.ebe-cell kbd{position:absolute;left:0;top:2px}
/* the second set of keys, as an empty key so it is not taken for a count of seconds */
.ebe-cell em{position:absolute;right:1px;top:4px;min-width:13px;height:13px;padding:0 2px;font:600 9px/13px system-ui,-apple-system,"Segoe UI",sans-serif;text-align:center;color:#d6caad;border:1px solid rgba(214,202,173,.45);border-radius:4px}
.ebe-cell em:empty{display:none}
/* controller: round face buttons; the moves stand out while a shoulder is held */
.ebe-head kbd{width:auto!important}
#ebe-hud.ebe-pad :is(.ebe-cell,.ebe-held) kbd{border-radius:50%;min-width:20px;width:20px;height:20px;padding:0;font-size:12px}
#ebe-hud.ebe-pad .ebe-held kbd{width:27px;height:27px;font-size:16px}
.ebe-pad .ebe-cell em{border:0;font-size:10px}
.ebe-pad .ebe-group.lit{border-color:var(--c);box-shadow:0 0 0 1px var(--c),0 0 18px color-mix(in srgb,var(--c) 55%,transparent)}

/* a controller on a phone: small icons, names on two lines */
.ebe-small .ebe-strip{gap:5px}
.ebe-small .ebe-group{gap:0;padding:10px 3px 2px}
.ebe-small .ebe-cell{width:57px;min-width:0;gap:2px;padding:2px 0;border-width:1px}
.ebe-small .ebe-ic{width:33px;height:33px;padding:4px;border-radius:10px;left:4px}
.ebe-small .ebe-cell.ebe-set{width:88px}
.ebe-small .ebe-page{height:33px}
.ebe-small .ebe-name{display:grid;place-items:center;height:21px;white-space:normal;font-size:10px;line-height:1.02}
.ebe-small .ebe-cell kbd{left:1px;top:1px}
.ebe-small .ebe-cell em{display:none}
.ebe-small .ebe-sec{font-size:16px}
.ebe-small .ebe-stam div{width:200px}

/* a move, in the strip or under the thumb: the ring runs down as it cools */
#ebe-hud .ebe-ring,#ebe-touch .ebe-ring{position:absolute;inset:0;width:100%;height:100%;margin:0;fill:none;stroke:var(--c);opacity:0;overflow:visible}
.ebe-ring path:first-child{stroke:#fff6e0;opacity:.2}
.cool .ebe-ring{opacity:1!important}
.ebe-sec{position:absolute;inset:0;display:grid;place-items:center;font:800 19px/1 system-ui,-apple-system,"Segoe UI",sans-serif;color:#fff;text-shadow:0 0 3px #000,0 1px 2px #000;opacity:0}
.cool .ebe-sec{opacity:1}
.cool .ebe-pic{opacity:.16}
.dear .ebe-pic{filter:grayscale(1);opacity:.4}
.dear .ebe-name{color:#bdb39b}
.ebe-cell.on{border-color:var(--c);background:color-mix(in srgb,var(--c) 26%,transparent)}
.ebe-cell.on .ebe-ic{background:var(--c);color:var(--dark)}
.ebe-cell.on .k{stroke:var(--c)!important}
.on .ebe-pic{opacity:1!important;filter:none!important}
.on .ebe-sec,.on .ebe-ring{opacity:0!important}
.ebe-cell.no{border-color:#ff8a6b;background:rgba(140,30,18,.6)}
.no .ebe-name{color:#fff!important}
.no .ebe-pic{opacity:.8!important;filter:none!important}

/* held: the line and the time left */
.ebe-held{display:grid;justify-items:center;gap:7px;margin-bottom:2px;padding:10px 18px 11px;border-radius:14px;white-space:nowrap;
  background:rgba(10,26,40,.9);border:1.5px solid #8fdcff;box-shadow:0 0 26px rgba(110,205,255,.45);font-size:17px}
.ebe-held p{margin:0}
.ebe-held.stun{background:rgba(44,28,10,.92);border-color:#ffd479;box-shadow:0 0 26px rgba(255,205,110,.35)}
.ebe-held[hidden]{display:none}
.ebe-held b{font-size:21px;color:#bfeaff;margin-right:5px}
.ebe-held.stun b{color:#ffe0a0}
#ebe-hud .ebe-held kbd{height:24px;min-width:24px;padding:0 6px;font-size:15px;margin:0 3px;vertical-align:1px}
.ebe-left{display:flex;align-items:center;gap:8px;font-size:12px;font-variant-numeric:tabular-nums}
.ebe-left div{width:190px;height:6px;border-radius:3px;background:rgba(255,255,255,.18);overflow:hidden}
.ebe-left i{display:block;height:100%;transform-origin:0 50%;background:#8fdcff}
.stun .ebe-left{display:none}
.going .ebe-left{visibility:hidden}

/* ---- the phone ---- */
#ebe-touch{position:absolute;inset:0;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)}
#ebe-touch button,body.eb-bend #touch #pad>:is(#btn-attack,#btn-jump){position:absolute;display:grid;place-items:center;margin:0;padding:0;min-height:0;min-width:0;pointer-events:auto;touch-action:none;-webkit-tap-highlight-color:transparent;-webkit-touch-callout:none;
  right:calc(max(4px,env(safe-area-inset-right)) + (var(--x) - var(--w)/2)*var(--ebe-u,1px));bottom:calc(max(4px,env(safe-area-inset-bottom)) + (var(--y) - var(--h)/2)*var(--ebe-u,1px));width:calc(var(--w)*var(--ebe-u,1px));height:calc(var(--h)*var(--ebe-u,1px))}
/* a finger a little off the button still counts; the buttons stand 6 px apart, so half of that each: with more, the edge
   of one lay over its neighbour's */
#ebe-touch button::before{content:'';position:absolute;inset:-3px;border-radius:inherit}
#ebe-touch button{border:0;color:var(--txt);background:var(--plate);box-shadow:inset 0 0 0 1.5px color-mix(in srgb,var(--c) 60%,transparent),0 1px 5px rgba(0,0,0,.4);font-size:calc(11*var(--ebe-u,1px))}
#ebe-touch .ebe-mv{border-radius:calc(19*var(--ebe-u,1px))}
#ebe-touch .ebe-mv[hidden]{display:none}
.ebe-mv .ebe-pic{position:absolute;left:50%;top:calc(8*var(--ebe-u,1px));width:calc(29*var(--ebe-u,1px));height:calc(29*var(--ebe-u,1px));margin-left:calc(-14.5*var(--ebe-u,1px));color:var(--c)}
.ebe-mv .ebe-name{position:absolute;left:0;right:0;bottom:calc(9*var(--ebe-u,1px));font-size:inherit}
.ebe-mv .ebe-sec{inset:calc(3*var(--ebe-u,1px)) 0 calc(20*var(--ebe-u,1px));font-size:calc(27*var(--ebe-u,1px))}
/* cooling: the plate goes dark, the seconds stand big where the icon was, the name keeps off the ring */
#ebe-touch button.ebe-mv.cool:not(.on,.down,.no,.next){background:rgba(8,10,14,.9);box-shadow:inset 0 0 0 1px rgba(255,246,224,.16),0 1px 5px rgba(0,0,0,.4)}
.ebe-mv.cool .ebe-name{font-size:calc(10*var(--ebe-u,1px));color:#d3cab6}
#ebe-touch :is(.ebe-dodge,.ebe-block){border-radius:50%}
#ebe-touch .ebe-block{--c:#ffe3a6}
.ebe-block :is(.ebe-ring,.ebe-sec){display:none}
.ebe-block .ebe-pic{top:calc(10*var(--ebe-u,1px))}
.ebe-block .ebe-name{bottom:calc(12*var(--ebe-u,1px))}
.ebe-stam.guard{outline:2px solid #ffe3a6}
.ebe-dodge .ebe-pic{top:calc(12*var(--ebe-u,1px))}
.ebe-dodge .ebe-name{bottom:calc(15*var(--ebe-u,1px))}
.ebe-dodge .ebe-sec{inset:calc(8*var(--ebe-u,1px)) 0 calc(27*var(--ebe-u,1px))}
.ebe-cell.next,#ebe-touch button.next{border-color:#ffe08a;box-shadow:inset 0 0 0 2px #ffe08a,0 0 14px rgba(255,214,110,.75);animation:ebe-next .36s ease-in-out infinite alternate}
@keyframes ebe-next{to{filter:brightness(1.35)}}
.ebe-calm .ebe-cell.next,#ebe-touch.ebe-calm button.next{animation:none}
#ebe-touch button.on{background:color-mix(in srgb,var(--c) 42%,var(--dark));box-shadow:inset 0 0 0 3px var(--c),0 0 16px color-mix(in srgb,var(--c) 70%,transparent)}
#ebe-touch button.down{transform:scale(.93);background:color-mix(in srgb,var(--c) 34%,var(--dark))}
#ebe-touch button.no{background:rgba(140,30,18,.92);box-shadow:inset 0 0 0 3px #ff8a6b}
/* the Set button: which page of how many, and a dot for each */
#ebe-touch .ebe-turn{--c:#ffe3a6;border-radius:calc(19*var(--ebe-u,1px));background:rgba(58,44,18,.92);box-shadow:inset 0 0 0 2px var(--c),0 1px 5px rgba(0,0,0,.4)}
.ebe-turn .ebe-page{position:absolute;left:0;right:0;top:calc(9*var(--ebe-u,1px));height:auto;font-size:calc(21*var(--ebe-u,1px))}
.ebe-turn .ebe-page small{font-size:calc(14*var(--ebe-u,1px))}
.ebe-turn .ebe-page span{display:block}
.ebe-turn .ebe-name{position:absolute;left:0;right:0;bottom:calc(18*var(--ebe-u,1px));font-size:inherit}
.ebe-pips{position:absolute;left:0;right:0;bottom:calc(9*var(--ebe-u,1px));display:flex;justify-content:center;gap:calc(4*var(--ebe-u,1px))}
.ebe-pips i{width:calc(5*var(--ebe-u,1px));height:calc(5*var(--ebe-u,1px));border-radius:50%;background:rgba(255,246,224,.3)}
.ebe-pips i.up{background:var(--c)}
#ebe-touch .ebe-free{--c:#8fdcff;display:none;border-radius:calc(26*var(--ebe-u,1px));font-size:calc(19*var(--ebe-u,1px));background:rgba(12,40,62,.94);box-shadow:inset 0 0 0 3px #8fdcff,0 0 26px rgba(110,205,255,.75);color:#eaf8ff;animation:ebe-call .7s ease-in-out infinite alternate}
.ebe-free .ebe-pic{position:absolute;left:50%;top:calc(14*var(--ebe-u,1px));width:calc(44*var(--ebe-u,1px));height:calc(44*var(--ebe-u,1px));margin-left:calc(-22*var(--ebe-u,1px));color:#8fdcff}
.ebe-free .ebe-name{position:absolute;left:0;right:0;bottom:calc(17*var(--ebe-u,1px));font-size:inherit}
#ebe-touch.held .ebe-free{display:block}
#ebe-touch.going .ebe-free{background:#8fdcff;color:#0a2233;animation:none}
#ebe-touch.going .ebe-free .ebe-pic{color:#0a2233}
#ebe-touch.held :is(.ebe-mv,.ebe-turn){opacity:0}
@keyframes ebe-call{to{box-shadow:inset 0 0 0 4px #d6f3ff,0 0 40px rgba(150,225,255,1)}}

/* Punch and Jump are the page's own buttons, put where the rest sit */
body.eb-bend #touch #pad{display:contents}
body.eb-bend #touch #pad>button{display:none}
body.eb-bend #touch #pad>:is(#btn-attack,#btn-jump){border-radius:50%;border:2px solid rgba(243,230,200,.75);background:rgba(18,15,12,.8);color:#f9f1dd;font:700 calc(17*var(--ebe-u,1px))/1 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
body.eb-bend #touch #pad>#btn-jump{font-size:calc(14*var(--ebe-u,1px))}
body.eb-bend #touch #pad>:is(#btn-attack,#btn-jump):active{transform:scale(.94);background:rgba(120,90,40,.85)}
body.eb-bend :is(#btn-attack,#btn-jump)::before,body.eb-bend :is(#btn-attack,#btn-jump)::after{content:none!important}
body.eb-bend:not(.ebe-ontouch) #touch #pad>button{display:none!important}
.ebe-ontouch .ebe-strip{display:none}
/* between the stick and the buttons */
.ebe-ontouch .ebe-base{bottom:max(10px,env(safe-area-inset-bottom));left:calc(env(safe-area-inset-left) + 130px);right:calc(max(4px,env(safe-area-inset-right)) + 326*var(--ebe-u,1px));zoom:1;gap:5px}
/* the breath of punches and kicks (game.ts): a thin line under the strip, not across its keys (a phone's place: style.css) */
#eb-tac-stamina{box-sizing:border-box;bottom:calc(max(10px,env(safe-area-inset-bottom)) - 7px)!important;height:4px!important}
.ebe-ontouch .ebe-stam div{width:clamp(96px,17vw,190px);height:8px}
.ebe-ontouch .ebe-held{font-size:14px;padding:8px 14px 9px;gap:5px;text-align:center}
.ebe-ontouch .ebe-held b{display:block;font-size:19px;margin:0 0 2px}
.ebe-ontouch .ebe-left div{width:110px}
/* the moves are where the Sound button and the kill feed sit: the first joins the row at the top, a duel needs no second */
body.eb-bend.ebe-ontouch:not(.ebe-open) #hud .ebc-feed{display:none!important}
body.ebe-open.ebe-ontouch.eb-bend #hud .ebc-feed{top:calc(max(8px,env(safe-area-inset-top)) + 58px)!important;left:max(10px,env(safe-area-inset-left))!important;right:auto!important;align-items:flex-start}
.ebe-ontouch.eb-phone #hud #mute{top:max(6px,env(safe-area-inset-top));left:calc(50% + 74px);right:auto;height:36px;min-height:0;padding:0 11px;border-radius:18px;font-size:12px}
/* the duel's bars keep clear of what stands beside them: on a phone the round clock would be under the row at the top
   and the foe's bar under the radar; a small window has the buttons on the left and the radar in the way */
body.eb-bend.eb-phone #ebd-hud{top:calc(max(6px,env(safe-area-inset-top)) + 40px);width:min(600px,72vw,calc(100vw - 2*(max(8px,env(safe-area-inset-right)) + 98px)))}
body.eb-bend:not(.eb-phone) #ebd-hud{width:min(860px,calc(100vw - 316px))}
/* no room for the radar over the moves (a phone's browser with its bars showing); there is one foe */
@media (max-height:350px){.ebe-ontouch #hud .ebm-minimap{display:none!important}}
/* the start card stands under your own bar, so the round's call ("Hajime!") has the middle to itself */
body.eb-bend.eb-phone[data-state='play'] #ebx-brief.show{top:calc(max(6px,env(safe-area-inset-top)) + 84px);left:max(10px,env(safe-area-inset-left));transform:none;max-width:min(270px,calc(50vw - 104px - max(10px,env(safe-area-inset-left))));text-align:left}
/* ... and on a phone the call stands right under the clock, above the buttons; its longest ("K.O. · You win the round")
   stays on one line */
@media (max-height:500px){body.eb-bend.eb-phone #ebd-call{top:calc(max(6px,env(safe-area-inset-top)) + 102px);width:max-content;font-size:clamp(20px,3.6vw,30px)}}
/* (a phone's browser with its bars showing: the buttons reach up beside it, so it keeps to the space between them and
   grows downwards) */
@media (max-height:350px){body.ebe-ontouch.eb-phone #ebd-call{top:calc(max(6px,env(safe-area-inset-top)) + 84px);transform:translateX(-50%);font-size:20px;max-width:max(120px,calc(100vw - 2*(max(4px,env(safe-area-inset-right)) + 257*var(--ebe-u,1px))))}}
/* a small window on a computer has those buttons at its left: the call goes under their row; and anywhere the note about
   catching the mouse waits until the call has been said */
@media (max-height:500px){body.eb-bend:not(.eb-phone) #ebd-call{top:136px;width:max-content;font-size:20px}}
body.eb-bend:has(#ebd-call:not([hidden])) #lookmsg{visibility:hidden}
/* the small round buttons at the top (and Sound, wherever it is) take a thumb a little off them */
body.eb-bend.eb-phone :is(.ebs-settings-button,.ebt-help,.ebf-pause-btn,#mute)::after{content:'';position:absolute;inset:-6px}
body.eb-bend.eb-phone:not(.ebe-ontouch) #mute::after{inset:-12px -6px}

/* the page's tip line goes over the strip; it and the start card make way for the Break-Free line */
body.eb-bend:not(.ebe-ontouch) #hint{bottom:var(--ebe-tip,176px);width:max-content;padding:6px 14px;border-radius:10px;background:rgba(18,15,12,.6)}
body.eb-bend #hint:empty{display:none}
/* every move finds the foe by itself: no aim mark */
body.eb-bend #crosshair{display:none}
.ebe-caught :is(#hint,#ebx-brief){visibility:hidden}

/* what makes no sense here: the usual element, skill, swap, dash, block, heavy and Surge buttons, the move wheel, the
   Storm and Challenge buttons, the controller's move strip and card, the vitals (the duel's bars show health) and the
   duel's empty Balance and Surge rows */
body.eb-bend :is(#btn-block,#btn-dodge,#btn-dash,#btn-art,#btn-art2,#btn-swap,#ebb-heavy,#ebu-block,#ebu-btn,#ebu-wheel,#ebz-moves,#ebo-strip,#ebo-card){display:none!important}
body.eb-bend:not(.ebe-open) :is(#ebb-surge-btn,#ebz-btn,#ebb-challenge,#vitals,#ebb-vit,#ebb-target,.ebd-bal,.ebd-surge){display:none!important}
/* every other mode has the health bar, the target, Surge and the Storm too; its Energy and flight rows are the stamina's now */
body.ebe-open.eb-bend #vitals :is(.art,#trait){display:none!important}
body.ebe-open.eb-bend:not(.eb-phone) #vitals{bottom:calc(max(10px,env(safe-area-inset-bottom)) + 104px);width:230px;min-width:0;box-sizing:border-box}
body.ebe-open.eb-bend.ebe-ontouch :is(#ebb-surge-btn,#ebz-btn){right:calc(max(4px,env(safe-area-inset-right)) + 336*var(--ebe-u,1px))!important;width:56px;height:56px;padding:0;font-size:12px;letter-spacing:0}
body.ebe-open.eb-bend.ebe-ontouch #ebb-surge-btn{font-size:11px}
body.ebe-open.eb-bend.ebe-ontouch #ebb-surge-btn{bottom:calc(max(4px,env(safe-area-inset-bottom)) + 112*var(--ebe-u,1px))}
body.ebe-open.eb-bend.ebe-ontouch #ebz-btn{bottom:calc(max(4px,env(safe-area-inset-bottom)) + 176*var(--ebe-u,1px))}

.ebe-shake{animation:ebe-no .26s linear}
.ebe-pop .ebe-pic{animation:ebe-back .3s ease-out}
@keyframes ebe-no{20%{translate:-5px}45%{translate:4px}70%{translate:-3px}}
@keyframes ebe-back{0%{filter:brightness(2.1);scale:1.25}}
.ebe-calm,.ebe-calm *{animation:none!important;transition:none!important}
`

/** What the jump pillar's readout shows. */
export interface PillarView {
  /** seconds until another may rise, of how many; used: this airtime has had its one */
  left: number
  cooldown: number
  used: boolean
  /** presses refused so far, and why the last was */
  denied: number
  why: 'air' | 'cooldown' | 'high'
}
const PILLAR_WORDS: Record<PillarView['why'], string> = {
  air: 'One pillar a jump: land first',
  cooldown: 'The pillar is not ready yet',
  high: 'Too high for a pillar',
}

/** A refused press stays marked this long, the reason a little longer (s). */
const NO_TIME = 0.45
const NOTE_TIME = 1.1
/** After the ice the Break Free button swallows touches this long (s): the last tap of a hurried thumb would otherwise
 * land on the move under it. */
const FREE_LINGER = 0.3
/** The strip's own width (px): it shrinks to fit a narrower window. */
const STRIP_W = 660
/** ... and in its small form, for a controller on a phone: small icons, names on two lines. */
const STRIP_SMALL_W = 480

/** The cooldown ring of a w x h button with corners r: a faint track and the part still to run, from the top round. */
function ring(w: number, h: number, r: number, line: number): string {
  const a = line / 2
  const q = r - a
  const d = `M${w / 2} ${a}H${w - r}A${q} ${q} 0 0 1 ${w - a} ${r}V${h - r}A${q} ${q} 0 0 1 ${w - r} ${h - a}H${r}A${q} ${q} 0 0 1 ${a} ${h - r}V${r}A${q} ${q} 0 0 1 ${r} ${a}Z`
  return `<svg class="ebe-ring" viewBox="0 0 ${w} ${h}" stroke-width="${line}"><path d="${d}"/><path d="${d}" pathLength="100"/></svg>`
}

const escapeHtml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')

/** One move on screen, a cell of the strip or a phone button: its move changes with the page. */
interface Slot {
  el: HTMLElement
  id: BendMoveId
  arc: SVGPathElement
  sec: HTMLElement
  /** what it shows, packed into one number: the page is only touched when that changes */
  shown: number
  cooling: boolean
  /** in how many steps its ring runs down this time (`ringSteps`) */
  steps: number
}

function slot(el: HTMLElement, id: BendMoveId): Slot {
  return { el, id, arc: el.querySelector('.ebe-ring path:last-child') as SVGPathElement, sec: el.querySelector('.ebe-sec') as HTMLElement, shown: -1, cooling: false, steps: 1 }
}

export class BendHud {
  private on = false
  private readonly root: HTMLElement
  private readonly touch: HTMLElement
  private readonly group: HTMLElement
  /** the strip's five, and its Dodge */
  private readonly cells: Slot[]
  private readonly roll: Slot
  private readonly thumbs: Slot[]
  private readonly dodge: Slot
  /** Switch Set, in the strip and under the thumb */
  private readonly sets: HTMLElement[]
  private readonly stam: HTMLElement
  private readonly fill: HTMLElement
  private readonly need: HTMLElement
  private readonly note: HTMLElement
  private readonly held: HTMLElement
  private readonly heldText: HTMLElement
  private readonly heldFill: HTMLElement
  private readonly heldSec: HTMLElement

  /** the moves of this HUD (the player's element) and where each stands in the controller's list */
  private readonly kit = bendKit()
  private readonly at = Object.fromEntries(this.kit.order.map((id, i) => [id, i])) as Record<BendMoveId, number>
  private readonly gone = new AbortController()
  private readonly kitId = bendKitId()
  /** the page the buttons are dressed in, and of which version of the player's pages */
  private page = -1
  private version = -1
  private blockEl: HTMLElement
  private device: BendDevice | null = null
  private style: PadStyle = 'xbox'
  private capsN = -1
  private lit = false
  private stamShown = -1
  private heldBy: BendHudState['held'] = null
  /** the press to break free has counted; the ice bursts in a moment */
  private breaking = false
  private heldShown = -1
  private linger = 0
  private deniedT = Infinity
  private off: () => void = () => {}
  private noT = 0
  private noteT = 0
  private marked: HTMLElement | null = null
  private refitT = 0
  private refused = 0
  private readonly els: HTMLElement
  private readonly pillar: HTMLElement
  private pillarShown = ''
  private pillarNo = 0
  private pillarNoT = 0
  private elsShown = ''
  private lastNo: { id: BendMoveId | null; why: BendDeny } | null = null

  constructor(
    parent: HTMLElement,
    private input: BendInput,
  ) {
    if (!document.getElementById('ebe-css')) {
      const st = document.createElement('style')
      st.id = 'ebe-css'
      st.textContent = CSS
      document.head.appendChild(st)
    }
    const cell = `<div class="ebe-cell"><div class="ebe-ic"><div class="ebe-pic"></div>${ring(40, 40, 12, 3)}<span class="ebe-sec"></span></div><kbd></kbd><em></em><span class="ebe-name"></span></div>`
    const count = '<div class="ebe-page"></div>'
    this.root = document.createElement('div')
    this.root.id = 'ebe-hud'
    this.root.hidden = true
    this.root.innerHTML = `<div class="ebe-base"><div class="ebe-held" role="status" hidden><p></p><div class="ebe-left"><div><i></i></div><span></span></div></div><div class="ebe-note"></div><div class="ebe-els" hidden></div><div class="ebe-row"><div class="ebe-stam"><span>Stamina</span><div><b></b><i></i><u></u><u></u><u></u></div></div><div class="ebe-pillar" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 22 8 7l3-3 4 2 2 16zM3 22h18"/></svg><span></span><i></i></div></div><div class="ebe-strip"><div class="ebe-group ebe-five"><div class="ebe-head"><span></span><kbd hidden></kbd></div>${cell.repeat(5)}</div><div class="ebe-group">${cell}</div><div class="ebe-group"><div class="ebe-cell ebe-set" role="button" aria-label="Next set of moves">${count}<kbd></kbd><span class="ebe-name"></span></div></div></div></div>`
    parent.appendChild(this.root)
    const q = (sel: string): HTMLElement => this.root.querySelector(sel) as HTMLElement
    this.stam = q('.ebe-stam')
    this.fill = q('.ebe-stam i')
    this.need = q('.ebe-stam b')
    this.note = q('.ebe-note')
    this.held = q('.ebe-held')
    this.els = q('.ebe-els')
    this.pillar = q('.ebe-pillar')
    this.heldText = q('.ebe-held p')
    this.heldFill = q('.ebe-left i')
    this.heldSec = q('.ebe-left span')
    this.group = q('.ebe-five')
    const all = [...this.root.querySelectorAll<HTMLElement>('.ebe-cell:not(.ebe-set)')].map((el) => slot(el, 'dodge'))
    this.roll = all.pop()!
    this.cells = all
    const set = q('.ebe-set')
    // (in a window with the mouse free it can be clicked too)
    set.addEventListener('pointerdown', (e) => {
      e.preventDefault()
      e.stopPropagation()
      this.input.nextPage()
    })

    // the phone's buttons, in the page's own touch layer beside Punch and Jump
    this.touch = document.createElement('div')
    this.touch.id = 'ebe-touch'
    this.touch.hidden = true
    ;(document.getElementById('touch') ?? parent).appendChild(this.touch)
    this.sets = [set, this.button('set', 'ebe-turn', `${count}<span class="ebe-name">Set</span><div class="ebe-pips"></div>`, () => {
      if (!this.shut) this.input.nextPage()
    })]
    this.sets[1].setAttribute('aria-label', 'Next set of moves')
    const thumb = (spot: PhoneSpot, cls: string): Slot => {
      const p = PHONE_PAD[spot]
      const el = this.button(spot, `ebe-mv ${cls}`, `<div class="ebe-pic"></div>${ring(p.w, p.h, p.round ? p.w / 2 : 19, 4)}<span class="ebe-sec"></span><span class="ebe-name"></span>`, () => {
        if (this.shut) return
        if (spot === 'dodge') return this.input.push(s.id)
        held = s.id
        this.input.down(held)
      })
      const s = slot(el, 'dodge')
      // held, the move charges; let go, it goes off. (A touch the system takes away throws nothing)
      let held: BendMoveId | null = null
      const up = (e: Event): void => {
        if (!held) return
        if (e.type === 'pointerup') this.input.up(held)
        else this.input.lost()
        held = null
      }
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) el.addEventListener(ev, up)
      return s
    }
    this.thumbs = (['m0', 'm1', 'm2', 'm3', 'm4'] as const).map((spot) => thumb(spot, ''))
    this.dodge = thumb('dodge', 'ebe-dodge')
    this.dress(this.dodge, 'dodge')
    this.dress(this.roll, 'dodge')
    // Block: up for as long as the finger stays
    this.blockEl = this.button('block', 'ebe-mv ebe-block', '<div class="ebe-pic"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.800 20.600 5v6.200c0 5.200-3.400 9-8.600 11-5.200-2-8.600-5.800-8.600-11V5z"/><path class="k" d="M12 5v14M6 9.600h12"/></svg></div><span class="ebe-name">Block</span>', () => {
      this.input.blockTouch = true
    })
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) this.blockEl.addEventListener(ev, () => (this.input.blockTouch = false))
    this.button('free', 'ebe-free', `<div class="ebe-pic">${icon('break-free')}</div><span class="ebe-name">Break Free</span>`, () => {
      if (this.linger <= 0) this.input.push('break-free')
    })
    this.turn()
    for (const [id, spot] of [['btn-attack', 'punch'], ['btn-jump', 'jump']] as const) {
      const el = document.getElementById(id)
      if (el) place(el, spot)
    }
    // a mark that has played is taken off, so the next one plays again
    const done = (e: AnimationEvent): void => {
      if (e.animationName === 'ebe-no' || e.animationName === 'ebe-back') (e.target as Element).closest('.ebe-shake,.ebe-pop')?.classList.remove('ebe-shake', 'ebe-pop')
    }
    this.root.addEventListener('animationend', done)
    this.touch.addEventListener('animationend', done)
    window.addEventListener('resize', () => this.fit(true), { signal: this.gone.signal })
    this.off = onSettingsChange(() => this.fit())
  }

  /** Another bender takes over: this one's buttons go. */
  dispose(): void {
    this.show(false)
    this.gone.abort()
    this.off()
    this.root.remove()
    this.touch.remove()
  }

  /** adds / removes body.eb-bend; hidden costs nothing */
  show(on: boolean): void {
    if (on === this.on) return
    this.on = on
    this.root.hidden = this.touch.hidden = !on
    document.body.classList.toggle('eb-bend', on)
    this.device = null
    this.lit = false
    this.deniedT = Infinity
    this.setHeld(null)
    this.free()
    this.unmark()
    this.note.classList.remove('on')
    this.noteT = 0
    // (said at once, not with the first update: that comes after the fly-in, which showed a phone the keyboard's strip)
    document.body.classList.toggle('ebe-ontouch', on && this.input.device() === 'touch')
    if (on) this.fit(true)
  }

  /** Puts the page in use on the buttons, and says which it is. */
  private turn(): void {
    const { page, pages } = this.input
    this.page = page
    this.version = loadoutVersion()
    const list = getPages(this.kitId)
    const moves = list[page] ?? list[0]
    moves.forEach((id, i) => {
      this.dress(this.cells[i], id)
      this.dress(this.thumbs[i], id)
    })
    const after = list[turnPage(page, pages)]
    for (const el of this.sets) {
      ;(el.querySelector('.ebe-page') as HTMLElement).innerHTML = `<span>${page + 1}<small>/${pages}</small></span>`
      el.setAttribute('aria-label', `Set ${page + 1} of ${pages}: tap for the next five moves`)
    }
    ;(this.sets[0].querySelector('.ebe-name') as HTMLElement).innerHTML = pages > 1 ? `<div class="ebe-after">${after.map(icon).join('')}</div>` : 'One set'
    ;(this.sets[1].querySelector('.ebe-pips') as HTMLElement).innerHTML = list.map((_, i) => `<i class="${i === page ? 'up' : ''}"></i>`).join('')
    ;(this.group.querySelector('.ebe-head span') as HTMLElement).textContent = `Set ${page + 1}/${pages}`
    for (const el of [...this.cells, ...this.thumbs].map((s) => s.el.querySelector('.ebe-pic') as HTMLElement)) {
      el.classList.remove('ebe-turned')
      if (this.on) {
        void el.offsetWidth
        el.classList.add('ebe-turned')
      }
    }
    this.caps()
  }

  update(v: BendHudView, dt: number): void {
    if (!this.on) return
    if (this.refitT > 0 && (this.refitT -= dt) <= 0) this.fit()
    if (v.device !== this.device || v.padStyle !== this.style || this.input.capsN !== this.capsN) this.label(v)

    if (this.input.page !== this.page || loadoutVersion() !== this.version) this.turn()
    this.stam.classList.toggle('guard', v.guard)
    this.blockEl.classList.toggle('on', v.guard)

    if (v.device === 'touch') {
      for (const s of this.thumbs) this.paint(s, v)
      this.paint(this.dodge, v)
    } else {
      for (const s of this.cells) this.paint(s, v)
      this.paint(this.roll, v)
      const lit = !!this.input.shoulder()
      if (lit !== this.lit) this.group.classList.toggle('lit', (this.lit = lit))
    }

    const st = Math.round(Math.max(0, Math.min(1, v.stamina)) * 200)
    if (st !== this.stamShown) {
      this.stamShown = st
      this.fill.style.transform = `scaleX(${st / 200})`
      this.stam.classList.toggle('low', st < 50)
    }

    const breaking = !!v.held && v.active === 'break-free'
    if (v.held !== this.heldBy || breaking !== this.breaking) this.setHeld(v.held, breaking)
    if (v.held === 'ice') {
      const tenths = Math.ceil(v.heldShare * BENDING.held.freeze * 10)
      if (tenths !== this.heldShown) {
        this.heldShown = tenths
        this.heldSec.textContent = `${(tenths / 10).toFixed(1)} s`
        this.heldFill.style.transform = `scaleX(${v.heldShare.toFixed(3)})`
      }
    }
    if (this.linger > 0 && (this.linger -= dt) <= 0) this.free()

    // a refusal is new when its clock has jumped back
    if (v.denied && v.deniedT < this.deniedT && v.deniedT < 0.25) this.refuse(v.denied)
    this.deniedT = v.deniedT
    if (this.noT > 0 && (this.noT -= dt) <= 0) this.unmark()
    if (this.noteT > 0 && (this.noteT -= dt) <= 0) this.note.classList.remove('on')
  }

  /** Earth's jump pillar under the stamina's bar: ready, the seconds until it is, or why a press did nothing (null: another element). */
  setPillar(v: PillarView | null, dt: number): void {
    if (this.pillar.hidden !== !v) this.pillar.hidden = !v
    if (!v) {
      this.pillarNo = 0
      return
    }
    if (v.denied > this.pillarNo) {
      this.pillarNoT = NOTE_TIME
      this.pillar.classList.remove('ebe-shake')
      void this.pillar.offsetWidth
      this.pillar.classList.add('ebe-shake')
      this.note.textContent = PILLAR_WORDS[v.why]
      this.note.classList.add('on')
      this.note.classList.remove('go')
      this.noteT = NOTE_TIME
    }
    this.pillarNo = v.denied
    this.pillarNoT = Math.max(0, this.pillarNoT - dt)
    const tenths = Math.ceil(v.left * 10)
    const state = v.left > 0 ? 'cool' : v.used ? 'used' : 'ready'
    if (state === 'ready') this.pillarNoT = 0
    const shown = `${state}${tenths}${this.pillarNoT > 0}`
    if (shown === this.pillarShown) return
    this.pillarShown = shown
    this.pillar.classList.toggle('cooling', state !== 'ready')
    this.pillar.classList.toggle('deny', this.pillarNoT > 0)
    ;(this.pillar.querySelector('span') as HTMLElement).textContent = state === 'cool' ? `Pillar ${(tenths / 10).toFixed(1)} s` : state === 'used' ? 'Land first' : 'Pillar ready'
    ;(this.pillar.querySelector('i') as HTMLElement).style.transform = `scaleX(${(1 - Math.min(1, v.left / Math.max(0.01, v.cooldown))).toFixed(3)})`
  }

  /** The Harmonist's four elements, the one in use lit; a tap (or its key) goes on to another. Null: a bender of one element. */
  setElements(list: readonly { id: string; name: string }[] | null, now: string, pick: (id: string) => void): void {
    const shown = list ? now : ''
    if (shown === this.elsShown) return
    this.elsShown = shown
    this.els.hidden = !list
    if (!list) return
    if (!this.els.childElementCount) {
      for (const e of list) {
        const b = document.createElement('button')
        b.type = 'button'
        b.tabIndex = -1
        b.className = `ebe-${e.id}`
        b.dataset.el = e.id
        b.textContent = e.name
        b.addEventListener('pointerdown', (ev) => {
          ev.preventDefault()
          ev.stopPropagation()
          pick(e.id)
        })
        this.els.appendChild(b)
      }
      const key = document.createElement('kbd')
      key.textContent = 'Y'
      this.els.appendChild(key)
    }
    for (const b of this.els.querySelectorAll<HTMLElement>('button')) b.classList.toggle('pick', b.dataset.el === now)
  }

  /** for the test hook */
  info(): Record<string, unknown> {
    const box = (el: Element): number[] => {
      const r = el.getBoundingClientRect()
      return [r.left, r.top, r.width, r.height].map((n) => Math.round(n))
    }
    const slots = this.device === 'touch' ? [...this.thumbs, this.dodge] : [...this.cells, this.roll]
    return {
      on: this.on,
      device: this.device,
      page: this.page + 1,
      pages: this.input.pages,
      set: box(this.sets[this.device === 'touch' ? 1 : 0]),
      stance: this.input.stance,
      held: this.held.hidden ? '' : this.heldText.textContent,
      note: this.note.classList.contains('on') ? this.note.textContent : '',
      refused: this.refused,
      lastNo: this.lastNo,
      moves: slots.map((s) => ({ id: s.id, label: s.el.querySelector('kbd')?.textContent ?? '', state: s.el.className.replace(/ebe-\S+/g, '').trim(), box: box(s.el) })),
      size: document.body.style.getPropertyValue(this.device === 'touch' ? '--ebe-u' : '--ebe-zoom'),
    }
  }

  // ---- the pieces --------------------------------------------------------------------------------------------------

  /** Held, or just out of it: Break Free lies over the moves and the Set button, and they do nothing. */
  private get shut(): boolean {
    return !!this.heldBy || this.linger > 0
  }

  /** A phone button: it acts as the finger lands, and the finger is its own until it lifts (the camera never sees it). */
  private button(spot: PhoneSpot, cls: string, html: string, act: () => void): HTMLElement {
    const el = document.createElement('button')
    el.type = 'button'
    el.tabIndex = -1 // Space and the controller's menu focus stay away from it
    el.className = cls
    el.innerHTML = html
    place(el, spot)
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault()
      e.stopPropagation()
      el.classList.add('down')
      act()
    })
    const up = (): void => el.classList.remove('down')
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) el.addEventListener(ev, up)
    // no zoom on a double tap, no text loupe, no focus, no menu on a long press
    el.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false })
    for (const ev of ['mousedown', 'contextmenu'] as const) el.addEventListener(ev, (e) => e.preventDefault())
    this.touch.appendChild(el)
    return el
  }

  /** Gives a button its move. */
  private dress(s: Slot, id: BendMoveId): void {
    s.id = id
    s.shown = -1
    s.cooling = false
    for (const f of new Set(this.kit.order.map((m) => BEND_MOVES[m].family))) s.el.classList.toggle(`ebe-${f}`, BEND_MOVES[id].family === f)
    s.el.classList.remove('no', 'next', 'cool', 'ebe-shake', 'ebe-pop')
    ;(s.el.querySelector('.ebe-pic') as HTMLElement).innerHTML = icon(id)
    ;(s.el.querySelector('.ebe-name') as HTMLElement).textContent = s.el.parentElement === this.touch ? shortName(id) : (STRIP[id] ?? BEND_MOVES[id].name)
    s.el.dataset.move = id
    s.el.setAttribute('aria-label', BEND_MOVES[id].name)
  }

  private paint(s: Slot, v: BendHudView): void {
    const m = v.moves[this.at[s.id]]
    const cooling = m.seconds > 0.02
    if (cooling && !s.cooling) s.steps = ringSteps(m.seconds / Math.max(0.01, m.cd))
    const step = cooling ? Math.max(1, Math.ceil(m.cd * s.steps)) : 0
    const sec = cooling ? Math.min(99, Math.ceil(m.seconds)) : 0
    const on = v.active === s.id
    const shown = step + sec * 128 + (m.dear ? 1 << 14 : 0) + (on ? 1 << 15 : 0) + (m.next ? 1 << 16 : 0)
    if (shown === s.shown) return
    s.shown = shown
    s.el.classList.toggle('cool', cooling)
    s.el.classList.toggle('dear', m.dear)
    s.el.classList.toggle('on', on)
    s.el.classList.toggle('next', !!m.next)
    if (m.next && this.noT <= 0) {
      // (for as long as the window is open)
      this.note.textContent = `Again: ${m.next}`
      this.note.classList.add('on', 'go')
      this.noteT = 0.45
    }
    if (cooling) {
      const left = (100 * step) / s.steps
      s.arc.style.strokeDasharray = `${left} 200`
      s.arc.style.strokeDashoffset = `${left - 100}`
      const text = `${sec}`
      if (s.sec.textContent !== text) s.sec.textContent = text
    } else if (s.cooling && !m.dear) s.el.classList.add('ebe-pop') // ready again
    s.cooling = cooling
  }

  private label(v: BendHudView): void {
    const device = v.device
    this.device = device
    this.style = v.padStyle
    this.capsN = this.input.capsN
    document.body.classList.toggle('ebe-ontouch', device === 'touch')
    this.root.classList.toggle('ebe-pad', device === 'pad')
    this.caps()
    if (this.heldBy) this.setHeld(this.heldBy, this.breaking)
    for (const s of [...this.cells, this.roll, ...this.thumbs, this.dodge]) s.shown = -1
    this.fit()
  }

  /** What each button is called on the device in use. */
  private caps(): void {
    const pad = this.device === 'pad'
    const n = PAD_NAMES[this.style]
    const page = this.cells.map((c) => c.id)
    ;[...this.cells, this.roll].forEach((s, i) => {
      const main = s.el.querySelector('kbd') as HTMLElement
      const other = s.el.querySelector('em') as HTMLElement
      if (pad) {
        const caps = padCaps(s.id, page, this.style)
        main.textContent = caps.face
        other.textContent = caps.alone ? `or ${caps.alone}` : ''
      } else {
        main.textContent = this.input.keyCap(s === this.roll ? DODGE_KEY : PAGE_KEYS[0][i])
        other.textContent = s === this.roll ? '' : this.input.keyCap(PAGE_KEYS[1][i])
      }
    })
    const hold = this.group.querySelector('.ebe-head kbd') as HTMLElement
    hold.hidden = !pad
    hold.textContent = `${n.lb} ${n.lt} ${n.rb}`
    ;(this.sets[0].querySelector('kbd') as HTMLElement).textContent = pad ? n.r3 : SET_KEY
  }

  /** The moment after the ice is over: every button does its own job again. */
  private free(): void {
    this.linger = 0
    this.input.caught = false
    this.touch.classList.remove('held', 'going')
  }

  private setHeld(by: BendHudState['held'], breaking = false): void {
    const was = this.heldBy
    this.heldBy = by
    this.breaking = breaking
    this.heldShown = -1
    this.held.hidden = !by
    document.body.classList.toggle('ebe-caught', !!by)
    if (by) {
      this.linger = 0
      this.input.caught = true
      this.noteT = 0
      this.note.classList.remove('on')
      this.held.classList.toggle('stun', by === 'stun')
      this.held.classList.toggle('going', breaking)
      this.touch.classList.add('held')
      this.touch.classList.toggle('going', breaking) // (stays lit till the button goes)
      // the first word stands out and the buttons look like buttons
      const line = breaking ? breakingLine(by) : heldLine(by, this.device ?? 'keys', this.style, this.input.keyCap, (cap) => `<kbd>${escapeHtml(cap)}</kbd>`)
      this.heldText.innerHTML = line.replace(/^\S+/, '<b>$&</b>')
    } else if (was) this.linger = FREE_LINGER
  }

  /** The press that did nothing: its button shakes, the reason is said, and for stamina the bar shows what it costs. */
  private refuse(why: BendDeny): void {
    const id = this.input.asked
    this.refused++
    this.lastNo = { id, why }
    this.unmark()
    const s = (this.device === 'touch' ? [...this.thumbs, this.dodge] : [...this.cells, this.roll]).find((c) => c.id === id)
    if (s) {
      this.marked = s.el
      s.el.classList.add('no', 'ebe-shake')
    }
    if (why === 'stamina' && id) {
      this.need.style.width = `${BEND_MOVES[id].cost}%`
      this.stam.classList.add('no')
    }
    this.noT = NO_TIME
    this.note.textContent = DENY_WORDS[why]
    this.note.classList.remove('go')
    this.note.classList.add('on')
    this.noteT = NOTE_TIME
  }

  private unmark(): void {
    this.noT = 0
    this.marked?.classList.remove('no', 'ebe-shake')
    this.marked = null
    this.stam.classList.remove('no')
  }

  /** Sizes for this screen and the HUD size setting. `again`: once more shortly after (a phone being turned tells its
   * new notch a moment later than its new size). */
  private fit(again = false): void {
    if (!this.on) return
    if (again) this.refitT = 0.5
    const { hudScale, reduceMotion } = getSettings()
    const pad = getComputedStyle(this.touch) // its padding is the notch and the home bar
    const w = window.innerWidth - parseFloat(pad.paddingLeft) - parseFloat(pad.paddingRight)
    const h = window.innerHeight - parseFloat(pad.paddingTop) - parseFloat(pad.paddingBottom)
    document.body.style.setProperty('--ebe-u', `${phoneScale(w, h, hudScale).toFixed(3)}px`)
    const small = w < 900 || h < 480
    this.root.classList.toggle('ebe-small', small)
    const zoom = Math.min(hudScale, small ? 1 : 2, (w - 16) / (small ? STRIP_SMALL_W : STRIP_W))
    document.body.style.setProperty('--ebe-zoom', zoom.toFixed(3))
    // the page's tip line stands over the strip, the stamina bar and the reason of a refused press
    document.body.style.setProperty('--ebe-tip', `${Math.round(16 + (small ? 138 : 160) * zoom)}px`)
    this.root.classList.toggle('ebe-calm', reduceMotion)
    this.touch.classList.toggle('ebe-calm', reduceMotion)
  }
}

/** Puts a phone button in its place (bending-input.ts PHONE_PAD; the CSS above does the sums). */
function place(el: HTMLElement, spot: PhoneSpot): void {
  const p = PHONE_PAD[spot]
  for (const k of ['x', 'y', 'w', 'h'] as const) el.style.setProperty(`--${k}`, `${p[k]}`)
}

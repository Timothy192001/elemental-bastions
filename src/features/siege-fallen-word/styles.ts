// `ebyf-`: the line over a fallen hero, and the fight's buttons while they do nothing.

/** On `body` while the hero is down. */
export const DOWN = 'ebyf-down'

// (they keep their places and still take a finger; the stick stays lit, for a thumb held on it walks on as the hero gets up)
const IDLE = ':is(#ebe-touch,#btn-attack,#btn-jump)'

export const CSS = `
.ebyf{position:fixed;z-index:4;left:0;right:0;top:calc(25% + 116px);margin:0 auto;width:max-content;max-width:min(360px,84vw);box-sizing:border-box;display:flex;align-items:center;gap:12px;padding:7px 20px 7px 8px;border-radius:32px;pointer-events:none;user-select:none;-webkit-user-select:none;
  color:#e9dcbc;background:rgba(14,12,10,.88);border:1px solid rgba(255,138,117,.5);font:600 14px/1.25 system-ui,-apple-system,"Segoe UI",sans-serif;animation:ebyf-in .18s ease-out both}
.ebyf b{display:block;font:600 21px/1.1 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;letter-spacing:.02em;color:#ffd9cf}
.ebyf-count{position:relative;flex:none;width:44px;height:44px;display:grid;place-items:center;color:#fff3d6;font-size:20px;font-variant-numeric:tabular-nums}
.ebyf-count svg{position:absolute;inset:0;transform:rotate(-90deg)}
.ebyf-count circle{fill:none;stroke:rgba(255,255,255,.16);stroke-width:4}
.ebyf-count circle+circle{stroke:#ff8a75}
.ebyf[data-told=back]{padding-left:20px;border-color:rgba(159,208,143,.6)}
.ebyf[data-told=back] b{color:#d6f3c4}
.ebyf[data-told=back] :is(.ebyf-count,.ebyf-more){display:none}
@keyframes ebyf-in{from{opacity:0;transform:translateY(6px)}}
.ebyf[data-still]{animation:none}
@media (prefers-reduced-motion:reduce){.ebyf{animation:none}}
/* Phones, held sideways and upright: between the announcer's lines and the hero. */
@media (max-height:480px){.ebyf{top:calc(max(8px,env(safe-area-inset-top)) + 150px);font-size:12px;max-width:44vw}.ebyf b{font-size:18px}}
@media (max-width:480px){.ebyf{top:min(calc(max(8px,env(safe-area-inset-top)) + 312px),42%)}}
/* an open Orders drawer has a phone's page to itself, and the end card and the pause page lie over the fight */
body.eb-phone.ebmo-open .ebyf,body:not([data-state=play]) .ebyf{visibility:hidden}
/* (where the game's own line is not hidden, a computer, it would say the same again) */
body.${DOWN} #hint{visibility:hidden}
/* On a phone the list of who fell lies on the Orders button, and all it ever says in a siege is "You". */
body.eb-siege.eb-phone .ebc-feed{display:none!important}
body.${DOWN} ${IDLE}{opacity:.4;transition:opacity .2s}
`

// The siege HUD's look (prefix ebsg-). Everything to press is on the left, under the health bar and over the stick's
// resting place; what is only looked at (status, map) is at the top right, beside and in place of the radar.
export const CSS = `
.ebsg-root{--safe-l:max(10px,env(safe-area-inset-left));--safe-r:max(8px,env(safe-area-inset-right));--safe-t:max(8px,env(safe-area-inset-top));
  --map:132px;position:fixed;inset:0;z-index:6;pointer-events:none;color:#f3e6c8;font:600 12px/1.15 "Avenir Next","Segoe UI",sans-serif;
  user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}
.ebsg-root[hidden],.ebsg-root [hidden]{display:none!important}
.ebsg-root *{box-sizing:border-box}
.ebsg-root svg{display:block;width:24px;height:24px}
.ebsg-root button{position:relative;margin:0;padding:0;border:1px solid rgba(226,184,74,.5);border-radius:9px;background:rgba(20,17,14,.8);
  color:inherit;font:inherit;cursor:pointer;pointer-events:auto;touch-action:none}
.ebsg-root button.ebsg-hit{filter:brightness(1.45)}
.ebsg-root button[aria-pressed=true]{border-color:#ffd76a;box-shadow:inset 0 0 0 1px #ffd76a;background:rgba(92,68,20,.88)}
.ebsg-root button[aria-disabled=true]{color:#8f8570;border-color:rgba(143,133,112,.45)}
.ebsg-root button[aria-disabled=true]>*{color:inherit;filter:saturate(.3)}
.ebsg-root button:focus-visible{outline:2px solid #ffd76a;outline-offset:2px}
.ebsg-left{position:absolute;left:var(--safe-l);top:calc(var(--safe-t) + 36px);display:flex;flex-direction:column;align-items:flex-start;gap:6px}
.ebsg-row{display:flex;gap:4px}
.ebsg-row>.ebsg-gap{width:4px}

.ebsg-squads{display:grid;grid-template-rows:repeat(2,46px);grid-auto-flow:column;grid-auto-columns:90px;gap:4px;max-width:266px;
  overflow-x:auto;scrollbar-width:none;pointer-events:auto;overscroll-behavior:contain}
.ebsg-squads::-webkit-scrollbar{display:none}
.ebsg-root .ebsg-card{display:grid;grid-template-columns:1fr auto;align-content:center;gap:1px 3px;padding:3px 5px 6px 8px;text-align:left;overflow:hidden;touch-action:pan-x}
.ebsg-card::before{content:"";position:absolute;left:0;top:0;bottom:0;width:4px;background:var(--c)}
.ebsg-card b{overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-weight:600;align-self:center}
.ebsg-card strong{font-size:15px;font-variant-numeric:tabular-nums}
.ebsg-card strong small{font-size:11px;font-weight:600;color:#cfc2a4}
.ebsg-card em{grid-column:1/3;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-style:normal;font-size:11px;font-weight:500;color:#dccfb0}
.ebsg-card.ebsg-shield em{color:#9fdcff}
.ebsg-card.ebsg-shaken em{color:#ffb03a}
.ebsg-card i,.ebsg-lane i{position:absolute;left:4px;right:0;bottom:0;height:3px;background:rgba(0,0,0,.5)}
.ebsg-card i::after,.ebsg-lane i::after{content:"";position:absolute;inset:0;background:#8fd48a;transform:scaleX(var(--k,1));transform-origin:left}
.ebsg-lane i{left:0}
.ebsg-lane span,.ebsg-lane b{display:block;text-align:center}
.ebsg-lane b{font-variant-numeric:tabular-nums;color:#e9dcc0}
.ebsg-lane[data-look=low] b{color:#ffb03a}
.ebsg-lane[data-look=open] b{color:#ff8a70}
.ebsg-lane i::after{background:var(--w,#e9dcc0)}

.ebsg-root .ebsg-order{width:64px;height:56px;border-radius:12px;border-color:#e2b84a;background:rgba(74,54,16,.88)}
.ebsg-order svg{margin:0 auto 1px;width:22px;height:22px}
.ebsg-order span,.ebsg-order small{display:block;text-align:center}
.ebsg-order small{font-size:11px;font-weight:500;color:#e8dab8}
.ebsg-root .ebsg-lane{width:52px;height:56px;padding:0 2px 3px;overflow:hidden;font-size:12px}
.ebsg-root[data-side=defend] .ebsg-lane{width:78px;height:48px}
.ebsg-root.ebsg-armed .ebsg-lane{border-color:#ffd76a}
.ebsg-root .ebsg-trap{width:50px;height:48px;font-size:11px}
.ebsg-trap svg{width:20px;height:20px;margin:1px 0 1px 5px}
.ebsg-trap strong{position:absolute;right:6px;top:5px;font-size:15px}
.ebsg-root .ebsg-stance{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;width:64px;height:48px;font-size:11px;border-color:#7db8e0}
.ebsg-stance svg{width:20px;height:20px;color:#9fdcff}
.ebsg-say{max-width:266px;min-height:20px;padding:3px 8px;border-radius:7px;background:rgba(20,17,14,.86);font-size:12px;opacity:0;transition:opacity .15s}
.ebsg-say.ebsg-on{opacity:1}
.ebsg-root kbd{position:absolute;right:3px;top:2px;font:600 10px/1 "Avenir Next","Segoe UI",sans-serif;color:#cdbf9f}
.ebsg-root .ebsg-trap kbd{display:none}

.ebsg-map{position:absolute;right:var(--safe-r);top:var(--safe-t);width:var(--map);height:var(--map);border:1px solid rgba(226,184,74,.5);border-radius:9px;background:rgba(20,17,14,.72)}
.ebsg-status{position:absolute;right:calc(var(--safe-r) + var(--map) + 5px);top:var(--safe-t);width:132px;padding:4px 8px 5px;border-radius:9px;background:rgba(20,17,14,.78);font-size:11px;font-variant-numeric:tabular-nums}
.ebsg-status div{display:flex;justify-content:space-between;align-items:baseline;gap:4px;white-space:nowrap}
.ebsg-status .ebsg-top strong{font-size:16px}
.ebsg-status .ebsg-top.ebsg-late strong{color:#ff8a70}
.ebsg-bar{display:block;position:relative;height:4px;margin:2px 0 3px;border-radius:2px;overflow:hidden;background:rgba(255,255,255,.14)}
.ebsg-bar::after{content:"";position:absolute;inset:0;background:var(--w,#8fd48a);transform:scaleX(var(--k,1));transform-origin:left}
.ebsg-status b{font-weight:700}

.ebsg-wheel{position:absolute;inset:0;pointer-events:auto;touch-action:none;background:rgba(10,8,6,.34)}
.ebsg-ring{position:absolute;left:calc(var(--safe-l) + 124px);top:calc(50% + 12px);width:0;height:0}
.ebsg-ring::before{content:"";position:absolute;left:-124px;top:-124px;width:248px;height:248px;border-radius:50%;background:rgba(20,17,14,.84)}
.ebsg-root .ebsg-ring button{position:absolute;width:62px;height:52px;margin:-26px 0 0 -31px;border-radius:12px;background:rgba(20,17,14,.94);font-size:11px}
.ebsg-ring button svg{margin:0 auto 1px;width:22px;height:22px}
.ebsg-ring button span{display:block;text-align:center}
.ebsg-root .ebsg-ring button.ebsg-hot{border-color:#ffd76a;background:#6b4f17;box-shadow:0 0 0 2px #ffd76a}
.ebsg-ring button u{position:absolute;inset:0;display:grid;place-items:center;border-radius:11px;background:rgba(10,8,6,.62);font-size:18px;text-decoration:none}
.ebsg-ring button u:empty{display:none}
.ebsg-mid{position:absolute;left:-50px;width:100px;top:-24px;height:48px;display:flex;align-items:center;justify-content:center;text-align:center;font-size:12px}

body.eb-phone .ebsg-root{--map:92px}
body.eb-phone .ebsg-root kbd{display:none}
@media (min-width:901px) and (min-height:561px){
  body:not(.eb-phone) .ebsg-left{top:calc(var(--safe-t) + 120px)}
}
/* no room beside the round buttons at the top: under them */
@media (max-width:830px){
  .ebsg-status{top:calc(var(--safe-t) + 40px)}
}
@media (max-height:350px){
  body.eb-phone .ebsg-root{--map:66px}
  .ebsg-squads{grid-template-rows:46px}
  .ebsg-status{top:calc(var(--safe-t) + 36px)}
  .ebsg-bar{display:none}
}
@media (max-height:350px) and (min-width:740px){
  .ebsg-status{top:var(--safe-t)}
}
`

export function addStyles(): void {
  if (document.getElementById('ebsg-css')) return
  const s = document.createElement('style')
  s.id = 'ebsg-css'
  s.textContent = CSS
  document.head.append(s)
}

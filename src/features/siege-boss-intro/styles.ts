// `ebbi-`: the champion's banner and its bar, both inside the city's page (`.ebct-root`). They stand between the raid's
// state card on the left and the wall's buttons on the right; upright, the banner is under the card and the bar beside it.
const CSS = `
.ebbi{position:absolute;inset:0;z-index:6;overflow:hidden;pointer-events:none;color:#f3e6c8;font:600 12px/1.2 system-ui,-apple-system,"Segoe UI",sans-serif;text-align:center;user-select:none;-webkit-user-select:none;
  --l:max(12px,env(safe-area-inset-left));--r:max(12px,env(safe-area-inset-right));--t:calc(max(8px,env(safe-area-inset-top)) + 58px);--card:178px}
.ebbi [hidden]{display:none!important}
.ebbi svg{fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}

.ebbi-banner{position:absolute;left:calc(var(--l) + var(--card) + 10px);right:calc(var(--r) + 198px);top:var(--t);max-width:640px;margin:0 auto;container-type:inline-size}
.ebbi-band{position:relative;overflow:hidden;padding:11px 14px 12px;isolation:isolate}
.ebbi-cloth{position:absolute;inset:0;z-index:-2;background:linear-gradient(90deg,transparent,rgba(12,10,9,.9) 14%,rgba(12,10,9,.94) 50%,rgba(12,10,9,.9) 86%,transparent);border-block:2px solid var(--c);animation:ebbi-cloth 2.5s both}
.ebbi-cloth::after{content:"";position:absolute;inset:0;background:radial-gradient(ellipse 55% 90% at 50% 50%,var(--c),transparent);opacity:.24}
.ebbi-crest{position:absolute;z-index:-1;left:50%;top:50%;width:150px;height:150px;margin:-75px;color:var(--c);animation:ebbi-crest 2.5s both}
.ebbi-crest svg{width:100%;height:100%;stroke-width:1}
.ebbi-shine{position:absolute;inset:0 auto 0 0;width:28%;background:linear-gradient(100deg,transparent,rgba(255,250,235,.38),transparent);animation:ebbi-shine 2.5s both}
.ebbi-banner small{display:block;color:var(--c);font-size:11.5px;font-weight:700;letter-spacing:.24em;text-indent:.24em;text-transform:uppercase;animation:ebbi-up 2.5s both}
.ebbi-banner b{display:block;margin:3px 0 2px;color:#fff6e0;font:700 clamp(17px,6.4cqw,40px)/1.05 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;letter-spacing:.04em;text-transform:uppercase;text-wrap:balance;text-shadow:0 2px 0 #000,0 0 22px var(--c);animation:ebbi-name 2.5s both}
.ebbi-banner i{display:block;color:#dccfb0;font-size:13px;font-weight:500;animation:ebbi-up 2.5s both .06s}
@keyframes ebbi-cloth{0%{transform:scaleX(0);opacity:0;animation-timing-function:cubic-bezier(.16,1,.3,1)}14%,88%{transform:none;opacity:1;animation-timing-function:ease-in}100%{transform:scaleY(.04);opacity:0}}
@keyframes ebbi-crest{0%{transform:scale(2.6) rotate(-14deg);opacity:0;animation-timing-function:cubic-bezier(.2,.9,.3,1)}18%{transform:none;opacity:.5}86%{transform:scale(1.1);opacity:.3}96%,100%{transform:scale(1.2);opacity:0}}
@keyframes ebbi-name{0%,7%{transform:scale(1.7);opacity:0;animation-timing-function:cubic-bezier(.2,1,.3,1)}19%{transform:none;opacity:1}88%{transform:scale(1.03);opacity:1}96%,100%{transform:scale(1.03);opacity:0}}
@keyframes ebbi-up{0%,14%{transform:translateY(8px);opacity:0;animation-timing-function:ease-out}24%,86%{transform:none;opacity:1}94%,100%{transform:none;opacity:0}}
@keyframes ebbi-shine{0%,20%{transform:translateX(-110%)}46%,100%{transform:translateX(380%)}}

.ebbi-bar{position:absolute;left:0;right:0;top:var(--t);width:min(540px,calc(100% - 2*(var(--l) + var(--card) + 10px)));margin:0 auto;animation:ebbi-in .35s ease-out}
.ebbi-head{position:relative;height:18px;overflow:hidden;text-shadow:0 1px 3px #000,0 0 10px rgba(0,0,0,.6)}
.ebbi-who,.ebbi-call{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;gap:8px;white-space:nowrap;letter-spacing:.1em;text-transform:uppercase;font-size:15px;font-weight:700;transition:transform .22s,opacity .22s}
.ebbi-who svg{flex:none;width:17px;height:17px;color:var(--c)}
.ebbi-who em{flex:none;min-width:20px;padding:1px 4px;border-radius:4px;background:var(--c);color:#14110e;font:800 11px/14px system-ui;letter-spacing:0}
.ebbi-call{color:#ffe7ad;opacity:0;transform:translateY(100%)}
.ebbi-calls .ebbi-who{opacity:0;transform:translateY(-100%)}
.ebbi-calls .ebbi-call{opacity:1;transform:none}
.ebbi-track{position:relative;height:13px;margin-top:4px;overflow:hidden;border:1px solid rgba(226,184,74,.65);border-radius:3px;background:rgba(13,11,10,.86);box-shadow:0 2px 10px rgba(0,0,0,.5)}
.ebbi-track>*{position:absolute;inset:0;transform-origin:0 50%}
.ebbi-late{background:#f6e2b0}
.ebbi-hp{background:linear-gradient(180deg,rgba(255,255,255,.3),rgba(255,255,255,0) 45%,rgba(0,0,0,.28)),var(--fill)}
.ebbi-track i{inset:0 auto 0 var(--at);width:2px;margin-left:-1px;background:#fff0cd}
.ebbi-track i.ebbi-past{opacity:.25}
.ebbi-flash{background:#fff;opacity:0}
.ebbi-calls .ebbi-flash{animation:ebbi-flash .7s ease-out}
.ebbi-bar[data-phase="2"] .ebbi-track,.ebbi-bar[data-phase="3"] .ebbi-track{border-color:var(--c);box-shadow:0 0 12px var(--c)}
.ebbi-strain{height:4px;margin:3px 12% 0;overflow:hidden;border-radius:2px;background:rgba(13,11,10,.72)}
.ebbi-strain span{display:block;height:100%;background:#ffd76a}
.ebbi-line{position:relative;display:inline-block;max-width:100%;margin-top:5px;padding:3px 12px 5px;overflow:hidden;border-radius:9px;background:rgba(13,11,10,.84);font-size:13px;line-height:15px;white-space:nowrap;opacity:0;transition:opacity .12s}
.ebbi-line span{position:absolute;inset:auto 0 0;height:3px;background:var(--c);transform-origin:0 50%}
.ebbi-line[data-kind]{opacity:1}
.ebbi-line[data-kind=now]{background:#8e2416}.ebbi-line[data-kind=now] span{background:#fff}
.ebbi-line[data-kind=open]{background:#5d4714}.ebbi-line[data-kind=open] span{background:#ffd76a}
@keyframes ebbi-in{from{opacity:0;transform:scaleX(.6)}}
@keyframes ebbi-flash{from{opacity:.85}}

@media (max-height:480px){.ebbi{--card:154px}.ebbi-band{padding:7px 12px 8px}.ebbi-crest{width:116px;height:116px;margin:-58px}
  .ebbi-bar{width:min(330px,calc(100% - 2*(var(--l) + var(--card) + 10px)))}.ebbi-who,.ebbi-call{font-size:13px}.ebbi-head{height:16px}.ebbi-track{height:10px;margin-top:3px}.ebbi-line{font-size:12px;margin-top:4px;padding:2px 10px 4px}}
/* a narrow page has two rows of buttons on top: the bar goes beside the state card */
@media (max-width:675px){.ebbi{--t:calc(max(6px,env(safe-area-inset-top)) + 112px)}
  .ebbi-bar{left:calc(var(--l) + var(--card) + 8px);right:calc(var(--r) + 198px);width:auto}
  .ebbi-who,.ebbi-call{font-size:11.5px;letter-spacing:.03em;gap:6px}.ebbi-who svg{display:none}.ebbi-line{padding-inline:8px;font-size:12px}}
@media (max-width:675px) and (orientation:portrait){.ebbi-bar{right:var(--r)}.ebbi-banner{left:var(--l);right:var(--r);top:calc(var(--t) + 114px)}}

/* while the banner stands, the raid's own lines wait; it says more */
.ebct-root.ebbi-on :is(.ebcw-note,.ebsx-say,.ebut-say,.ebwd-banner){visibility:hidden!important}
/* this bar stands for the champion's own, and the lines that would lie on it move down */
.ebct-root.ebbi-live .ebsb-root{display:none!important}
@media (min-width:676px){.ebct-root.ebbi-up :is(.ebcw-note,.ebut-say,.ebwd-banner){margin-top:68px}}
@media (max-width:675px) and (orientation:landscape){.ebct-root.ebbi-up .ebwd-banner{margin-top:64px}}

.ebbi-still *{animation:none!important;transition:none!important}
@media (prefers-reduced-motion:reduce){.ebbi *{animation:none!important;transition:none!important}}
.ebbi-still .ebbi-shine{display:none}
.ebbi-still .ebbi-crest{opacity:.35}
@media (prefers-reduced-motion:reduce){.ebbi-shine{display:none}.ebbi-crest{opacity:.35}}
`

export function addStyles(): () => void {
  const s = document.createElement('style')
  s.id = 'ebbi-css'
  s.textContent = CSS
  document.head.append(s)
  return () => s.remove()
}

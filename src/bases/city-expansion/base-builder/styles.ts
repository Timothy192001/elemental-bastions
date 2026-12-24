export const CSS = `
.ebcb-root{position:fixed;inset:0;z-index:40;color:#f3e6c8;font:14px/1.25 "Avenir Next","Segoe UI",sans-serif;pointer-events:none;
  user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;
  --l:max(12px,env(safe-area-inset-left));--r:max(12px,env(safe-area-inset-right));--b:max(8px,env(safe-area-inset-bottom));--t:max(8px,env(safe-area-inset-top))}
.ebcb-root[hidden],.ebcb-root [hidden]{display:none!important}
.ebcb-root *{box-sizing:border-box}
.ebcb-stage{position:absolute;inset:0;pointer-events:auto;touch-action:none;outline:none}
.ebcb-root button{pointer-events:auto;min-width:44px;min-height:44px;padding:0 14px;border:1px solid rgba(243,230,200,.22);border-radius:10px;
  background:rgba(24,20,16,.86);color:inherit;font:600 14px/1.1 "Avenir Next","Segoe UI",sans-serif;cursor:pointer;touch-action:manipulation}
.ebcb-root button:focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebcb-root button[aria-disabled=true]{color:#9d927c;cursor:default}
.ebcb-top{position:absolute;left:0;right:0;top:0;display:flex;align-items:center;gap:8px;padding:var(--t) var(--r) 18px var(--l);
  background:linear-gradient(rgba(16,13,10,.72),rgba(16,13,10,0))}
.ebcb-top h2{margin:0;font:600 20px/1.1 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;white-space:nowrap}
.ebcb-purse{display:flex;gap:14px;margin:0 auto 0 10px;font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}
.ebcb-root svg{display:block;width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.ebcb-root .ebcb-icon{display:inline-grid;place-items:center;padding:0;width:44px}
.ebcb-coin{display:inline-flex;align-items:center;gap:5px}
.ebcb-coin i{width:11px;height:11px;border-radius:50%;background:#f0bf4c}
.ebcb-coin i.ebcb-ess{border-radius:2px;transform:rotate(45deg) scale(.88);background:var(--ebcb-c)}
.ebcb-root .ebcb-short{color:#ff9a86}
.ebcb-low{position:absolute;left:0;right:0;bottom:0;padding:14px 0 var(--b);background:linear-gradient(rgba(16,13,10,0),rgba(16,13,10,.86) 26%)}
.ebcb-tabs{display:flex;gap:4px;padding:0 var(--r) 0 var(--l);overflow-x:auto;scrollbar-width:none}
.ebcb-root .ebcb-tabs button{border-color:transparent;background:transparent;color:#cdbf9f;white-space:nowrap}
.ebcb-root .ebcb-tabs button[aria-selected=true]{color:#fff6e0;box-shadow:inset 0 -3px 0 -1px var(--ebcb-c);border-radius:0}
.ebcb-cards{display:flex;gap:8px;padding:4px var(--r) 2px var(--l);overflow-x:auto;overscroll-behavior:contain;scrollbar-width:none;pointer-events:auto;touch-action:pan-x}
.ebcb-cards::-webkit-scrollbar,.ebcb-tabs::-webkit-scrollbar{display:none}
.ebcb-root .ebcb-card{flex:0 0 auto;display:grid;grid-template-columns:64px auto;column-gap:8px;align-items:center;text-align:left;height:74px;min-width:168px;padding:4px 12px 4px 4px;touch-action:pan-x}
.ebcb-card img,.ebcb-plan{width:64px;height:64px;grid-row:1/4;object-fit:contain}
.ebcb-plan{display:grid;place-items:center}
.ebcb-plan b{display:block;background:var(--ebcb-c);opacity:.75;border-radius:3px}
.ebcb-card span{white-space:nowrap}
.ebcb-root .ebcb-cost{font-weight:600;display:flex;gap:9px;font-variant-numeric:tabular-nums}
.ebcb-card .ebcb-cost{font-size:13px}
.ebcb-card .ebcb-left{font-size:12px;font-weight:500;color:#cdbf9f}
.ebcb-bar{display:flex;align-items:center;gap:8px;padding:0 var(--r) 0 var(--l)}
.ebcb-what{min-width:0;margin-right:auto;padding-right:8px}
.ebcb-what strong{display:block;font:600 18px/1.15 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;white-space:nowrap}
.ebcb-what span{color:#d8cbae}
.ebcb-root .ebcb-main{min-height:52px;padding:0 24px;border:0;background:var(--ebcb-c);color:#14110e;font-size:16px}
.ebcb-root .ebcb-main[aria-disabled=true]{background:rgba(120,112,98,.7);color:#2a251f}
.ebcb-root .ebcb-remove{color:#ffb3a2}
.ebcb-root .ebcb-two small{display:flex;justify-content:center;gap:7px;margin-top:3px;font-size:12px;font-weight:500}
.ebcb-side{position:absolute;right:var(--r);top:calc(var(--t) + 58px);display:grid;gap:6px}
.ebcb-say{position:absolute;left:50%;top:calc(var(--t) + 56px);transform:translateX(-50%);max-width:60vw;padding:7px 14px;border-radius:9px;background:rgba(24,20,16,.9);
  text-align:center;opacity:0;transition:opacity .16s}
.ebcb-say.ebcb-on{opacity:1}
@media (max-width:560px){
  .ebcb-top{flex-wrap:wrap}
  .ebcb-top h2{display:none}
  .ebcb-root .ebcb-grow{order:9}
  .ebcb-purse{margin-left:0}
  .ebcb-bar{flex-wrap:wrap}
  .ebcb-what{flex:1 0 100%}
  .ebcb-side{top:calc(var(--t) + 104px)}
  .ebcb-say{top:calc(var(--t) + 100px);max-width:90vw}
}
@media (prefers-reduced-motion:reduce){.ebcb-say{transition:none}}
`

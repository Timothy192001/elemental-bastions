// The planning map's look (prefix ebap-, "attack plan").
export const CSS = `
.ebap-root{position:fixed;inset:0;z-index:40;box-sizing:border-box;display:flex;flex-direction:column;gap:6px;overflow:auto;overscroll-behavior:contain;
  padding:max(6px,env(safe-area-inset-top)) max(10px,env(safe-area-inset-right)) max(6px,env(safe-area-inset-bottom)) max(10px,env(safe-area-inset-left));
  color:#f3e6c8;background:#14110e;font:500 13px/1.2 "Avenir Next","Segoe UI",sans-serif;
  user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}
.ebap-root *{box-sizing:border-box}
.ebap-root[hidden]{display:none}
.ebap-root button{margin:0;min-width:44px;min-height:44px;padding:0 10px;border:1px solid rgba(226,184,74,.45);border-radius:9px;background:#221c15;color:inherit;
  font:600 13px/1.1 "Avenir Next","Segoe UI",sans-serif;cursor:pointer;touch-action:manipulation}
.ebap-root button:hover:enabled{filter:brightness(1.15)}
.ebap-root button[aria-pressed=true]{border-color:#ffd76a;background:#4d3b14;box-shadow:inset 0 0 0 1px #ffd76a}
.ebap-root button:focus-visible{outline:2px solid #f3e6c8;outline-offset:1px}
.ebap-head,.ebap-foot{display:flex;flex:none;align-items:center;gap:6px;width:100%;max-width:1240px;margin:0 auto}
.ebap-head h2{flex:1;min-width:0;margin:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;
  font:600 clamp(16px,2.2vw,28px)/1.1 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebap-body{display:grid;flex:1 1 0;grid-template-columns:auto minmax(0,1fr);gap:10px;width:100%;min-height:200px;max-width:1240px;margin:0 auto}
.ebap-map{height:100%;min-height:0;aspect-ratio:12/17}
.ebap-map svg{display:block;width:100%;height:100%;border-radius:10px;background:#2b2a20}
.ebap-map [data-section],.ebap-map [data-lane],.ebap-map [data-goal]{cursor:pointer}
.ebap-side{display:flex;flex-direction:column;gap:6px;min-width:0;min-height:0}
.ebap-lanes{display:grid;flex:1 1 0;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;min-height:0}
.ebap-lane{display:flex;flex-direction:column;gap:4px;min-width:0;min-height:0;padding:4px;border:1px solid rgba(243,230,200,.16);border-radius:12px;background:#1b1713}
.ebap-lane[data-on]{border-color:#ffd76a}
.ebap-root .ebap-name{display:flex;flex:none;flex-direction:column;align-items:flex-start;justify-content:center;gap:2px;width:100%;padding:0 6px;border-color:transparent;background:transparent;text-align:left}
.ebap-name b{font-size:14px;font-weight:600}
.ebap-name span{color:#cfc2a4;font-size:11px;white-space:nowrap}
.ebap-name span i{font-style:normal;font-weight:700}
.ebap-name [data-odds=strong]{color:#a5e08a}.ebap-name [data-odds=fair]{color:#ffd166}.ebap-name [data-odds=thin]{color:#ff9c8a}
.ebap-opts{display:grid;flex:none;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:4px}
.ebap-root .ebap-opts button{padding:0 2px;font-size:12px}
.ebap-opts small{display:block;margin-bottom:2px;color:#cfc2a4;font-size:11px;font-weight:500}
.ebap-chips{display:grid;flex:1 1 0;grid-template-columns:repeat(auto-fill,minmax(44px,1fr));align-content:start;gap:4px;min-height:44px;overflow:auto;border-radius:8px;scrollbar-width:thin}
.ebap-root .ebap-chip{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;padding:0;border-color:var(--c);touch-action:none}
.ebap-chip svg{width:19px;height:19px}
.ebap-chip span{font-size:11px;font-variant-numeric:tabular-nums}
.ebap-camp{display:flex;flex:none;align-items:stretch;gap:6px;padding:4px;border:1px dashed rgba(243,230,200,.28);border-radius:12px}
.ebap-root .ebap-camp>button{flex:none;width:58px;padding:0 4px;border-color:transparent;background:transparent}
.ebap-camp .ebap-chips{display:flex;overflow:auto hidden;min-height:46px;min-width:0}
.ebap-camp .ebap-chip{flex:0 0 50px}
.ebap-none{grid-column:1/-1;align-self:center;margin:0;color:#a99c80;font-size:12px;text-align:center}
.ebap-key{display:none;flex:none;flex-wrap:wrap;align-items:center;gap:4px 14px;margin:0;color:#cfc2a4;font-size:13px}
.ebap-key span{display:flex;align-items:center;gap:5px}
.ebap-key i{display:block;width:16px;height:5px;border-radius:3px;background:var(--c)}
.ebap-key svg{width:14px;height:14px}
.ebap-lane[data-over],.ebap-camp[data-over]{border-color:#ffd76a;background:#3a2d12}
.ebap-foot p{flex:1;min-width:0;margin:0;color:#e4d8ba;font-size:13px;text-wrap:pretty}
.ebap-foot p[data-bad]{color:#ffb4a4}
.ebap-foot>span{flex:none;color:#cfc2a4;font-size:12px}
.ebap-goals{display:flex;flex:none;gap:4px}
.ebap-root .ebap-goals button{padding:0 9px}
.ebap-root .ebap-go{flex:none;min-width:112px;border:0;background:#e2b84a;color:#14110e;font-size:16px;font-weight:700}
.ebap-root .ebap-go[aria-disabled=true]{background:#3a332b;color:#b9ad93;cursor:default}
.ebap-ghost{position:fixed;z-index:1;pointer-events:none;opacity:.9;transform:translate(-50%,-70%)}
@media (min-width:1000px) and (min-height:600px){
  .ebap-root{gap:12px;padding:20px}
  .ebap-root button{font-size:15px}
  .ebap-root .ebap-opts button{min-height:52px;font-size:14px}
  .ebap-opts small,.ebap-name span,.ebap-chip span{font-size:13px}
  .ebap-name b{font-size:18px}
  .ebap-lane{gap:8px;padding:8px}
  .ebap-key{display:flex}
  .ebap-none{font-size:14px}
  .ebap-chips{grid-template-columns:repeat(auto-fill,minmax(64px,1fr))}
  .ebap-root .ebap-chip{min-height:58px}
  .ebap-camp .ebap-chip{flex-basis:66px}
  .ebap-chip svg{width:26px;height:26px}
  .ebap-foot p{font-size:15px}
}
@media (max-height:350px) and (orientation:landscape){
  .ebap-lane{gap:3px;padding:2px}
  .ebap-lane .ebap-chips{display:flex;flex:0 0 44px;overflow:auto hidden;scrollbar-width:none}
  .ebap-lane .ebap-chip{flex:0 0 44px}
  .ebap-none{flex:1}
  .ebap-camp{padding:1px}.ebap-camp .ebap-chips{min-height:44px;scrollbar-width:none}
}
@media (max-width:700px){.ebap-goals+.ebap-go{min-width:84px}.ebap-foot>span{display:none}}
@media (orientation:portrait) and (max-width:900px){
  .ebap-opts{grid-template-columns:minmax(0,1fr)}
  .ebap-body{display:flex;flex:none;flex-direction:column}
  .ebap-map{align-self:center;width:min(100%,24vh);height:auto}
  .ebap-lanes{flex:none}.ebap-lane .ebap-chips{flex:none;height:auto;min-height:92px}
  .ebap-key{display:flex}
  .ebap-root{padding-bottom:0}
  .ebap-foot{position:sticky;bottom:0;flex-wrap:wrap;padding:6px 0 max(6px,env(safe-area-inset-bottom));background:#14110e}
  .ebap-root .ebap-name{padding:0 3px}.ebap-foot p{flex:1 0 100%;order:-1;min-height:1.2em}.ebap-root .ebap-go{flex:1}
}
`

// The ladder's own CSS, prefix `eblt-`: the board in the Arena doors' screen, the callout, the end screen's line.
const CSS = `
.eblt-in .ebag-head h2{margin-right:auto}
.eblt-in .ebag-head .ebag-back{flex:none}
.eblt-in .ebag-head .eblt-toggle{border-color:#ffd166;color:#ffe3a0;font-variant-numeric:tabular-nums}
.eblt-in .ebag-head .ebag-back:not(.eblt-toggle){order:1}
.eblt-board{display:none;width:100%;max-width:1160px;margin:0 auto;grid-template-columns:minmax(0,1.6fr) minmax(250px,1fr);gap:clamp(12px,2vw,28px);height:min(480px,calc(100% - 60px));min-height:270px}
.eblt-on .eblt-board{display:grid}
.eblt-on .ebag-body{display:none}
.eblt-tiers{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:clamp(6px,1vw,14px);min-width:0}
.eblt-tier{display:flex;flex-direction:column;gap:8px;min-width:0;padding:10px 7px;border:1px solid color-mix(in srgb,var(--l) 40%,transparent);border-radius:12px;background:#1b1713}
.eblt-tier.won{border-color:#ffd166}
.eblt-house{display:grid;grid-template-columns:auto 1fr auto;align-items:center;column-gap:5px;min-width:0}
.eblt-house>svg:first-child{grid-row:1/3;width:26px;height:26px;color:var(--l)}
.eblt-house b{font:600 clamp(16px,1.7vw,22px)/1.1 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.eblt-house span{grid-column:2;grid-row:2;font-size:12px;line-height:1.2;color:#d3c7ac}
.eblt-cup{grid-column:3;grid-row:1/3;width:16px;height:16px;fill:none;stroke:#7d7466;stroke-width:1.4}
.eblt-tier.won .eblt-cup{fill:#ffd166;stroke:#ffd166}
.eblt-bouts{display:flex;flex:1;flex-direction:column;gap:6px}
.ebag-root .eblt-bout{display:flex;flex:1;align-items:center;justify-content:center;gap:7px;min-width:0;min-height:44px;margin:0;padding:0 4px;border:1px solid rgba(243,230,200,.22);border-radius:10px;background:#14110e;color:#f3e6c8;font:600 15px/1 "Avenir Next","Segoe UI",sans-serif;cursor:pointer;touch-action:manipulation}
.ebag-root .eblt-bout[data-state=locked]{color:#a2977f}
.ebag-root .eblt-bout[data-state=open]{border-color:var(--l)}
.ebag-root .eblt-bout[aria-checked=true]{border-color:#f3e6c8;box-shadow:inset 0 0 0 1px #f3e6c8;background:color-mix(in srgb,var(--l) 26%,#14110e)}
.eblt-bout svg{flex:none;width:14px;height:18px;fill:none;stroke:#a2977f;stroke-width:1.4}
.eblt-bout.bronze{--m:#cd8b52}.eblt-bout.silver{--m:#d5dbe2}.eblt-bout.gold{--m:#ffd166}
.eblt-bout[data-state=won] .eblt-medal{fill:var(--m);stroke:var(--m)}
.eblt-bout[data-state=open] .eblt-medal{stroke:var(--m)}
.eblt-bout .eblt-lock{fill:#a2977f;stroke:none}
.eblt-bout:not([data-state=locked]) .eblt-lock,.eblt-bout[data-state=locked] .eblt-medal{display:none}
.eblt-card{display:flex;flex-direction:column;justify-content:space-between;gap:12px;min-width:0}
.ebag-root .eblt-names{font:600 clamp(20px,2.3vw,30px)/1.15 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;color:var(--foe)}
.ebag-root .eblt-line{margin-top:8px;font-size:clamp(14px,1.3vw,17px);line-height:1.35;text-wrap:pretty}
.ebag-root .eblt-note{margin-top:8px;font-size:13px;line-height:1.35;color:#d3c7ac;text-wrap:pretty}
.ebag-root .eblt-go{flex:none;width:100%;min-height:44px;margin:0;border:0;border-radius:10px;background:#ffd166;color:#14110e;font:600 16px/1 "Avenir Next","Segoe UI",sans-serif;cursor:pointer;touch-action:manipulation}
.ebag-root .eblt-go[aria-disabled=true]{background:#3a342b;color:#b9ad93;cursor:default}
@media (orientation:portrait){
  .eblt-in .ebag-head{flex-wrap:wrap;gap:8px 16px}
  .eblt-in .ebag-head .eblt-toggle{order:2;width:100%}
  .eblt-board{grid-template-columns:minmax(0,1fr);height:auto;gap:18px}
  .eblt-tiers{grid-template-columns:minmax(0,1fr);gap:8px}
  .eblt-tier{flex-direction:row;align-items:center;gap:10px}
  .eblt-house{flex:none;width:118px}
  .eblt-bouts{flex-direction:row}
}
.eblt-callout{position:fixed;left:max(16px,env(safe-area-inset-left,0px));top:34%;z-index:7;display:flex;align-items:center;gap:12px;box-sizing:border-box;width:max-content;max-width:300px;padding:10px 14px;border:1px solid var(--l);border-radius:12px;background:rgba(20,17,14,.88);color:#f3e6c8;font:400 14px/1.3 "Avenir Next","Segoe UI",sans-serif;pointer-events:none}
.eblt-callout svg{flex:none;width:36px;height:36px;color:var(--l)}
.eblt-callout small{display:block;font-size:12px;color:#d3c7ac}
.eblt-callout b{display:block;font:600 19px/1.2 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;color:var(--l)}
.eblt-callout p{margin:2px 0 0}
@media (orientation:portrait){.eblt-callout{top:17%;max-width:250px;gap:9px;padding:8px 11px;font-size:13px}.eblt-callout svg{width:28px;height:28px}.eblt-callout b{font-size:17px}}
#eblt-end{margin:4px 0 8px;color:#ffd166;font-weight:600;font-size:13px}
`

export function addStyles(): HTMLStyleElement {
  const s = document.createElement('style')
  s.id = 'eblt-css'
  s.textContent = CSS
  document.head.append(s)
  return s
}

// The picker's own CSS (prefix `ebbc-`), put into the page once.
const CSS = `
.ebbc-root{position:fixed;inset:0;z-index:40;display:flex;justify-content:flex-end;touch-action:none;color:#f2eadb;font:500 14px/1.35 system-ui,sans-serif;
  padding:max(8px,env(safe-area-inset-top)) max(8px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) max(8px,env(safe-area-inset-left))}
.ebbc-root *{box-sizing:border-box}
.ebbc-panel{width:min(470px,100%);height:min(620px,100%);margin:auto 0;display:grid;grid-template:minmax(0,1fr) auto/112px minmax(0,1fr);
  background:#1b1714f2;border:1px solid #6d5a41;border-radius:10px;overflow:hidden;box-shadow:0 10px 40px #0009}
.ebbc-side{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:10px;background:#0004;min-height:0;text-align:center}
.ebbc-side canvas{max-width:100%;min-height:0;flex:0 1 auto;max-height:calc(100% - 46px);filter:drop-shadow(0 4px 6px #000a)}
.ebbc-name{font:600 14px/1.2 "Iowan Old Style",Palatino,Georgia,serif}
.ebbc-main{display:flex;flex-direction:column;min-height:0;min-width:0}
.ebbc-panel button{min-height:44px;min-width:44px;border:1px solid #57493a;border-radius:7px;background:#2b241e;color:inherit;font:inherit;padding:4px 10px;cursor:pointer}
.ebbc-panel button:hover{background:#3a3028}
.ebbc-panel button:disabled{opacity:.4;cursor:default}
.ebbc-panel button[aria-pressed=true]{border-color:#e9b04a;background:#4a3a22;color:#fff2d2}
.ebbc-panel :focus-visible{outline:2px solid #ffd98a;outline-offset:1px}
.ebbc-tabs{display:flex;border-bottom:1px solid #57493a}
.ebbc-tabs button{flex:1;min-width:0!important;padding:4px 2px!important;border:0!important;border-radius:0!important;background:none!important}
.ebbc-tabs button[aria-pressed=true]{box-shadow:inset 0 -3px #e9b04a}
.ebbc-page{flex:1;min-height:0;overflow-y:auto;padding:4px 12px 12px;touch-action:pan-y;overscroll-behavior:contain}
.ebbc-page h3{margin:12px 0 6px;font:600 13px/1.2 inherit;font-family:inherit;color:#cdbfa6}
.ebbc-icons,.ebbc-dyes{display:grid;grid-template-columns:repeat(auto-fill,minmax(48px,1fr));gap:6px}
.ebbc-icons button{padding:6px;height:52px}
.ebbc-icons svg{width:100%;height:100%;display:block}
.ebbc-words{display:flex;flex-wrap:wrap;gap:6px}
.ebbc-words i{display:inline-block;width:16px;height:16px;border-radius:4px;border:1px solid #fff5;margin-right:7px;vertical-align:-3px}
.ebbc-dyes button{border-color:#fff5!important}
.ebbc-dyes button[aria-pressed=true]{box-shadow:0 0 0 2px #1b1714,0 0 0 4px #ffd98a}
.ebbc-rows{display:grid;gap:6px;margin-top:10px}
.ebbc-rows button{display:flex;justify-content:space-between;align-items:center}
.ebbc-rows b{font-weight:500;color:#cdbfa6}
.ebbc-plan{position:relative;aspect-ratio:1;width:min(100%,330px);margin:0 auto;border-radius:8px;background:#0004}
.ebbc-plan span,.ebbc-plan em{position:absolute;left:50%;transform:translate(-50%,-50%);top:50%;color:#a89a83;font-style:normal;pointer-events:none}
.ebbc-plan em{top:80%}
.ebbc-plan button{position:absolute;width:34px;height:34px;min-width:0;min-height:0;padding:0;transform:translate(-50%,-50%);border:0;background:none!important}
.ebbc-plan button::after{content:"";display:block;width:18px;height:18px;margin:auto;border-radius:4px;border:2px solid #a89a83}
.ebbc-plan button[aria-pressed=true]::after{background:#e9b04a;border-color:#ffe2a6}
.ebbc-plan button[aria-pressed=mixed]::after{background:linear-gradient(135deg,#e9b04a 50%,transparent 50%);border-color:#ffe2a6}
.ebbc-code{display:flex;gap:6px}
.ebbc-code input{flex:1;min-width:0;min-height:44px;border:1px solid #57493a;border-radius:7px;background:#0005;color:inherit;font:500 16px ui-monospace,monospace;padding:4px 8px;user-select:text}
.ebbc-note{margin:0;padding:0 12px;color:#ffc98a}
.ebbc-note:not(:empty){padding:6px 12px}
.ebbc-foot{grid-column:1/-1;display:flex;gap:6px;padding:8px;border-top:1px solid #57493a}
.ebbc-foot span{flex:1}
.ebbc-foot .ebbc-save{background:#e9b04a;border-color:#ffe2a6;color:#241a0c;font-weight:650}
.ebbc-foot .ebbc-save:hover{background:#f6c469}
@media (max-width:500px) and (orientation:portrait){
  .ebbc-root{align-items:flex-end}
  .ebbc-panel{height:min(480px,64%);margin:0;grid-template-columns:88px minmax(0,1fr)}
  .ebbc-foot button{padding:4px 7px}
  .ebbc-plan button{width:28px;height:32px}
}
`

export function pickerCss(): void {
  if (document.getElementById('ebbc-css')) return
  const style = document.createElement('style')
  style.id = 'ebbc-css'
  style.textContent = CSS
  document.head.append(style)
}

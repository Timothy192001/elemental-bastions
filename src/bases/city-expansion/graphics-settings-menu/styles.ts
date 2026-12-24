// The drawer's CSS (prefix ebgq-), put into the page once. It opens over the walkable base (z 38), the base screen (39)
// and the pause menu (18).
const CSS = `
.ebgq-root{position:fixed;inset:0;z-index:40;background:rgba(8,7,6,.5);color:#f3e6c8;font:400 14px/1.35 "Avenir Next","Segoe UI",sans-serif;
  user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;animation:ebgq-in .16s ease-out}
.ebgq-panel{position:absolute;top:0;right:0;bottom:0;box-sizing:border-box;width:min(440px,100%);display:flex;flex-direction:column;
  padding:max(10px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(10px,env(safe-area-inset-bottom)) 16px;
  background:rgba(20,17,14,.97);border-left:1px solid var(--c);box-shadow:-12px 0 40px rgba(0,0,0,.45);animation:ebgq-slide .22s ease-out}
.ebgq-root.still,.ebgq-root.still .ebgq-panel{animation:none}
@keyframes ebgq-in{from{opacity:0}}
@keyframes ebgq-slide{from{transform:translateX(40px)}}
.ebgq-root *{box-sizing:border-box}
.ebgq-root [hidden]{display:none!important}
.ebgq-head{display:flex;align-items:center;justify-content:space-between;flex:none}
.ebgq-head h2{margin:0;color:var(--c);font:600 24px/1.1 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebgq-root button{min-width:44px;min-height:44px;padding:4px 10px;border:1px solid rgba(243,230,200,.28);border-radius:9px;background:rgba(255,244,220,.04);
  color:inherit;font:600 14px/1.15 "Avenir Next","Segoe UI",sans-serif;cursor:pointer;touch-action:manipulation}
.ebgq-root button:hover{border-color:rgba(243,230,200,.6)}
.ebgq-root button[aria-pressed="true"],.ebgq-root button[aria-selected="true"],.ebgq-root .ebgq-done{border-color:var(--c);background:color-mix(in srgb,var(--c) 24%,#14110e);color:#fff4dc}
.ebgq-root :is(button,input):focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebgq-tabs,.ebgq-pick{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:6px}
.ebgq-tabs{flex:none;margin:8px 0}
.ebgq-body{flex:1;min-height:0;overflow:hidden auto;overscroll-behavior:contain;touch-action:pan-y;padding:4px 3px;scrollbar-width:thin}
.ebgq-row{padding:8px 0;border-top:1px solid rgba(243,230,200,.12)}
.ebgq-row:first-child{border-top:0}
.ebgq-row h3,.ebgq-row .ebgq-name{display:flex;justify-content:space-between;margin:0;font:600 14px/1.3 "Avenir Next","Segoe UI",sans-serif}
.ebgq-row output{color:var(--c);font-variant-numeric:tabular-nums}
.ebgq-row .ebgq-pick{margin-top:6px}
.ebgq-row small{display:block;margin-top:4px;color:#b9ad94;font-size:12.5px;line-height:1.35}
.ebgq-row input[type=range]{display:block;width:100%;height:44px;margin:0;accent-color:var(--c);cursor:pointer;touch-action:none}
.ebgq-toggle{display:flex;align-items:center;justify-content:space-between;gap:14px;min-height:44px;cursor:pointer}
.ebgq-toggle.off{cursor:default}
.ebgq-toggle.off .ebgq-name,.ebgq-toggle.off input{opacity:.5}
.ebgq-toggle input{flex:none;appearance:none;-webkit-appearance:none;position:relative;width:48px;height:28px;margin:0;border:1px solid rgba(243,230,200,.4);border-radius:14px;background:rgba(255,244,220,.06);cursor:inherit}
.ebgq-toggle input::after{content:"";position:absolute;top:4px;left:4px;width:18px;height:18px;border-radius:50%;background:#cdbf9f;transition:transform .14s}
.ebgq-toggle input:checked{border-color:var(--c);background:color-mix(in srgb,var(--c) 45%,#14110e)}
.ebgq-toggle input:checked::after{transform:translateX(20px);background:#fff4dc}
.ebgq-keys{display:grid;grid-template-columns:auto 1fr;gap:5px 16px;margin:8px 0 0}
.ebgq-keys dt{color:#b9ad94}
.ebgq-keys dd{margin:0;text-align:right}
.ebgq-note{flex:none;margin:6px 0 0;color:#d3c7ac;font-size:12.5px}
.ebgq-foot{flex:none;display:flex;gap:8px;margin-top:8px}
.ebgq-foot .ebgq-done{margin-left:auto;min-width:84px}
@media (max-height:500px){.ebgq-head h2{font-size:20px}.ebgq-tabs{margin:4px 0}.ebgq-row{padding:5px 0}.ebgq-foot{margin-top:4px}}
@media (prefers-reduced-motion:reduce){.ebgq-root,.ebgq-panel{animation:none}.ebgq-toggle input::after{transition:none}}
`

export function addDrawerStyles(doc: Document = document): void {
  if (doc.getElementById('ebgq-css')) return
  const s = doc.createElement('style')
  s.id = 'ebgq-css'
  s.textContent = CSS
  doc.head.append(s)
}

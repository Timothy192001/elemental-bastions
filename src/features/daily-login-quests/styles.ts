// CSS of the quest pill, its note and the sheet, prefix `ebdq-`.
const CSS = `
.ebdq-pill,.ebdq-note{--t:env(safe-area-inset-top,0px);--r:env(safe-area-inset-right,0px);--b:env(safe-area-inset-bottom,0px);--l:env(safe-area-inset-left,0px);position:absolute;left:0;top:0;z-index:2;box-sizing:border-box}
.ebdq-pill{display:flex;align-items:center;gap:6px;height:44px;min-width:44px;padding:0 13px 0 9px;border:1px solid rgba(243,230,200,.4);border-radius:22px;background:rgba(20,17,14,.78);color:#f3e6c8;
  font:600 11.5px/1.15 "Avenir Next","Segoe UI",sans-serif;text-align:left;font-variant-numeric:tabular-nums;cursor:pointer;touch-action:manipulation;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
.ebdq-pill b{display:block;font-size:14px}
.ebdq-pill:hover{border-color:#f3e6c8}
.ebdq-pill.full{border-color:#e2b84a;color:#ffe2a0}
.ebdq-pill.off{visibility:hidden}
.ebdq-pill svg{width:24px;height:24px;transform:rotate(-90deg)}
.ebdq-pill circle{fill:none;stroke:rgba(243,230,200,.25);stroke-width:4}
.ebdq-pill circle.on{stroke:#e2b84a}
.ebdq-note{width:min(240px,calc(100vw - 32px));margin:0;padding:7px 12px 8px;border:1px solid #e2b84a;border-radius:12px;background:rgba(20,17,14,.94);color:#f3e6c8;font:400 13px/1.3 "Avenir Next","Segoe UI",sans-serif;text-align:center;pointer-events:none;visibility:hidden}
.ebdq-note.on{visibility:visible}
/* (at once, and not at the next look) */
:is(.ebct-defend,.ebct-building) :is(.ebdq-pill,.ebdq-note){display:none}
.ebdq-note b{display:block;color:#e2b84a;font-size:14px}
.ebdq-sheet{position:absolute;inset:0;z-index:12;display:grid;place-items:center;box-sizing:border-box;touch-action:manipulation;background:rgba(8,7,6,.6);color:#f3e6c8;font:400 14px/1.3 "Avenir Next","Segoe UI",sans-serif;
  padding:max(8px,env(safe-area-inset-top)) max(10px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) max(10px,env(safe-area-inset-left))}
.ebdq-sheet *{box-sizing:border-box}
.ebdq-sheet section{width:min(680px,100%);max-height:100%;overflow-y:auto;overscroll-behavior:contain;padding:12px 14px;border:1px solid #e2b84a;border-radius:14px;background:#14110e}
.ebdq-sheet header,.ebdq-sheet footer,.ebdq-sheet li{display:flex;align-items:center;gap:10px}
.ebdq-sheet h2{flex:1;margin:0;color:#e2b84a;font:600 21px/1.15 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebdq-sheet small{display:block;margin-top:2px;color:#d2c4a4;font:400 12.5px/1.3 "Avenir Next","Segoe UI",sans-serif}
.ebdq-sheet button{min-width:44px;min-height:44px;padding:6px 14px;border:1px solid rgba(243,230,200,.4);border-radius:10px;background:rgba(255,244,220,.05);color:inherit;font:600 14px/1.15 "Avenir Next","Segoe UI",sans-serif;cursor:pointer}
.ebdq-sheet button:focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebdq-sheet button.ebdq-wear{border-color:#e2b84a;background:rgba(226,184,74,.2)}
.ebdq-sheet ul{display:grid;grid-template-columns:repeat(auto-fit,minmax(270px,1fr));gap:8px;margin:10px 0;padding:0;list-style:none}
.ebdq-sheet li{justify-content:space-between;min-height:58px;padding:8px 12px;border:1px solid rgba(243,230,200,.18);border-radius:10px;background:rgba(255,244,220,.035)}
.ebdq-sheet li>span{flex:none;color:#e2b84a;font-weight:700;white-space:nowrap}
.ebdq-sheet li.done{border-color:rgba(226,184,74,.7);background:rgba(226,184,74,.1)}
.ebdq-sheet footer{flex-wrap:wrap;justify-content:space-between}
.ebdq-sheet footer>div:first-child{flex:1 1 230px}
.ebdq-stamps{display:flex;gap:6px}
.ebdq-stamps i{width:18px;height:18px;border:2px solid rgba(226,184,74,.6);border-radius:50%}
.ebdq-stamps i.on{background:#e2b84a}
`

/** Puts the styles on the page; what comes back takes them off. */
export function addQuestStyles(): () => void {
  const s = document.createElement('style')
  s.id = 'ebdq-css'
  s.textContent = CSS
  document.head.append(s)
  return () => s.remove()
}

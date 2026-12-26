// CSS of the save slots, prefix `ebmv-`.
const CSS = `
/* never on the HUD: the city's Menu drawer lists it and presses it from there */
.ebmv-open{display:none!important}
.ebmv-sheet{position:absolute;inset:0;z-index:61;display:grid;place-items:center;box-sizing:border-box;touch-action:manipulation;background:rgba(8,7,6,.6);color:#f3e6c8;font:400 14px/1.3 "Avenir Next","Segoe UI",sans-serif;
  padding:max(8px,env(safe-area-inset-top)) max(10px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) max(10px,env(safe-area-inset-left))}
.ebmv-sheet *{box-sizing:border-box}
.ebmv-sheet section{width:min(780px,100%);max-height:100%;overflow-y:auto;overscroll-behavior:contain;padding:12px 14px;border:1px solid #e2b84a;border-radius:14px;background:#14110e}
.ebmv-sheet header,.ebmv-sheet footer{display:flex;align-items:center;justify-content:space-between;gap:10px}
.ebmv-sheet h2{flex:1;min-width:0;margin:0;color:#e2b84a;font:600 21px/1.15 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebmv-sheet small{display:block;margin-top:2px;color:#d2c4a4;font:400 12.5px/1.3 "Avenir Next","Segoe UI",sans-serif}
.ebmv-sheet button{min-width:44px;min-height:44px;padding:6px 12px;border:1px solid rgba(243,230,200,.4);border-radius:10px;background:rgba(255,244,220,.05);color:inherit;font:600 14px/1.15 "Avenir Next","Segoe UI",sans-serif;cursor:pointer}
.ebmv-sheet :is(button,input,textarea):focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebmv-sheet button.main{border-color:#e2b84a;background:rgba(226,184,74,.2)}
.ebmv-sheet button.warn{border-color:#e08a5c;background:rgba(224,138,92,.2)}
.ebmv-sheet ul{display:grid;gap:8px;margin:10px 0;padding:0;list-style:none}
.ebmv-sheet li{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;padding:8px 12px;border:1px solid rgba(243,230,200,.18);border-radius:10px;background:rgba(255,244,220,.035)}
.ebmv-sheet li.asking{border-color:rgba(226,184,74,.7)}
.ebmv-words{flex:1 1 230px;min-width:0;overflow-wrap:anywhere}
.ebmv-words b{font-size:15px}
.ebmv-do{display:flex;flex-wrap:wrap;gap:8px}
.ebmv-ask{flex:1 1 100%;display:grid;gap:8px}
.ebmv-ask p{margin:0}
/* (16px: a smaller field makes an iPhone zoom the page) */
.ebmv-ask :is(input[type=text],textarea){width:100%;min-height:44px;padding:8px 10px;border:1px solid rgba(243,230,200,.4);border-radius:10px;background:#0c0a08;color:inherit;font:400 16px/1.3 "Avenir Next","Segoe UI",sans-serif;resize:none;user-select:text;-webkit-user-select:text}
.ebmv-say{margin:0;color:#ffe2a0}
.ebmv-say:empty{display:none}
.ebmv-say+footer{margin-top:8px}
`

/** Puts the styles on the page; what comes back takes them off. */
export function addSaveStyles(): () => void {
  const s = document.createElement('style')
  s.id = 'ebmv-css'
  s.textContent = CSS
  document.head.append(s)
  return () => s.remove()
}

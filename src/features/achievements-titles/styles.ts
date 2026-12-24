// CSS of the toast, the menu's button and the titles page, prefix `ebtl-`.
const CSS = `
.ebtl-toast{--t:env(safe-area-inset-top,0px);--r:env(safe-area-inset-right,0px);--b:env(safe-area-inset-bottom,0px);--l:env(safe-area-inset-left,0px);
  position:fixed;left:0;top:0;z-index:60;box-sizing:border-box;width:min(276px,calc(100vw - 24px));margin:0;padding:8px 14px 9px;border:1px solid #e2b84a;border-radius:12px;background:rgba(20,17,14,.96);
  color:#f3e6c8;font:400 12.5px/1.3 "Avenir Next","Segoe UI",sans-serif;text-align:center;text-wrap:pretty;pointer-events:none;opacity:0;visibility:hidden}
.ebtl-toast.fades{transition:opacity .25s,visibility .25s}
.ebtl-toast.on{opacity:1;visibility:visible}
.ebtl-toast b{display:block;color:#e2b84a;font-weight:700;font-size:14.5px}
.ebtl-toast i{display:block;font-style:normal;color:#ffe2a0;font-weight:600}
.ebhub .ebtl-open small{display:block;overflow:hidden;max-width:180px;margin:1px auto 0;color:#e2b84a;font-weight:500;font-size:11px;text-overflow:ellipsis;white-space:nowrap}
.ebtl-open small:empty{display:none}
.ebtl-page{position:fixed;inset:0;z-index:40;display:grid;place-items:center;padding:max(8px,env(safe-area-inset-top)) max(10px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) max(10px,env(safe-area-inset-left));
  background:rgba(8,7,6,.8);color:#f3e6c8;font:400 14px/1.35 "Avenir Next","Segoe UI",sans-serif;touch-action:manipulation}
.ebtl-page *{box-sizing:border-box}
.ebtl-page section{display:flex;flex-direction:column;width:min(920px,100%);height:min(700px,100%);min-height:0;overflow:hidden;border:1px solid #e2b84a;border-radius:14px;background:#14110e}
.ebtl-page header{display:flex;align-items:center;gap:8px;padding:10px 12px 8px 16px;border-bottom:1px solid rgba(243,230,200,.16)}
.ebtl-page h2{flex:1;min-width:0;margin:0;color:#e2b84a;font:600 21px/1.15 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebtl-page h2 small{display:block;color:#d9c9a6;font:400 12.5px/1.3 "Avenir Next","Segoe UI",sans-serif}
.ebtl-page button{min-width:44px;min-height:44px;padding:6px 13px;border:1px solid rgba(243,230,200,.28);border-radius:10px;background:rgba(255,244,220,.05);color:inherit;font:600 14px/1.15 "Avenir Next","Segoe UI",sans-serif;cursor:pointer}
.ebtl-page button:hover{border-color:#f3e6c8}
.ebtl-page button:focus-visible{outline:2px solid #f3e6c8;outline-offset:-3px}
.ebtl-page [role=tab][aria-selected=true]{border-color:#e2b84a;background:rgba(226,184,74,.2)}
.ebtl-tabs{display:flex;gap:6px}
.ebtl-body{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:10px 14px 14px}
.ebtl-body h3{margin:12px 0 6px;font-size:14px;color:#e7d7b4}
.ebtl-body h3:first-child{margin-top:0}
.ebtl-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:8px;margin:0;padding:0;list-style:none}
.ebtl-list li,.ebtl-page .ebtl-list button{width:100%;padding:9px 12px;border:1px solid rgba(243,230,200,.16);border-radius:10px;background:rgba(255,244,220,.035);text-align:left}
.ebtl-list li.bare{padding:0;border:0;background:none}
.ebtl-list li.got{border-color:rgba(226,184,74,.7);background:rgba(226,184,74,.1)}
.ebtl-list b{display:flex;justify-content:space-between;gap:8px;font-size:14px}
.ebtl-list b span{color:#e2b84a;font-weight:600;font-size:12.5px;white-space:nowrap}
.ebtl-list p,.ebtl-list small{display:block;margin:2px 0 0;color:#d2c4a4;font-weight:400;font-size:12.5px;line-height:1.3}
.ebtl-list em{color:#e7d7b4}
.ebtl-bar{height:4px;margin-top:7px;border-radius:2px;background:rgba(243,230,200,.16);overflow:hidden}
.ebtl-bar i{display:block;height:100%;background:#e2b84a}
.ebtl-page .ebtl-list button{height:100%}
.ebtl-page .ebtl-list button[aria-checked=true]{border-color:#e2b84a;background:rgba(226,184,74,.2)}
.ebtl-page .ebtl-list button:disabled{border-style:dashed;cursor:default}
.ebtl-page .ebtl-list button:disabled b{color:#b3a587}
@media (max-width:560px){.ebtl-page header{flex-wrap:wrap;padding-left:12px}.ebtl-tabs{order:3;width:100%}.ebtl-tabs button{flex:1}.ebtl-body{padding-inline:12px}}
@media (max-height:500px){.ebtl-page header{padding-block:6px}}
@media (prefers-reduced-motion:reduce){.ebtl-toast.fades{transition:none}}
`

/** Puts the styles on the page; what comes back takes them off. */
export function addTitleStyles(): () => void {
  const s = document.createElement('style')
  s.id = 'ebtl-css'
  s.textContent = CSS
  document.head.append(s)
  return () => s.remove()
}

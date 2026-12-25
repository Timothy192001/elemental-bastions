// The loadouts' own CSS, prefix `ebhl-`: the row of three on the Wardrobe and on the War Gate, and the sheet behind "Edit".
const SERIF = '"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif'
const CSS = `
.ebhl-bar{position:relative;flex:none;display:grid;grid-template-columns:repeat(3,minmax(0,1fr)) auto;gap:6px;min-width:0}
.ebhl-bar *{box-sizing:border-box}
.ebhl-root .ebhl-chip,.ebhl-bar .ebhl-chip{display:flex;align-items:center;justify-content:center;gap:6px;min-width:0;height:44px;min-height:44px;padding:0 8px;border:1px solid rgba(243,230,200,.3);border-radius:8px;background:#1b1713;color:#f3e6c8;font:600 14px/1.1 "Avenir Next","Segoe UI",sans-serif}
.ebhl-bar .ebhl-chip.empty{border-style:dashed;color:#d3c7ac}
.ebhl-bar .ebhl-chip[aria-pressed=true]{border-color:var(--c);box-shadow:inset 0 0 0 1px var(--c);background:color-mix(in srgb,var(--c) 22%,#1b1713)}
.ebhl-chip .ebhl-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ebhl-trio{flex:none;position:relative;display:flex;width:30px;height:20px;border-radius:4px;overflow:hidden;border:1px solid rgba(243,230,200,.4)}
.ebhl-trio i{flex:1;background:var(--dye)}
.ebhl-trio i:first-child{flex:2}
.ebwo-root .ebhl-name{display:none}
.ebwg-head .ebhl-bar{flex:1 1 0;max-width:640px}
/* (over the row while it is read: nothing on the screen moves) */
.ebhl-say{position:absolute;inset:0;display:grid;place-content:center;margin:0;padding:0 10px;border:1px solid #f0b48a;border-radius:8px;background:#1b1713;color:#f0b48a;font:600 13px/1.2 "Avenir Next","Segoe UI",sans-serif;text-align:center;cursor:pointer}
.ebhl-root [hidden],.ebhl-say[hidden],.ebhl-root[hidden]{display:none}
.ebhl-root{position:fixed;inset:0;z-index:42;box-sizing:border-box;display:flex;flex-direction:column;gap:clamp(8px,2vh,16px);overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;
  padding:max(10px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(10px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left));
  color:#f3e6c8;background:#14110e;font:400 14px/1.3 "Avenir Next","Segoe UI",sans-serif;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
.ebhl-root *{box-sizing:border-box}
.ebhl-root :is(h2,h3,p,dl,dd){margin:0}
.ebhl-root>*{flex:none;width:100%;max-width:980px;margin-inline:auto}
.ebhl-root button{min-height:44px;padding:4px 14px;border:1px solid rgba(243,230,200,.3);border-radius:10px;background:#1b1713;color:inherit;font-family:inherit;font-size:14px;font-weight:600;line-height:1.15;cursor:pointer;touch-action:manipulation}
.ebhl-root button:focus-visible,.ebhl-bar button:focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebhl-root button:disabled{opacity:.55;cursor:default}
.ebhl-root button[aria-pressed=true]{border-color:var(--c);background:color-mix(in srgb,var(--c) 30%,#1b1713)}
.ebhl-head{display:flex;align-items:center;justify-content:space-between;gap:12px}
.ebhl-head h2{font:600 clamp(19px,3vh,28px)/1.1 ${SERIF}}
.ebhl-head small{display:block;margin-top:2px;font:400 13px/1.3 "Avenir Next","Segoe UI",sans-serif;color:#d3c7ac;overflow-wrap:anywhere}
.ebhl-auras{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
.ebhl-cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.ebhl-card{display:flex;flex-direction:column;gap:8px;min-width:0;padding:10px 12px;border:1px solid rgba(243,230,200,.22);border-radius:10px;background:#1b1713}
.ebhl-card.on{border-color:var(--c)}
.ebhl-card h3{display:flex;align-items:center;gap:8px;min-height:22px;font:600 17px/1.15 ${SERIF}}
.ebhl-card dl{display:grid;gap:3px}
.ebhl-card dl div{display:grid;grid-template-columns:70px minmax(0,1fr);gap:6px}
.ebhl-card :is(dt,p){color:#d3c7ac;font-size:13px}
.ebhl-card dd{font-size:13px;overflow-wrap:anywhere}
.ebhl-acts{display:flex;gap:6px;margin-top:auto}
.ebhl-root .ebhl-acts button{flex:1 1 0;min-width:0;padding:4px 6px}
.ebhl-note{min-height:18px;font-size:13px;color:#d3c7ac;text-wrap:pretty}
.ebhl-note.bad{color:#f0b48a}
@media (orientation:portrait) and (max-width:760px){
  .ebwg-head:has(.ebhl-bar){flex-wrap:wrap;gap:8px 16px}
  .ebwg-head .ebhl-bar{order:9;flex:none;width:100%}
  .ebwg-head .ebhl-trio{display:none}
  .ebhl-auras{grid-template-columns:repeat(2,minmax(0,1fr))}
  .ebhl-cards{grid-template-columns:minmax(0,1fr)}
}
`

/** Puts the styles on the page; what comes back takes them off. */
export function addStyles(): () => void {
  const s = document.createElement('style')
  s.id = 'ebhl-css'
  s.textContent = CSS
  document.head.append(s)
  return () => s.remove()
}

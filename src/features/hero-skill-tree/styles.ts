// CSS of the menu's button and the skill tree, prefix `ebsk-`.
const CSS = `
.ebhub .ebsk-open small{display:block;margin:1px 0 0;color:#e2b84a;font-weight:600;font-size:11px;white-space:nowrap}
.ebsk-open small:empty{display:none}
.ebsk{position:fixed;inset:0;z-index:40;display:grid;place-items:center;padding:max(8px,env(safe-area-inset-top)) max(10px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) max(10px,env(safe-area-inset-left));
  background:rgba(8,7,6,.82);color:#f3e6c8;font:400 13px/1.3 "Avenir Next","Segoe UI",sans-serif;touch-action:manipulation}
.ebsk *{box-sizing:border-box}
.ebsk section{display:grid;grid-template:"head tabs close" auto "tree tree tree" minmax(0,1fr) "foot foot foot" auto/minmax(0,1fr) auto auto;gap:8px 10px;width:min(820px,100%);height:min(600px,100%);padding:10px 12px;overflow:hidden;border:1px solid #e2b84a;border-radius:14px;background:#14110e}
.ebsk h2{grid-area:head;align-self:center;min-width:0;margin:0;color:#e2b84a;font:600 19px/1.15 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebsk h2 small{display:block;overflow:hidden;color:#d9c9a6;font:400 12.5px/1.35 "Avenir Next","Segoe UI",sans-serif;text-overflow:ellipsis;white-space:nowrap}
.ebsk h2 b{color:#fff}
.ebsk button{min-width:44px;min-height:44px;padding:4px 11px;border:1px solid rgba(243,230,200,.3);border-radius:10px;background:rgba(255,244,220,.05);color:inherit;font:600 13.5px/1.15 "Avenir Next","Segoe UI",sans-serif;cursor:pointer}
.ebsk button:focus-visible{outline:2px solid #fff;outline-offset:-5px}
.ebsk-tabs{grid-area:tabs;display:flex;gap:6px}
.ebsk-tabs button{border-bottom:3px solid var(--f)}
.ebsk-tabs [aria-selected=true]{border-color:var(--f);background:color-mix(in srgb,var(--f) 24%,#14110e)}
.ebsk-close{grid-area:close}
.ebsk-tree{grid-area:tree;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;min-height:0;overflow-y:auto}
.ebsk-branch{display:grid;grid-template-rows:auto repeat(4,minmax(44px,1fr));gap:9px;min-height:0}
.ebsk-branch h3{display:flex;justify-content:space-between;gap:4px;margin:0;font-size:13px;line-height:1.2}
.ebsk-branch h3 span{color:var(--f)}
.ebsk .ebsk-skill{position:relative;width:100%;height:100%;max-height:76px;padding:3px 6px;border-style:dashed;color:#b9ab8d}
.ebsk-skill small{display:block;margin-top:2px;font-weight:500;font-size:11.5px}
.ebsk-branch .ebsk-skill+.ebsk-skill::before{content:"";position:absolute;left:50%;bottom:calc(100% + 1px);width:2px;height:9px;margin-left:-1px;background:rgba(243,230,200,.3)}
.ebsk .ebsk-skill[data-state=open]{border:1px solid var(--f);color:#fff}
.ebsk-skill[data-state=open] small{color:var(--f)}
.ebsk .ebsk-skill[data-state=dear]{border-style:solid;color:#e7d7b4}
.ebsk .ebsk-skill[data-state=learned]{border:1px solid var(--f);background:color-mix(in srgb,var(--f) 30%,#14110e);color:#fff}
.ebsk .ebsk-branch .ebsk-skill[data-state=learned]::before{background:var(--f)}
.ebsk .ebsk-skill[aria-pressed=true]{box-shadow:inset 0 0 0 2px #f3e6c8}
.ebsk-foot{grid-area:foot;display:flex;align-items:center;gap:8px;min-height:50px}
.ebsk-foot p{flex:1;min-width:0;margin:0}
.ebsk-foot p b{display:block;color:#fff;font-size:14px}
.ebsk-foot p small{display:block;color:#d2c4a4;font-size:12px}
.ebsk-foot button:disabled{border-style:dashed;color:#b3a587;cursor:default}
.ebsk .ebsk-go:not(:disabled){border-color:#f0cf74;background:linear-gradient(#e9c25a,#c4922c);color:#1b1408}
@media (max-width:700px){
.ebsk section{grid-template:"head close" auto "tabs tabs" auto "tree tree" minmax(0,1fr) "foot foot" auto/minmax(0,1fr) auto}
.ebsk-tabs button{flex:1;padding-inline:4px}
.ebsk .ebsk-skill{max-height:96px}
.ebsk-foot{flex-wrap:wrap}.ebsk-foot p{flex-basis:100%;min-height:67px}.ebsk-foot button{flex:1}
}
@media (max-height:500px){.ebsk section{gap:5px 10px;padding:7px 12px}.ebsk-branch{gap:7px}.ebsk-branch .ebsk-skill+.ebsk-skill::before{height:7px}}
`

/** Puts the styles on the page; what comes back takes them off. */
export function addStyles(): () => void {
  const style = document.createElement('style')
  style.id = 'ebsk-css'
  style.textContent = CSS
  document.head.append(style)
  return () => style.remove()
}

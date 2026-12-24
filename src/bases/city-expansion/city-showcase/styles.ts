// The showcase's own CSS (prefix ebfv-), put into the page once.
import { FACTION_COLORS, type FactionId } from '../../core/index.ts'

const CSS = `
.ebfv-root,.ebfv-caption{--l:max(10px,env(safe-area-inset-left));--r:max(10px,env(safe-area-inset-right));--t:max(8px,env(safe-area-inset-top));--b:max(8px,env(safe-area-inset-bottom));
  position:fixed;inset:0;z-index:41;color:#f3e6c8;font-family:"Avenir Next","Segoe UI",sans-serif;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
.ebfv-caption{pointer-events:none}
.ebfv-root *,.ebfv-caption *{box-sizing:border-box}
.ebfv-root[hidden],.ebfv-root [hidden]{display:none!important}
.ebfv-surface{position:absolute;inset:0;cursor:grab}
.ebfv-surface:active{cursor:grabbing}
.ebfv-head{position:absolute;top:var(--t);left:var(--l);max-width:calc(100% - 110px);padding:7px 14px 8px;border-left:3px solid var(--c);border-radius:0 10px 10px 0;background:rgba(20,17,14,.78);pointer-events:none}
.ebfv-title{font-size:17px;font-weight:600;line-height:22px}
.ebfv-line{font-size:13px;line-height:17px;color:#d8ccb0}
.ebfv-head .ebfv-btn{margin-top:6px;pointer-events:auto}
.ebfv-bar{position:absolute;left:var(--l);right:var(--r);bottom:var(--b);display:flex;align-items:center;justify-content:center;gap:12px;width:fit-content;max-width:calc(100% - var(--l) - var(--r));margin:0 auto;padding:7px;border:1px solid rgba(243,230,200,.16);border-radius:14px;background:rgba(20,17,14,.86)}
.ebfv-picks,.ebfv-acts{display:flex;gap:5px}
.ebfv-pick,.ebfv-btn{min-height:44px;margin:0;border:1px solid rgba(243,230,200,.18);border-radius:10px;background:rgba(243,230,200,.06);color:inherit;font:600 14px/18px "Avenir Next","Segoe UI",sans-serif;cursor:pointer;touch-action:manipulation}
.ebfv-pick{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;width:54px;padding:3px 2px;font-size:12px;line-height:14px}
.ebfv-pick svg{width:22px;height:22px;color:var(--c)}
.ebfv-pick[aria-pressed=true]{border-color:var(--c);background:color-mix(in srgb,var(--c) 24%,transparent)}
.ebfv-btn{padding:0 13px;white-space:nowrap}
.ebfv-main{border-color:#d9b45b;background:#d9b45b;color:#1a1510}
.ebfv-pick:hover,.ebfv-btn:hover{filter:brightness(1.15)}
.ebfv-btn:disabled{opacity:.4;cursor:default;filter:none}
.ebfv-pick:focus-visible,.ebfv-btn:focus-visible,.ebfv-slider:focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebfv-close{position:absolute;top:var(--t);right:var(--r);background:rgba(20,17,14,.84)}
.ebfv-tiers{position:relative;display:block;width:168px;height:46px}
.ebfv-tier{position:absolute;top:0;left:0;right:0;font-size:12px;font-weight:600;line-height:13px;text-align:center}
.ebfv-slider{position:absolute;left:0;bottom:0;width:100%;height:44px;margin:0;background:none;accent-color:var(--c);cursor:pointer;touch-action:none}
.ebfv-ticks{position:absolute;bottom:0;left:4px;right:4px;display:flex;justify-content:space-between;font-size:11px;line-height:12px;color:#d8ccb0;pointer-events:none}
.ebfv-ticks span{width:8px;text-align:center}
.ebfv-card{position:absolute;left:var(--l);bottom:calc(var(--b) + 6px);display:flex;align-items:center;gap:12px;max-width:calc(100% - 120px);padding:9px 18px 10px 12px;border-radius:12px;background:rgba(20,17,14,.78)}
.ebfv-mark{flex:none;width:38px;height:38px;color:var(--c)}
.ebfv-mark svg{display:block;width:100%;height:100%}
.ebfv-skip{position:absolute;right:var(--r);bottom:calc(var(--b) + 6px);background:rgba(20,17,14,.84);pointer-events:auto}
@media (min-width:1100px){
  .ebfv-bar{gap:22px;padding:10px 14px}
  .ebfv-pick{width:70px;min-height:52px;font-size:13px}
  .ebfv-tiers{width:240px}
  .ebfv-title{font-size:21px;line-height:27px}
  .ebfv-line{font-size:14px;line-height:19px}
}
@media (max-width:720px){
  .ebfv-bar{flex-wrap:wrap;gap:8px}
  .ebfv-tiers{flex:1 1 130px;width:auto;min-width:120px}
  .ebfv-acts{flex:1 1 100%}
  .ebfv-acts .ebfv-btn{flex:1 1 auto;padding:0 8px}
}
`

export function addStyles(doc: Document): void {
  if (doc.getElementById('ebfv-css')) return
  const s = doc.createElement('style')
  s.id = 'ebfv-css'
  s.textContent = CSS
  doc.head.append(s)
}

/** The faction's bright colour for everything in an element. */
export function paint(e: HTMLElement, faction: FactionId): void {
  e.style.setProperty('--c', `#${FACTION_COLORS[faction].accent.toString(16).padStart(6, '0')}`)
}

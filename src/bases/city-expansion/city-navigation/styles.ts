// The navigation's own CSS (prefix ebnv-), in the page while at least one HUD is.
const CSS = `
.ebnv-hud{position:absolute;z-index:5;top:calc(var(--ebnv-top,58px) + env(safe-area-inset-top,0px));right:max(10px,env(safe-area-inset-right,0px));
  display:flex;flex-direction:column;align-items:center;gap:6px;pointer-events:none;color:#f5ecd6;
  font-family:"Avenir Next","Segoe UI",system-ui,sans-serif;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
.ebnv-hud[hidden],.ebnv-hud [hidden],.ebnv-map[hidden],.ebnv-map [hidden]{display:none}
.ebnv-hud *,.ebnv-map *{box-sizing:border-box}
.ebnv-hud button,.ebnv-map button{margin:0;border:0;background:none;color:inherit;font:inherit;cursor:pointer;touch-action:manipulation}
.ebnv-hud button:focus-visible,.ebnv-map button:focus-visible{outline:2px solid var(--ebnv-accent);outline-offset:2px}
.ebnv-dial{position:relative;display:block;width:var(--ebnv-dial);height:var(--ebnv-dial);padding:0;border-radius:50%;pointer-events:auto;
  filter:drop-shadow(0 3px 7px rgba(0,0,0,.55))}
.ebnv-dial canvas{display:block;width:100%;height:100%}
.ebnv-hud{--ebnv-dial:128px}
.ebnv-goal{display:flex;align-items:center;max-width:210px;min-height:44px;border:1px solid var(--ebnv-metal);border-radius:12px;
  background:rgba(16,15,13,.86);pointer-events:auto}
.ebnv-goal>button{display:flex;align-items:center;gap:7px;min-width:44px;min-height:44px;padding:4px 8px}
.ebnv-goal>button+button{justify-content:center;border-left:1px solid rgba(255,255,255,.14)}
.ebnv-goal svg{flex:none;width:19px;height:19px}
.ebnv-goal-main svg{color:var(--ebnv-accent)}
.ebnv-goal-text{display:block;min-width:0;text-align:left}
.ebnv-goal-name{display:block;overflow:hidden;max-width:92px;font-size:13px;font-weight:600;line-height:16px;white-space:nowrap;text-overflow:ellipsis}
.ebnv-goal-far{display:block;font-size:12px;line-height:15px;color:#d8ccae;font-variant-numeric:tabular-nums;white-space:nowrap}
.ebnv-map{position:absolute;z-index:22;inset:0;display:flex;align-items:center;justify-content:center;color:#f5ecd6;background:rgba(8,8,9,.66);
  padding:max(8px,env(safe-area-inset-top,0px)) max(10px,env(safe-area-inset-right,0px)) max(8px,env(safe-area-inset-bottom,0px)) max(10px,env(safe-area-inset-left,0px));
  font-family:"Avenir Next","Segoe UI",system-ui,sans-serif;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
.ebnv-panel{display:grid;grid-template-columns:auto minmax(230px,300px);grid-template-rows:auto minmax(0,1fr) auto;gap:0 12px;max-width:100%;height:100%;max-height:760px;
  padding:10px 12px;border:1px solid var(--ebnv-metal);border-radius:14px;background:linear-gradient(160deg,#25221d,#15130f);box-shadow:0 12px 44px rgba(0,0,0,.6)}
.ebnv-sheet{position:relative;grid-row:1/4;height:100%;aspect-ratio:1;min-height:0;overflow:hidden;border-radius:9px;touch-action:none;cursor:crosshair;
  box-shadow:inset 0 0 0 1px var(--ebnv-metal)}
.ebnv-sheet canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.ebnv-map .ebnv-zoom{position:absolute;right:6px;bottom:6px;width:44px;height:44px;padding:11px;border-radius:10px;background:rgba(16,15,13,.86);box-shadow:inset 0 0 0 1px var(--ebnv-metal)}
.ebnv-zoom svg{display:block;width:22px;height:22px}
.ebnv-head{display:flex;align-items:center;gap:8px;min-width:0}
.ebnv-title{flex:1;min-width:0}
.ebnv-title b{display:block;overflow:hidden;font-family:"Iowan Old Style",Palatino,Georgia,serif;font-size:19px;font-weight:600;line-height:23px;white-space:nowrap;text-overflow:ellipsis}
.ebnv-title span{display:block;font-size:12px;line-height:15px;color:#cbbf9f}
.ebnv-map .ebnv-close{flex:none;width:44px;height:44px;margin-right:-6px;padding:13px;border-radius:10px}
.ebnv-close svg{display:block;width:18px;height:18px}
.ebnv-list{min-height:0;margin:4px 0 0;padding:0;overflow-y:auto;list-style:none;overscroll-behavior:contain}
.ebnv-list button{display:flex;align-items:center;gap:10px;width:100%;min-height:44px;padding:4px 8px;border-radius:8px;text-align:left}
.ebnv-list svg{flex:none;width:21px;height:21px;color:var(--ebnv-bright)}
.ebnv-list li+li{border-top:1px solid rgba(255,255,255,.07)}
.ebnv-list button[aria-pressed=true]{background:rgba(255,255,255,.1);box-shadow:inset 3px 0 0 var(--ebnv-accent)}
.ebnv-list button[aria-pressed=true] svg{color:var(--ebnv-accent)}
.ebnv-place{flex:1;min-width:0;overflow:hidden;font-size:14px;line-height:18px;text-overflow:ellipsis}
.ebnv-far{flex:none;font-size:13px;color:#d8ccae;font-variant-numeric:tabular-nums}
.ebnv-acts{display:flex;gap:8px;padding-top:8px}
.ebnv-map .ebnv-acts button{flex:1;display:flex;align-items:center;justify-content:center;gap:7px;min-width:44px;min-height:46px;padding:4px 10px;border-radius:10px;
  background:rgba(255,255,255,.09);font-size:14px;font-weight:600;white-space:nowrap;box-shadow:inset 0 0 0 1px rgba(255,255,255,.16)}
.ebnv-map .ebnv-acts .ebnv-go{background:var(--ebnv-accent);color:#14110c}
.ebnv-acts svg{flex:none;width:18px;height:18px}
.ebnv-map .ebnv-acts .ebnv-drop{flex:none;padding:4px 13px}
.ebnv-hint{padding:8px 2px 0;font-size:12.5px;line-height:17px;color:#cbbf9f}
@media (hover:hover){.ebnv-list button:hover{background:rgba(255,255,255,.07)}}
@media (min-width:1000px) and (min-height:560px){.ebnv-hud{--ebnv-dial:172px;top:calc(var(--ebnv-top,72px) + env(safe-area-inset-top,0px));right:18px}
  .ebnv-goal-name{max-width:130px;font-size:14px}.ebnv-panel{padding:14px 16px;gap:0 16px}}
@media (max-height:420px){.ebnv-hud{--ebnv-dial:116px}}
@media (orientation:landscape) and (max-width:760px){.ebnv-panel{grid-template-columns:minmax(0,1fr) 236px}
  .ebnv-sheet{align-self:center;width:100%;max-width:calc(100vh - 38px);height:auto}.ebnv-acts svg{display:none}.ebnv-acts .ebnv-drop svg{display:block}}
@media (orientation:portrait) and (max-width:760px){
  .ebnv-hud{top:calc(var(--ebnv-top,100px) + env(safe-area-inset-top,0px))}
  .ebnv-panel{grid-template-columns:minmax(0,1fr);grid-template-rows:auto auto minmax(0,1fr) auto;width:100%}
  .ebnv-sheet{grid-row:2;width:100%;height:auto;max-height:52vh;margin:6px auto 0}}
`

let users = 0
let style: HTMLStyleElement | null = null

export function holdStyles(): () => void {
  if (!users++) {
    style = document.createElement('style')
    style.textContent = CSS
    document.head.append(style)
  }
  let held = true
  return () => {
    if (!held) return
    held = false
    if (!--users) {
      style?.remove()
      style = null
    }
  }
}

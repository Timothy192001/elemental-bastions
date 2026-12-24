// The page's part (prefix ebwm-). Nothing but the map takes a touch. A host moves the two down with `--ebwm-map-top` and
// `--ebwm-bar-top` on the parent.
export const CSS = `
.ebwm-root{position:absolute;inset:0;z-index:3;overflow:hidden;pointer-events:none;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
.ebwm-root[hidden],.ebwm-root [hidden]{display:none!important}
.ebwm-map{position:absolute;top:calc(max(8px,env(safe-area-inset-top)) + var(--ebwm-map-top,0px));right:max(8px,env(safe-area-inset-right));
  width:var(--ebwm-size,96px);height:var(--ebwm-size,96px);margin:0;padding:0;border:0;border-radius:50%;background:none;color:#f3e6c8;cursor:pointer;
  pointer-events:auto;touch-action:manipulation}
.ebwm-root[data-corner=left] .ebwm-map{right:auto;left:max(8px,env(safe-area-inset-left))}
.ebwm-map canvas{display:block;width:100%;height:100%}
.ebwm-map svg{display:none;width:24px;height:24px;margin:auto}
.ebwm-map i{position:absolute;right:2px;bottom:2px;width:20px;height:20px;border-radius:50%;background:rgba(12,15,22,.8);border:1px solid rgba(243,230,200,.45);box-sizing:border-box}
.ebwm-map i::after{content:"";position:absolute;left:4px;right:4px;top:8px;height:2px;border-radius:1px;background:#f3e6c8}
.ebwm-map[aria-expanded=false]{width:44px;height:44px;border:1px solid rgba(243,230,200,.45);background:rgba(12,15,22,.6)}
.ebwm-map[aria-expanded=false] canvas,.ebwm-map[aria-expanded=false] i{display:none}
.ebwm-map[aria-expanded=false] svg{display:block}
.ebwm-map[aria-expanded=false][data-alarm]{border-color:#ff5a48;color:#ff8a7c}
.ebwm-map:focus-visible{outline:2px solid #ffd76a;outline-offset:2px}
@media (hover:hover){.ebwm-map:hover{filter:brightness(1.15)}}
.ebwm-bar{position:absolute;left:50%;transform:translateX(-50%);top:calc(max(8px,env(safe-area-inset-top)) + var(--ebwm-bar-top,0px));height:40px}
`

/** A folded map, for the button when the map is put away. */
export const MAP_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14"/></svg>'

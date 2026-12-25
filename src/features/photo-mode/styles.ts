// Photo mode's own CSS, prefix `ebsn-`: the doors to it, and what it adds to the photo tour's bar (`ebpt-`).
const CSS = `
.ebsn-open{box-sizing:border-box;position:absolute;z-index:2;left:0;top:0;display:flex;align-items:center;gap:8px;min-height:44px;margin:0;padding:4px 12px;border:1px solid rgba(243,230,200,.4);border-radius:10px;
  background:rgba(20,17,14,.78);color:#f3e6c8;font:600 14px/1.15 "Avenir Next","Segoe UI",sans-serif;white-space:nowrap;cursor:pointer;touch-action:manipulation;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
.ebsn-open:hover{border-color:#f3e6c8}
.ebsn-open:focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebsn-open svg{width:19px;height:19px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linejoin:round}
.ebsn-open[data-off]{visibility:hidden}
:is(.ebct-building,.ebct-defend,.ebct-manning,.ebcs-touring) .ebsn-open,.ebct-root:has(.ebct-veil:not(.gone)) .ebsn-open{display:none}
.ebcu-on .ebsn-open{visibility:hidden}
.ebcw-end .ebsn-after{display:block;width:calc(100% - 8px);margin:8px 4px 0}
#end .ebsn-after[hidden]{display:none}
.ebsn-film{display:none!important}
.ebsn-sheet{position:absolute;inset:0;pointer-events:none}
.ebsn-on .ebpt-bar{flex-wrap:wrap}
.ebsn-looks{display:flex;flex:1 0 100%;gap:4px;min-width:0}
.ebsn-looks button{flex:1 1 0;min-width:0;min-height:44px;margin:0;padding:0 4px;display:flex;align-items:center;justify-content:center;gap:6px;border:1px solid transparent;border-radius:10px;background:none;color:inherit;font:inherit;font-size:13px;cursor:pointer;touch-action:manipulation}
.ebsn-looks button::before{content:"";flex:none;width:10px;height:10px;border-radius:50%;background:var(--dot)}
.ebsn-looks button:hover{background:rgba(243,230,200,.1)}
.ebsn-looks button:focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebsn-looks button[aria-pressed=true]{border-color:#f3e6c8;background:rgba(243,230,200,.16)}
.ebsn-on .ebpt-btn{flex:1 1 auto}
/* a phone held sideways: one row, for there is little height to give away */
@media (min-width:760px){.ebsn-on .ebpt-bar{flex-wrap:nowrap}.ebsn-looks{flex:1 1 auto}.ebsn-looks button{padding:0 10px}}
@media (max-width:360px){.ebsn-looks button::before{display:none}}
`

/** Puts the styles on the page; what comes back takes them off. */
export function addStyles(): () => void {
  const s = document.createElement('style')
  s.id = 'ebsn-css'
  s.textContent = CSS
  document.head.append(s)
  return () => s.remove()
}

// The arena modifiers' own CSS, prefix `ebam-`: the setup's button, the sheet it opens, the badge in the match and the
// line on the end screen.
const side = (s: string): string => `env(safe-area-inset-${s},0px)`
const SANS = '"Avenir Next","Segoe UI",sans-serif'

const CSS = `
/* (beside Back and Start, so the panel gets no new row) */
/* (no width of its own: its words must not widen the panel) */
.ebq-actions .ebam-open{flex:1 1 0;width:0;min-width:104px;min-height:44px;padding:4px 6px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;line-height:1.15;font-size:15px}
.ebam-open[hidden]{display:none!important}
.ebam-open span{font-weight:600;white-space:nowrap}
.ebam-open small{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;color:#cdbb93}
.ebam-open.on{border-color:var(--gold,#e2b84a);background:rgba(226,184,74,.18)}
.ebam-open.on small{color:#ffe08c}
.ebq-actions:has(.ebam-open:not([hidden])) .ebq-start{flex:1.2 1 auto;white-space:nowrap;padding-inline:10px}
.ebam-veil{position:fixed;inset:0;z-index:40;display:grid;place-items:center;padding:max(8px,${side('top')}) max(8px,${side('right')}) max(8px,${side('bottom')}) max(8px,${side('left')});background:rgba(8,7,10,.72);font:400 13px/1.3 ${SANS};color:#f3e6c8;touch-action:pan-y;-webkit-tap-highlight-color:transparent}
.ebam-veil *{box-sizing:border-box}
.ebam-sheet{width:min(660px,100%);max-height:100%;overflow:auto;overscroll-behavior:contain;padding:12px 16px;border:1px solid rgba(243,230,200,.3);border-radius:14px;background:rgba(20,17,14,.97)}
.ebam-sheet h2{margin:0;font:600 20px/1.15 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebam-sheet p{margin:3px 0 0;color:#d3c7ac}
.ebam-list{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:10px 0}
.ebam-veil button{min-height:44px;margin:0;border:1px solid rgba(243,230,200,.35);border-radius:10px;background:rgba(243,230,200,.06);color:inherit;font:inherit;cursor:pointer;touch-action:manipulation}
.ebam-veil button:focus-visible{outline:3px solid #fff3d6;outline-offset:2px}
.ebam-card{display:grid;grid-template-columns:32px 1fr auto;gap:2px 10px;align-items:center;padding:9px 11px;text-align:left}
.ebam-card svg{grid-row:1/3;width:32px;height:32px;color:var(--m)}
.ebam-card b{font-size:15px}
.ebam-card i{font-style:normal;font-weight:700;color:#ffe08c;white-space:nowrap}
.ebam-card small{grid-column:2/4;font-size:12px;color:#d3c7ac}
.ebam-card[aria-checked=true]{border-color:var(--m);background:color-mix(in srgb,var(--m) 20%,rgba(20,17,14,.6));box-shadow:inset 0 0 0 1px var(--m)}
.ebam-card[aria-checked=true] i::before{content:"✓ "}
.ebam-foot{display:flex;align-items:center;gap:10px}
.ebam-foot p{flex:1;margin:0}
.ebam-foot p b{color:#ffe08c;font-size:17px}
.ebam-foot .ebam-done{padding:6px 26px;border-color:#ffdf8a;background:linear-gradient(180deg,#ffdf8a,#d99a2b);color:#241a08;font-weight:800;font-size:15px}
@media (max-width:520px){.ebam-list{grid-template-columns:1fr}}
/* in the match: under the round's marks, in the middle between the two health bars */
.ebam-live{display:flex;justify-content:center;gap:3px;margin-top:3px}
.ebam-live svg{width:16px;height:16px;padding:1px;border-radius:5px;background:rgba(10,8,12,.72);color:var(--m)}
.ebam-paid{color:#ffe9b0;white-space:nowrap}
`

export function ensureStyles(): HTMLStyleElement {
  const was = document.getElementById('ebam-css')
  if (was) return was as HTMLStyleElement
  const s = document.createElement('style')
  s.id = 'ebam-css'
  s.textContent = CSS
  document.head.append(s)
  return s
}

// The debrief card's own CSS (prefix ebsd-), put into the page once.
const CSS = `
.ebsd-root{position:fixed;inset:0;z-index:40;box-sizing:border-box;display:flex;overflow:auto;overscroll-behavior:contain;touch-action:pan-y;
  padding:max(10px,env(safe-area-inset-top)) max(14px,env(safe-area-inset-right)) max(10px,env(safe-area-inset-bottom)) max(14px,env(safe-area-inset-left));
  color:#f3e6c8;font:400 clamp(13px,1.2vw,16px)/1.35 "Avenir Next","Segoe UI",sans-serif;background:rgba(12,10,8,.93);
  user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
.ebsd-root *{box-sizing:border-box}
.ebsd-root[hidden],.ebsd-root [hidden]{display:none}
.ebsd-card{width:100%;max-width:940px;margin:auto;padding:clamp(12px,3vh,30px) clamp(14px,2.4vw,34px);border-radius:16px;border-top:3px solid var(--c);
  background:linear-gradient(color-mix(in srgb,var(--c) 13%,#1b1713),#1b1713 55%);animation:ebsd-in .28s ease-out}
.ebsd-card.lost{border-top-color:#8b7f69;background:#1b1713}
@keyframes ebsd-in{from{opacity:0;transform:translateY(14px)}}
.ebsd-root p,.ebsd-root h2,.ebsd-root dl,.ebsd-root dd{margin:0}
.ebsd-main{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,6fr);gap:clamp(14px,3vw,40px)}
.ebsd-kicker{color:#b9ad93;font-weight:600;font-variant-numeric:tabular-nums}
.ebsd-root h2{font:600 clamp(25px,3.6vw,44px)/1.08 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;text-wrap:balance}
.ebsd-line{margin-top:6px!important;color:#e6d9ba;text-wrap:pretty}
.ebsd-gains{display:grid;grid-template-columns:repeat(3,auto);justify-content:start;gap:clamp(14px,2.4vw,30px);margin-top:clamp(10px,3vh,28px)!important}
.ebsd-gains div{display:flex;flex-direction:column-reverse}
.ebsd-gains dt{color:#b9ad93;font-weight:600;font-size:.92em}
.ebsd-gains dd{font-size:clamp(23px,2.9vw,36px);font-weight:600;line-height:1.1;font-variant-numeric:tabular-nums}
.ebsd-gains .up{color:#bfe6a0}
.ebsd-gains .down{color:#f2a893}
.ebsd-notes{margin-top:clamp(6px,1.8vh,16px)!important;color:#d3c7ac;text-wrap:pretty}
.ebsd-rows>div{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:0 12px;padding:clamp(4px,1.1vh,10px) 0;border-bottom:1px solid rgba(243,230,200,.13)}
.ebsd-rows>div:last-child{border-bottom:0}
.ebsd-rows dt{font-weight:600}
.ebsd-rows .val{grid-row:span 2;align-self:center;font-size:1.45em;font-weight:600;line-height:1;font-variant-numeric:tabular-nums}
.ebsd-rows .more{color:#b9ad93;font-size:.92em;font-variant-numeric:tabular-nums}
.ebsd-bars{grid-column:1/-1;display:flex;gap:4px;margin-top:6px}
.ebsd-bars span{flex:1;height:5px;border-radius:3px;background:#3a332b;overflow:hidden}
.ebsd-bars i{display:block;height:100%;background:var(--c)}
.ebsd-go{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:clamp(8px,2.4vh,24px)}
.ebsd-go button{min-height:46px;padding:4px 10px;border:1px solid rgba(243,230,200,.35);border-radius:10px;background:transparent;color:inherit;
  font:600 clamp(14px,1.25vw,17px)/1.15 "Avenir Next","Segoe UI",sans-serif;cursor:pointer;touch-action:manipulation}
.ebsd-go button.lit{border-color:var(--c);background:var(--c);color:#14110e}
.ebsd-go button:hover:enabled{border-color:#f3e6c8}
.ebsd-go button:focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebsd-go button:disabled{opacity:.62;border-style:dashed;cursor:default}
.ebsd-go small{display:block;font-size:12px;font-weight:400}
@media (orientation:portrait) and (max-width:700px){
  .ebsd-main{grid-template-columns:minmax(0,1fr)}
  .ebsd-go{grid-template-columns:minmax(0,1fr)}
  .ebsd-go .lit{order:-1}
}
@media (prefers-reduced-motion:reduce){.ebsd-card{animation:none}}
.ebsd-root.still .ebsd-card{animation:none}
`

export function addStyles(doc: Document): void {
  if (doc.getElementById('ebsd-css')) return
  const s = doc.createElement('style')
  s.id = 'ebsd-css'
  s.textContent = CSS
  doc.head.append(s)
}

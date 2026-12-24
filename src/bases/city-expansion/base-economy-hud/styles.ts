// The economy HUD's own CSS (prefix ebeh-), put into the page once. Only the city badge can be pressed, and only when the
// host wants it to be; every other touch goes through to the walk.
const CSS = `
.ebeh-root{position:fixed;inset:0;z-index:5;pointer-events:none;overflow:hidden;color:#f3e6c8;font-family:"Avenir Next","Segoe UI",sans-serif;
  user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}
.ebeh-root *{box-sizing:border-box}
.ebeh-root[hidden],.ebeh-root [hidden]{display:none!important}
.ebeh-strip{position:absolute;left:max(8px,env(safe-area-inset-left));right:max(8px,env(safe-area-inset-right));
  top:calc(max(8px,env(safe-area-inset-top)) + var(--ebeh-top,0px));display:flex;justify-content:center;gap:5px}
.ebeh-root .ebeh-city,.ebeh-pill{position:relative;display:flex;align-items:center;gap:5px;height:32px;min-width:0;margin:0;padding:0 10px 0 7px;
  border:1px solid rgba(243,230,200,.2);border-radius:16px;background:rgba(20,17,14,.8);color:inherit;font:inherit;white-space:nowrap}
.ebeh-pill svg{flex:none;width:18px;height:18px;color:var(--c)}
.ebeh-value{min-width:2.1em;font-size:14px;font-weight:650;line-height:18px;font-variant-numeric:tabular-nums}
.ebeh-fill{position:absolute;left:14px;right:14px;bottom:2px;height:2px;border-radius:1px;background:rgba(243,230,200,.16);overflow:hidden}
.ebeh-fill i{display:block;height:100%;background:var(--c);transform:scaleX(var(--fill,0));transform-origin:0 50%;transition:transform .5s ease-out}
.ebeh-pill.full{border-color:#ffb454}
.ebeh-pill.full .ebeh-value{color:#ffc677}
.ebeh-root .ebeh-city{gap:7px;padding:0 12px 0 4px;text-align:left}
.ebeh-crest{position:relative;flex:none;width:26px;height:26px;color:var(--ebeh-accent)}
.ebeh-crest svg{display:block;width:100%;height:100%}
.ebeh-crest b{position:absolute;inset:0;display:grid;place-items:center;padding-top:1px;color:#fff;font-size:13px;font-weight:750;line-height:1;text-shadow:0 1px 2px #000}
.ebeh-name{display:block;font-size:12px;font-weight:650;line-height:15px}
.ebeh-pips{display:flex;gap:3px;margin-top:2px}
.ebeh-pips i{width:11px;height:3px;border-radius:2px;background:rgba(243,230,200,.24)}
.ebeh-pips i.on{background:var(--ebeh-accent)}
.ebeh-root button.ebeh-city{pointer-events:auto;cursor:pointer;touch-action:manipulation}
.ebeh-root button.ebeh-city::before{content:"";position:absolute;inset:-7px 0}
.ebeh-root button.ebeh-city:hover{border-color:#f3e6c8}
.ebeh-root button.ebeh-city:focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebeh-floats{position:absolute;inset:0}
.ebeh-float{position:absolute;left:0;top:0;display:flex;align-items:center;gap:3px;font-size:17px;font-weight:750;line-height:20px;white-space:nowrap;font-variant-numeric:tabular-nums;
  text-shadow:0 0 3px #000,0 1px 3px #000,0 0 8px rgba(0,0,0,.6);will-change:transform,opacity}
.ebeh-float svg{width:17px;height:17px;color:var(--c);filter:drop-shadow(0 1px 2px #000)}
.ebeh-float.gain{color:#b6f2a4}
.ebeh-float.spend{color:#ffb39c}
.ebeh-why{position:absolute;left:0;top:0;padding:3px 11px;border-radius:12px;background:rgba(20,17,14,.72);font-size:13px;font-weight:600;line-height:17px;white-space:nowrap;
  max-width:calc(100vw - 24px);overflow:hidden;text-overflow:ellipsis}
.ebeh-said{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
@media (min-width:1000px) and (min-height:600px){
  .ebeh-strip{gap:7px}
  .ebeh-root .ebeh-city,.ebeh-pill{height:38px;border-radius:19px}
  .ebeh-pill{padding:0 14px 0 10px;gap:7px}
  .ebeh-pill svg{width:21px;height:21px}
  .ebeh-value{font-size:16px;line-height:20px}
  .ebeh-crest{width:31px;height:31px}
  .ebeh-crest b{font-size:15px}
  .ebeh-name{font-size:13px;line-height:16px}
  .ebeh-pips i{width:14px}
  .ebeh-float{font-size:21px;line-height:24px}
  .ebeh-float svg{width:21px;height:21px}
}
@media (max-width:520px){
  .ebeh-strip{gap:4px}
  .ebeh-root .ebeh-city{padding:0 3px;gap:0}
  .ebeh-words{display:none}
  .ebeh-pill{padding:0 8px 0 5px;gap:3px}
}
@media (max-width:360px){
  .ebeh-strip{gap:3px}
  .ebeh-pill{padding:0 6px 0 4px;gap:2px}
  .ebeh-pill svg{width:15px;height:15px}
  .ebeh-value{font-size:13px;min-width:0}
}
.ebeh-still .ebeh-fill i{transition:none}
`

export function addStyles(doc: Document): void {
  if (doc.getElementById('ebeh-css')) return
  const s = doc.createElement('style')
  s.id = 'ebeh-css'
  s.textContent = CSS
  doc.head.append(s)
}

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  e.className = cls
  return e
}

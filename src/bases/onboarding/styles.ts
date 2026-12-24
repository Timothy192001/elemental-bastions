// The guide's look (prefix ebgd-): the hint at the top, the marker, and the practice siege over everything.
export const CSS = `
.ebgd-root{position:fixed;inset:0;z-index:20;pointer-events:none;color:#f3e6c8;font:500 14px/1.3 "Avenir Next","Segoe UI",sans-serif;
  user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}
.ebgd-root[hidden],.ebgd-root [hidden],.ebgd-play[hidden],.ebgd-play [hidden]{display:none!important}
.ebgd-root *,.ebgd-play *{box-sizing:border-box}
.ebgd-root button,.ebgd-play button{min-height:44px;margin:0;padding:0 14px;border:1px solid rgba(243,230,200,.4);border-radius:10px;background:rgba(20,17,14,.6);
  color:inherit;font:600 14px/1.1 "Avenir Next","Segoe UI",sans-serif;pointer-events:auto;cursor:pointer;touch-action:manipulation}
.ebgd-root button:focus-visible,.ebgd-play button:focus-visible{outline:2px solid #ffd76a;outline-offset:2px}
.ebgd-root .ebgd-main,.ebgd-play .ebgd-main{border-color:#e2b84a;background:#6b4f17}
.ebgd-hint{position:absolute;top:max(8px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:12px;
  width:max-content;max-width:min(620px,calc(100vw - 20px - env(safe-area-inset-left) - env(safe-area-inset-right)));padding:8px 8px 8px 14px;
  border:1px solid rgba(226,184,74,.55);border-radius:13px;background:rgba(20,17,14,.9)}
.ebgd-words{min-width:0}
.ebgd-words strong{display:block;font-size:16px;color:#ffe3a6}
.ebgd-words small{margin-left:8px;font-size:12px;font-weight:600;color:#cbbd9c;font-variant-numeric:tabular-nums}
.ebgd-words p{margin:1px 0 0;text-wrap:pretty}
.ebgd-hint.ebgd-ok{border-color:#86cc55;background:rgba(30,44,20,.92)}
.ebgd-hint.ebgd-ok strong::after{content:" \\2713";color:#a9e67c}
.ebgd-does{display:flex;flex:none;gap:6px}
.ebgd-root kbd,.ebgd-play kbd{display:inline-block;margin:0 1px;padding:1px 5px;border-radius:4px;background:#f4ead2;color:#1a140d;font:700 12px/1.25 "Avenir Next","Segoe UI",sans-serif}
.ebgd-does kbd{margin-left:6px;font-size:10px}
.ebgd-touch .ebgd-does kbd{display:none}
.ebgd-mark{position:absolute;left:0;top:0;width:0;height:0;will-change:transform}
.ebgd-pin{position:absolute;left:-19px;top:-19px;width:38px;height:38px}
.ebgd-pin svg{display:block;width:100%;height:100%;overflow:visible;filter:drop-shadow(0 1px 3px rgba(0,0,0,.7))}
.ebgd-mark:not(.ebgd-still) .ebgd-ring{animation:ebgd-ring 1.5s ease-out infinite;transform-origin:19px 19px}
.ebgd-far{position:absolute;left:-40px;width:80px;top:20px;text-align:center;font-weight:700;font-variant-numeric:tabular-nums;color:#ffe3a6;text-shadow:0 0 4px #000,0 1px 2px #000}
@keyframes ebgd-ring{0%{transform:scale(.7);opacity:1}100%{transform:scale(1.6);opacity:0}}

.ebgd-play{position:fixed;inset:0;z-index:40;box-sizing:border-box;display:flex;flex-direction:column;gap:clamp(6px,2vh,16px);overflow:auto;
  padding:max(10px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(10px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left));
  background:#14110e;color:#f3e6c8;font:400 clamp(14px,1.4vw,18px)/1.3 "Avenir Next","Segoe UI",sans-serif;
  user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;touch-action:manipulation}
.ebgd-play>*,.ebgd-play .ebgd-end{width:100%;max-width:1100px;margin:0 auto}
.ebgd-head{display:flex;flex:none;align-items:center;justify-content:space-between;gap:16px}
.ebgd-head h2{margin:0;font:600 clamp(20px,3.4vh,32px)/1.15 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebgd-play canvas{display:block;flex:1 1 0;min-height:120px;border-radius:12px;background:#2b2a20}
.ebgd-say{flex:none;min-height:2.6em;margin:0 auto;display:flex;align-items:center;text-wrap:pretty}
.ebgd-say.ebgd-no{color:#ffb39f}
.ebgd-orders{display:grid;flex:none;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
.ebgd-play .ebgd-orders button{min-height:54px;padding:0 6px;font-size:clamp(14px,1.5vw,18px)}
.ebgd-play .ebgd-orders button[data-look=next]{border-color:#ffd76a;background:#6b4f17;box-shadow:0 0 0 2px #ffd76a}
.ebgd-play:not(.ebgd-calm) .ebgd-orders button[data-look=next]{animation:ebgd-glow 1.2s ease-in-out infinite alternate}
.ebgd-play .ebgd-orders button[data-look=doing]{border-color:#ffd76a;color:#ffe3a6}
.ebgd-play .ebgd-orders button[data-look=done]{border-color:#86cc55;color:#c9eeb0}
.ebgd-orders button[data-look=done]::after{content:" \\2713"}
.ebgd-play .ebgd-end{flex:none;min-height:54px;font-size:18px}
@keyframes ebgd-glow{to{box-shadow:0 0 0 5px rgba(255,215,106,.45)}}
@media (orientation:portrait) and (max-width:700px){
  .ebgd-hint{flex-direction:column;align-items:stretch;gap:6px;width:calc(100vw - 20px)}
  .ebgd-does{justify-content:flex-end}
  .ebgd-orders{grid-template-columns:repeat(2,minmax(0,1fr))}
  .ebgd-play canvas{flex:0 1 300px}
}
@media (prefers-reduced-motion:reduce){.ebgd-ring,.ebgd-orders button{animation:none!important}}
`

export function addStyles(): void {
  if (document.getElementById('ebgd-css')) return
  const s = document.createElement('style')
  s.id = 'ebgd-css'
  s.textContent = CSS
  document.head.append(s)
}

export function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}

export function makeButton(cls: string, text: string, onClick: () => void): HTMLButtonElement {
  const b = make('button', cls, text)
  b.type = 'button'
  b.addEventListener('click', onClick)
  return b
}

/** The same rule as style.css `#touch`: whoever sees the on-screen buttons is told of them. */
export const isTouch = (): boolean => window.matchMedia('(pointer: coarse), (max-width: 760px)').matches

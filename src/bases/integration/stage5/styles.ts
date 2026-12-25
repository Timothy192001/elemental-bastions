// Stage 5's own CSS (prefix ebso-): the list of bases, the visit's screen, who is here, and the cards over it.
const CSS = `
.ebso-list,.ebso-people{position:fixed;inset:0;z-index:40;box-sizing:border-box;display:flex;flex-direction:column;gap:10px;background:#14110e;color:#f3e6c8;
  font:400 15px/1.35 "Avenir Next","Segoe UI",sans-serif;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;
  padding:max(12px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(12px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left))}
.ebso-list *,.ebso-people *{box-sizing:border-box}
.ebso-head,.ebso-body{width:100%;max-width:1040px;margin:0 auto}
.ebso-head{display:flex;align-items:center;gap:8px}
.ebso-head h2{flex:1;min-width:0;margin:0;font:600 clamp(20px,3.6vh,30px)/1.15 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebso-body{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,38fr) minmax(0,62fr);gap:18px}
.ebso-col{min-height:0;overflow:auto;overscroll-behavior:contain;touch-action:pan-y}
.ebso-col h3{margin:0 0 8px;font:600 17px/1.2 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;color:#e8c36a}
.ebso-col h3:not(:first-child){margin-top:16px}
.ebso-col p{margin:0 0 10px;color:#d3c7ac}
.ebso-btn{min-width:44px;min-height:44px;padding:4px 14px;border:1px solid rgba(243,230,200,.4);border-radius:10px;background:rgba(20,17,14,.72);color:inherit;
  font:600 15px/1.15 "Avenir Next","Segoe UI",sans-serif;cursor:pointer;touch-action:manipulation}
.ebso-btn:hover{border-color:#f3e6c8}.ebso-btn:focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebso-btn:disabled{opacity:.5;cursor:default}
.ebso-btn.go{border:0;background:#e8c36a;color:#14110e}
.ebso-btn[aria-pressed=true]{border-color:#e8c36a;background:rgba(232,195,106,.2)}
.ebso-own{display:flex;flex-wrap:wrap;gap:8px}
.ebso-row{display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid rgba(243,230,200,.14)}
.ebso-row svg{flex:none}
.ebso-who{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ebso-who b{display:block;overflow:hidden;text-overflow:ellipsis;font-size:16px}.ebso-who span{color:#d3c7ac}
.ebso-people{left:auto;width:min(430px,100vw);border-left:1px solid rgba(243,230,200,.2);background:rgba(20,17,14,.96)}
.ebso-people .ebso-col{flex:1}
.ebso-links{display:flex;gap:22px;pointer-events:auto}
.ebso-root{position:fixed;inset:0;z-index:38;overflow:hidden;background:#14110e;color:#f3e6c8;font:400 14px/1.35 "Avenir Next","Segoe UI",sans-serif;
  touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}
.ebso-root>canvas{position:absolute;inset:0;width:100%;height:100%;display:block;outline:none;touch-action:none}
.ebso-bar{position:absolute;z-index:20;top:max(10px,env(safe-area-inset-top));right:max(12px,env(safe-area-inset-right));display:flex;gap:8px}
.ebso-bar[hidden],.ebso-cards[hidden]{display:none}
.ebso-root:has(.ebso-bar:not([hidden])) .ebvi-bar{max-width:calc(100% - 270px - env(safe-area-inset-left,0px) - env(safe-area-inset-right,0px))}
.ebso-hint{position:absolute;z-index:19;left:50%;bottom:calc(84px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);width:max-content;max-width:70%;margin:0;padding:6px 14px;border-radius:14px;background:rgba(14,12,10,.62);text-align:center;pointer-events:none;transition:opacity .6s}
.ebso-hint.gone{opacity:0}
.ebso-veil{position:absolute;inset:0;z-index:10;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;background:#14110e;transition:opacity .45s;pointer-events:none}
.ebso-veil.gone{opacity:0}
.ebso-veil b{font:600 clamp(24px,5vh,40px)/1.1 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebso-veil i{display:block;width:min(280px,60vw);height:3px;border-radius:2px;background:rgba(243,230,200,.2);overflow:hidden}
.ebso-veil i::after{content:"";display:block;height:100%;background:#e8c36a;transform:scaleX(var(--done,0));transform-origin:0 50%;transition:transform .2s}
.ebso-veil p{margin:0;color:#d3c7ac}
.ebso-cards{position:fixed;z-index:39;top:calc(max(10px,env(safe-area-inset-top)) + 62px);left:50%;transform:translateX(-50%);display:flex;flex-direction:column;gap:8px;width:min(440px,calc(100vw - 24px))}
.ebso-card{display:flex;align-items:center;gap:8px;box-sizing:border-box;padding:8px 8px 8px 14px;border:1px solid rgba(232,195,106,.6);border-radius:12px;background:rgba(20,17,14,.94);color:#f3e6c8;font:400 15px/1.3 "Avenir Next","Segoe UI",sans-serif}
.ebso-card p{flex:1;min-width:0;margin:0;overflow-wrap:anywhere}
.ebso-note{position:fixed;z-index:60;left:50%;bottom:calc(max(12px,env(safe-area-inset-bottom)) + 64px);transform:translateX(-50%);box-sizing:border-box;width:max-content;max-width:min(520px,calc(100vw - 24px));margin:0;padding:9px 16px;
  border:1px solid rgba(232,195,106,.6);border-radius:12px;background:rgba(18,15,12,.94);color:#f3e6c8;font:600 14px/1.35 "Avenir Next","Segoe UI",sans-serif;text-align:center;pointer-events:none}
@media (max-width:640px){.ebso-body{grid-template-columns:minmax(0,1fr);overflow:auto}.ebso-body .ebso-col{overflow:visible}}
@media (prefers-reduced-motion:reduce){.ebso-hint,.ebso-veil,.ebso-veil i::after{transition:none}}
`

export function addStyles(): void {
  if (document.getElementById('ebso-css')) return
  const s = document.createElement('style')
  s.id = 'ebso-css'
  s.textContent = CSS
  document.head.append(s)
}

export function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}

export function button(text: string, act: () => void, cls = ''): HTMLButtonElement {
  const b = make('button', `ebso-btn ${cls}`.trim(), text)
  b.type = 'button'
  b.addEventListener('click', act)
  return b
}

let noteTimer = 0
/** One line for the player, for a few seconds. */
export function note(text: string): void {
  addStyles()
  const p = document.querySelector<HTMLElement>('.ebso-note') ?? make('p', 'ebso-note')
  p.setAttribute('role', 'status')
  p.textContent = text
  document.body.append(p)
  clearTimeout(noteTimer)
  noteTimer = window.setTimeout(() => p.remove(), 5000)
}

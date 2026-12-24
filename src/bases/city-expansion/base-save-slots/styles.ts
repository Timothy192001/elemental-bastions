// The base slots screen's own CSS (prefix ebsl-), put into the page once.
import { FACTION_COLORS, type FactionId } from '../../core/index.ts'

const hex = (f: FactionId): string => `#${FACTION_COLORS[f].accent.toString(16).padStart(6, '0')}`

/** Each faction's light colour: it has to read on a dark ground. */
export const FACTION_CSS: Readonly<Record<FactionId, string>> = {
  stone: hex('stone'), tide: hex('tide'), flame: hex('flame'), gale: hex('gale'),
}

const SERIF = '"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif'
const SANS = '"Avenir Next","Segoe UI",sans-serif'

const CSS = `
.ebsl-root{position:fixed;inset:0;z-index:40;box-sizing:border-box;display:flex;flex-direction:column;gap:clamp(8px,2vh,18px);overflow:auto;overscroll-behavior:contain;touch-action:pan-y;outline:0;
  padding:max(12px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(12px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left));
  color:#f3e6c8;font:15px/1.35 ${SANS};user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;background:#14110e}
.ebsl-root *{box-sizing:border-box}
.ebsl-root[hidden]{display:none}
.ebsl-head,.ebsl-body{width:100%;max-width:1080px;margin:0 auto}
.ebsl-head{display:flex;align-items:center;gap:16px;flex:none}
.ebsl-head h2{margin:0;font:600 clamp(20px,3.4vh,32px)/1.15 ${SERIF}}
.ebsl-count{color:#d3c7ac;font-variant-numeric:tabular-nums}
.ebsl-root button{min-height:44px;padding:6px 14px;border-radius:10px;border:1px solid rgba(243,230,200,.35);background:transparent;color:inherit;font:600 15px/1.15 ${SANS};cursor:pointer;touch-action:manipulation}
.ebsl-root button:disabled{opacity:.4;cursor:default}
.ebsl-root button:focus-visible,.ebsl-root input:focus-visible,.ebsl-root textarea:focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
@media (hover:hover){.ebsl-root button:hover:not(:disabled){border-color:#f3e6c8}}
.ebsl-body{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:16px clamp(16px,3vw,36px)}
.ebsl-left{min-height:0;overflow:auto;padding:3px;touch-action:pan-y}
.ebsl-tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:10px;margin:0;padding:0;list-style:none}
.ebsl-root .ebsl-tile{display:flex;flex-direction:column;gap:2px;width:100%;height:100%;padding:8px;text-align:left}
.ebsl-tile svg{display:block;width:100%;height:clamp(64px,15vh,110px);margin-bottom:4px}
.ebsl-tile b{overflow-wrap:anywhere}
.ebsl-tile span{font-size:13px;font-weight:400;color:#d3c7ac}
.ebsl-root .ebsl-tile[aria-pressed=true]{border-color:var(--c);background:color-mix(in srgb,var(--c) 14%,transparent);box-shadow:inset 0 0 0 1px var(--c)}
.ebsl-more{display:flex;flex-wrap:wrap;gap:10px;margin-top:12px}
.ebsl-more button{flex:1 1 130px}
.ebsl-side{min-height:0;overflow:auto;padding:3px;touch-action:pan-y;display:flex;flex-direction:column;gap:12px}
.ebsl-side h3{margin:0;font:600 clamp(20px,3vh,26px)/1.2 ${SERIF};overflow-wrap:anywhere}
.ebsl-side p{margin:0;color:#d3c7ac;overflow-wrap:anywhere}
.ebsl-side form{display:flex;flex-direction:column;gap:12px;margin:0}
.ebsl-side label{display:flex;flex-direction:column;gap:6px;color:#d3c7ac}
.ebsl-side svg{display:block;width:100%;height:clamp(120px,34vh,300px);flex:none}
.ebsl-row{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
.ebsl-row button{padding:6px 4px}
.ebsl-root .ebsl-faction[aria-pressed=true]{border-color:var(--c);color:var(--c);box-shadow:inset 0 0 0 1px var(--c)}
.ebsl-root .ebsl-main{border-color:var(--c);background:var(--c);color:#14110e}
.ebsl-root .ebsl-main:disabled{background:transparent;color:var(--c);opacity:1}
.ebsl-root .ebsl-danger{border-color:#ff8a72;color:#ffb3a2}
.ebsl-root input,.ebsl-root textarea{width:100%;padding:10px;border-radius:10px;border:1px solid rgba(243,230,200,.35);background:#1f1a15;color:#f3e6c8;user-select:text;-webkit-user-select:text}
.ebsl-root input{min-height:44px;font:16px/1.2 ${SANS}}
.ebsl-root textarea{display:block;height:clamp(96px,34vh,320px);resize:none;font:16px/1.35 ui-monospace,Menlo,Consolas,monospace;touch-action:pan-y}
.ebsl-msg{flex:1;min-width:0;margin:0;overflow-wrap:anywhere}
.ebsl-msg[data-bad=true]{color:#ffb3a2}
@media (max-height:480px){.ebsl-side svg{height:clamp(90px,26vh,130px)}.ebsl-side{gap:8px}.ebsl-root .ebsl-row button{font-size:13px}}
@media (max-width:760px){.ebsl-body{grid-template-columns:minmax(0,1fr) minmax(0,1.1fr)}.ebsl-row{gap:6px}.ebsl-root .ebsl-row button{padding:6px 2px}}
@media (max-width:640px){
  .ebsl-body{display:flex;flex-direction:column}
  .ebsl-left,.ebsl-side{overflow:visible;min-height:auto}
  .ebsl-row{grid-template-columns:repeat(2,minmax(0,1fr))}
  .ebsl-side{order:-1}
  .ebsl-side svg{height:min(26vh,220px)}
  .ebsl-head{flex-wrap:wrap;gap:4px 16px}
  .ebsl-head h2{margin-right:auto}
  .ebsl-msg{order:1;flex:1 0 100%;min-height:1.35em}
}
`

export function addStyles(doc: Document): void {
  if (doc.getElementById('ebsl-css')) return
  const s = doc.createElement('style')
  s.id = 'ebsl-css'
  s.textContent = CSS
  doc.head.append(s)
}

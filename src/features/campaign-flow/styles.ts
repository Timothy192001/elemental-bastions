// Campaign Flow's look (prefix ebcf-): the engines' line in the siege HUD, the summary, and the Towers button on the map.
/** The catapults a plan can have: `PLAN.train.most`. */
const CATAPULTS = [1, 2, 3].map((i) => `catapult-${i}`)
const tower = (rule: (id: string) => string): string => CATAPULTS.map(rule).join(',')

export const CSS = `
.ebcf-engines{display:flex;flex-wrap:wrap;gap:4px;max-width:266px;margin:0;padding:0;list-style:none;pointer-events:none;color:#f3e6c8;font:500 11px/1.15 "Avenir Next","Segoe UI",sans-serif}
.ebcf-engines li{padding:3px 7px 3px 6px;border-left:3px solid var(--c);border-radius:6px;background:rgba(20,17,14,.8);font-variant-numeric:tabular-nums;white-space:nowrap}
.ebcf-engines b{margin-right:4px;font-weight:700}
.ebcf-engines [data-role=ram]{--c:#e2b84a}.ebcf-engines [data-role=catapult]{--c:#ff9c6a}.ebcf-engines [data-role=tower]{--c:#8fd6a5}
.ebcf-engines [data-state=no-crew]{--c:#ff8d7a;color:#ffb4a4}
.ebcf-engines [data-state=done]{color:#b9ad93}
.ebcf-engines.ebcf-alone{position:absolute;left:max(10px,env(safe-area-inset-left));top:44%}

.ebcf-root{position:fixed;inset:0;z-index:50;box-sizing:border-box;display:flex;overflow:auto;overscroll-behavior:contain;
  padding:max(8px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left));
  background:rgba(12,10,8,.66);color:#f3e6c8;font:500 14px/1.3 "Avenir Next","Segoe UI",sans-serif;opacity:1;transition:opacity .25s;-webkit-tap-highlight-color:transparent}
.ebcf-root *{box-sizing:border-box}
.ebcf-card{width:100%;max-width:620px;margin:auto;padding:16px 20px;border:1px solid rgba(226,184,74,.5);border-top:4px solid var(--c);border-radius:14px;background:#1b1713;animation:ebcf-in .3s ease-out}
.ebcf-root[data-won]{--c:#e2b84a}.ebcf-root{--c:#a5503f}
.ebcf-card h2{margin:0;font:600 clamp(22px,3.4vw,32px)/1.1 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;text-wrap:balance}
.ebcf-card p{margin:4px 0 0;color:#d9cba9}
.ebcf-stars{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:12px 0 0;padding:0;list-style:none}
.ebcf-stars li{display:flex;align-items:center;gap:6px;color:#a99c80;font-size:12px;line-height:1.2}
.ebcf-stars svg{flex:none;width:24px;height:24px;fill:none;stroke:#7c705a;stroke-width:1.5}
.ebcf-stars [data-held]{color:#f3e6c8}.ebcf-stars [data-held] svg{fill:#e2b84a;stroke:#e2b84a}
.ebcf-stars [data-fresh] svg{animation:ebcf-star .45s .25s ease-out backwards}
.ebcf-stars small{display:block;color:#ffd76a;font-size:11px;font-weight:700}
.ebcf-gains{display:flex;flex-wrap:wrap;gap:4px 16px;margin:12px 0 0;padding:0;list-style:none;color:#ffd76a;font-size:18px;font-weight:700;font-variant-numeric:tabular-nums}
.ebcf-gains [data-loss]{color:#ff9c8a}
.ebcf-facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:6px 14px;margin:12px 0 0}
.ebcf-facts dt{color:#b9ad93;font-size:12px}.ebcf-facts dd{margin:0;font-weight:600;font-variant-numeric:tabular-nums}
.ebcf-acts{display:flex;gap:8px;margin-top:14px}
.ebcf-acts button{min-height:46px;padding:0 16px;border:1px solid rgba(226,184,74,.45);border-radius:10px;background:#221c15;color:inherit;font:600 15px/1.1 "Avenir Next","Segoe UI",sans-serif;cursor:pointer;touch-action:manipulation}
.ebcf-acts .ebcf-home{flex:1;border-color:#e2b84a;background:#e2b84a;color:#14110e;font-weight:700;font-variant-numeric:tabular-nums}
.ebcf-acts button:hover:enabled{filter:brightness(1.12)}
.ebcf-acts button:focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebcf-acts button:disabled{opacity:.7;cursor:default}
@keyframes ebcf-in{from{opacity:0;transform:translateY(10px)}}
@keyframes ebcf-star{from{opacity:0;transform:scale(1.8)}}
.ebcf-still *{animation:none!important}
@media (max-height:480px){
  .ebcf-card{padding:10px 16px}
  .ebcf-card h2{font-size:22px}
  .ebcf-stars,.ebcf-gains,.ebcf-facts,.ebcf-acts{margin-top:8px}
  .ebcf-gains{font-size:16px}
}
@media (max-width:520px){.ebcf-stars{grid-template-columns:1fr}.ebcf-acts{flex-direction:column}.ebcf-acts .ebcf-home{flex:none}}

.ebap-root .ebcf-towers[aria-pressed=true]{border-color:#8fd6a5;background:#1d3a2a;box-shadow:none}
@media (max-width:600px){.ebap-root .ebap-head{flex-wrap:wrap}.ebap-root .ebap-head h2{flex-basis:100%}}
${tower((id) => `.ebap-root[data-ebcf-towers~=${id}] .ebap-chip[data-key=${id}]`)}{--c:#8fd6a5!important}
${tower((id) => `.ebap-root[data-ebcf-towers~=${id}] .ebap-chip[data-key=${id}] span`)}{font-size:0}
${tower((id) => `.ebap-root[data-ebcf-towers~=${id}] .ebap-chip[data-key=${id}] span::after`)}{content:"Tower";font-size:11px}
`

export function addStyles(): () => void {
  const s = document.createElement('style')
  s.id = 'ebcf-css'
  s.textContent = CSS
  document.head.append(s)
  return () => s.remove()
}

// `ebdw-`: the card at the end of a duel, and the two short signs over the foe. The signs take no touch.
const CSS = `
body.ebdw-on #end{visibility:hidden}
.ebdw{position:fixed;inset:0;z-index:17;display:grid;place-items:center;overflow:auto;overscroll-behavior:contain;box-sizing:border-box;font:500 14px/1.35 system-ui,-apple-system,sans-serif;color:#f3e6c8;
  background:radial-gradient(ellipse at center,rgba(20,16,12,.5),rgba(8,7,6,.84));--tone:#f1ce88;
  padding:max(10px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) max(10px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left))}
.ebdw[data-result=loss]{--tone:#ff8a75}
.ebdw *{box-sizing:border-box}
.ebdw-card{width:min(560px,100%);padding:20px 22px;border-radius:16px;border:1px solid color-mix(in srgb,var(--tone) 55%,transparent);border-top:4px solid var(--tone);background:rgba(20,16,12,.97);box-shadow:0 18px 60px rgba(0,0,0,.55);animation:ebdw-in .32s ease-out}
.ebdw h2{margin:0;font:600 40px/1 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;color:var(--tone)}
.ebdw p{margin:0}
.ebdw-line{margin-top:6px!important;font-size:15px}
.ebdw-tip{margin-top:4px!important;color:#d8c9a6}
.ebdw-rounds{display:flex;flex-wrap:wrap;gap:6px;margin:14px 0 0;padding:0;list-style:none}
.ebdw-rounds li{display:flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;background:rgba(243,230,200,.08);font-size:13px;font-weight:600}
.ebdw-rounds .won{color:#a9e3a3}.ebdw-rounds .lost{color:#ff9c8a}.ebdw-rounds .draw{color:#d8c9a6}
.ebdw dl{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:14px 0 0}
.ebdw dl div{min-width:0;padding:8px 10px;border-radius:10px;background:rgba(243,230,200,.07)}
.ebdw dt{color:#d8c9a6;font-size:12px;line-height:1.2}
.ebdw dd{margin:3px 0 0;font-size:21px;line-height:1.1;font-weight:650;font-variant-numeric:tabular-nums}
.ebdw-pay{margin-top:12px!important;color:#ffe4af;font-weight:600}
.ebdw-row{display:flex;gap:8px;margin-top:16px}
.ebdw button{flex:1 1 0;min-width:0;min-height:48px;margin:0;padding:8px 12px;border:1px solid rgba(243,230,200,.28);border-radius:10px;background:#302a22;color:#f3e6c8;font:600 15px/1.15 system-ui,-apple-system,sans-serif;cursor:pointer}
.ebdw button.ebdw-first{flex-grow:1.3;border-color:#ffe2a9;background:#f1ce88;color:#21180c}
.ebdw button:focus-visible{outline:2px solid #fff;outline-offset:2px}
.ebdw button.ebdw-more{flex:0 1 auto;background:none;border-color:transparent;color:#d8c9a6;text-decoration:underline;text-underline-offset:3px}
@media (max-height:480px){.ebdw-card{width:min(640px,100%);padding:12px 18px}.ebdw h2{font-size:30px}.ebdw-line{margin-top:3px!important}.ebdw-rounds,.ebdw dl{margin-top:9px}.ebdw dl div{padding:6px 10px}.ebdw dd{font-size:18px}.ebdw-pay{margin-top:8px!important}.ebdw-row{margin-top:10px}.ebdw button{min-height:44px}}
@media (max-width:480px){.ebdw-card{padding:18px 16px}.ebdw dl{grid-template-columns:1fr 1fr}.ebdw-row{flex-wrap:wrap}.ebdw button.ebdw-first{flex-basis:100%}}
@keyframes ebdw-in{from{opacity:0;transform:translateY(12px)}}
.ebdw-still .ebdw-card{animation:none}
@media (prefers-reduced-motion:reduce){.ebdw-card{animation:none}}
.ebdw-sign{position:absolute;left:0;top:0;z-index:5;width:76px;margin-left:-38px;text-align:center;pointer-events:none;visibility:hidden;font:800 13px/1.1 system-ui,-apple-system,sans-serif;letter-spacing:.08em;color:#ffe08f;text-shadow:0 1px 3px #000,0 0 6px #000;will-change:transform}
.ebdw-sign.on{visibility:visible}
.ebdw-sign i{display:block;height:5px;margin-top:3px;border-radius:3px;background:#ffd25a;box-shadow:0 0 0 1px rgba(10,8,12,.8);transform-origin:0 50%}
.ebdw-sign.guard{color:#cfe6f5}
`

/** Puts the rules on the page; what comes back takes them off. */
export function addStyles(): () => void {
  const style = document.createElement('style')
  style.textContent = CSS
  document.head.append(style)
  return () => style.remove()
}

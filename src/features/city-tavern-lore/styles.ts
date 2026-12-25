// The reading sheet's CSS, prefix `eblr-`. Upright it rises from the bottom, sideways and on a computer it stands on the
// right, and the board stays in the picture beside it.
const CSS = `
.eblr-layer{position:absolute;outline:none;inset:0;z-index:4;touch-action:none;color:#f3e6c8;font:400 14px/1.3 "Avenir Next","Segoe UI",sans-serif}
.eblr-layer *{box-sizing:border-box}
/* at the board nothing of the walk is in the picture */
.eblr-on>:not(canvas):not(.eblr-layer){visibility:hidden!important}
.eblr-sheet{position:absolute;display:flex;flex-direction:column;gap:8px;top:max(10px,env(safe-area-inset-top));bottom:max(10px,env(safe-area-inset-bottom));right:max(10px,env(safe-area-inset-right));
  width:min(480px,54vw);height:fit-content;max-height:calc(100% - 20px - env(safe-area-inset-top,0px) - env(safe-area-inset-bottom,0px));margin:auto 0;padding:10px 12px;border:1px solid color-mix(in srgb,var(--c) 60%,transparent);border-radius:14px;background:rgba(20,17,14,.94);box-shadow:0 10px 40px rgba(0,0,0,.45)}
.eblr-sheet button{min-width:44px;min-height:44px;border:1px solid rgba(243,230,200,.3);border-radius:10px;background:rgba(255,244,220,.05);color:#f3e6c8;font:600 14px/1.15 "Avenir Next","Segoe UI",sans-serif;cursor:pointer;
  touch-action:manipulation;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
.eblr-sheet button:hover{border-color:#f3e6c8}
.eblr-sheet :focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.eblr-sheet header{display:flex;align-items:center;gap:8px}
.eblr-sheet h2{flex:1;min-width:0;margin:0;font:600 20px/1.1 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.eblr-sheet h2 small{display:block;margin-top:3px;font:400 12.5px/1.2 "Avenir Next","Segoe UI",sans-serif;color:#cfc1a0}
.eblr-coins{display:flex;align-items:center;gap:6px;font-weight:700;white-space:nowrap;font-variant-numeric:tabular-nums}
.eblr-coins::before{content:"";width:14px;height:14px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#ffe9a8,#d99a26 70%);box-shadow:inset 0 0 0 1.5px #a86f12}
.eblr-sheet header button{padding:4px 14px}
.eblr-tabs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}
.eblr-tabs button{display:flex;align-items:center;justify-content:center;gap:6px;padding:4px;text-align:left}
.eblr-tabs svg{flex:none;width:22px;height:22px;fill:var(--c)}
.eblr-tabs small{display:block;margin-top:2px;font-weight:400;font-size:11.5px;color:#cfc1a0;white-space:nowrap}
.eblr-tabs button[aria-pressed=true]{border-color:var(--c);background:color-mix(in srgb,var(--c) 20%,transparent)}
.eblr-page{flex:0 1 206px;min-height:0;padding:12px 16px;border-radius:8px;background:#efe1bd;color:#33261a;overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;scrollbar-width:thin;user-select:text;-webkit-user-select:text}
.eblr-page span{font-size:12px;color:#6d5638}
.eblr-page h3{margin:2px 0 6px;font:700 19px/1.15 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;text-wrap:balance}
.eblr-page p{margin:0;font:400 16px/1.45 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;text-wrap:pretty}
.eblr-foot{display:flex;align-items:center;gap:6px;min-height:44px}
.eblr-sheet .eblr-turn{flex:none;font-size:24px;line-height:1}
.eblr-said{flex:1;min-width:0;margin:0 4px;font-size:13px;line-height:1.2;color:#f1ce88;text-wrap:pretty}
.eblr-said.bad{color:#ffb39a}
.eblr-sheet .eblr-main{flex:none;min-width:122px;padding:4px 12px;border-color:#ffe2a9;background:#f1ce88;color:#21180c}
.eblr-sheet .eblr-main[aria-disabled=true]{border-color:rgba(243,230,200,.3);background:none;color:#cfc1a0;cursor:default}
@media (max-width:560px),(orientation:portrait){
  .eblr-sheet{top:auto;left:max(8px,env(safe-area-inset-left));right:max(8px,env(safe-area-inset-right));bottom:max(8px,env(safe-area-inset-bottom));width:auto;max-width:560px;margin:0 auto}
  .eblr-page{flex-basis:246px}
}
@media (max-height:460px){
  .eblr-sheet{gap:6px;padding:7px 10px}
  .eblr-page{flex-basis:184px;padding:8px 14px}
  .eblr-page h3{margin:1px 0 4px;font-size:18px}
  .eblr-page p{font-size:15px;line-height:1.4}
}
@media (prefers-reduced-motion:no-preference){.eblr-sheet{animation:eblr-in .18s ease-out}}
@keyframes eblr-in{from{opacity:0;transform:translateY(12px)}}
`

/** Puts the styles on the page; what comes back takes them off. */
export function addStyles(): () => void {
  const s = document.createElement('style')
  s.id = 'eblr-css'
  s.textContent = CSS
  document.head.append(s)
  return () => s.remove()
}

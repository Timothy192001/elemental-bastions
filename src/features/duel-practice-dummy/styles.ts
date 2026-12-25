// The bout's CSS, prefix `ebpd-`. Sideways and on a computer the numbers stand along the top and the thumbs' buttons in the
// lower corners; upright the four elements lie along the bottom with the two blows above them. The dummy keeps the middle.
const T = 'env(safe-area-inset-top,0px)'
const R = 'env(safe-area-inset-right,0px)'
const B = 'env(safe-area-inset-bottom,0px)'
const L = 'env(safe-area-inset-left,0px)'

const CSS = `
.ebpd-layer{position:absolute;inset:0;z-index:4;outline:none;overflow:hidden;touch-action:none;cursor:default;color:#f3e6c8;font:400 14px/1.25 "Avenir Next","Segoe UI",sans-serif;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}
.ebpd-layer *{box-sizing:border-box}
.ebpd-layer [hidden]{display:none!important}
/* in a bout nothing of the walk is in the picture */
.ebpd-on>:not(canvas):not(.ebpd-layer){visibility:hidden!important}
.ebpd-layer button{position:relative;min-width:44px;min-height:44px;border:1px solid rgba(243,230,200,.35);border-radius:12px;background:rgba(20,17,14,.8);color:inherit;font:600 14px/1.1 "Avenir Next","Segoe UI",sans-serif;cursor:pointer;touch-action:none}
.ebpd-layer button:focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebpd-layer kbd{display:block;margin-top:3px;font:500 11px/1 "Avenir Next","Segoe UI",sans-serif;color:#cfc1a0}
.ebpd-leave{position:absolute!important;top:calc(10px + ${T});left:calc(10px + ${L});padding:4px 16px}
.ebpd-board{position:absolute;top:calc(10px + ${T});left:50%;width:344px;transform:translateX(-50%);display:grid;grid-template-columns:1.25fr 1fr 1fr;align-items:end;gap:0 6px;padding:6px 14px 9px;border:1px solid color-mix(in srgb,var(--c) 55%,transparent);border-radius:14px;background:rgba(20,17,14,.84);text-align:center;pointer-events:none}
.ebpd-board b{display:block;font:600 24px/1.1 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;font-variant-numeric:tabular-nums lining-nums}
.ebpd-board div:first-child b{font-size:32px;color:color-mix(in srgb,var(--c) 45%,#fff3d6)}
.ebpd-board i,.ebpd-best i{display:block;font:500 11.5px/1.2 "Avenir Next","Segoe UI",sans-serif;color:#cfc1a0}
.ebpd-time{grid-column:1/-1;display:flex;align-items:center;gap:8px;margin-top:5px;font:600 12px/1 "Avenir Next","Segoe UI",sans-serif;font-variant-numeric:tabular-nums}
.ebpd-time u{flex:1;height:5px;border-radius:3px;overflow:hidden;background:rgba(243,230,200,.2)}
.ebpd-time u::before{content:"";display:block;height:100%;border-radius:3px;background:color-mix(in srgb,var(--c) 70%,#fff3d6);transform:scaleX(var(--left,1));transform-origin:left}
.ebpd-time span{min-width:30px;text-align:right}
.ebpd-best{position:absolute;top:calc(10px + ${T});right:calc(10px + ${R});min-height:44px;display:grid;grid-template-columns:repeat(3,auto);gap:1px 13px;padding:5px 12px 6px;border-radius:12px;background:rgba(20,17,14,.78);text-align:center;pointer-events:none}
.ebpd-best h2{grid-column:1/-1;margin:0;font:600 12px/1.2 "Avenir Next","Segoe UI",sans-serif;color:#f1ce88}
.ebpd-best b{display:block;font:600 17px/1.1 "Avenir Next","Segoe UI",sans-serif;font-variant-numeric:tabular-nums}
.ebpd-best div.new b{color:#ffe08a;text-shadow:0 0 10px rgba(255,196,74,.8)}
.ebpd-tip{position:absolute;top:calc(103px + ${T});left:50%;transform:translateX(-50%);width:max-content;max-width:min(330px,calc(100% - 32px));margin:0;padding:5px 13px;border-radius:15px;background:rgba(20,17,14,.76);text-align:center;font-size:13.5px;text-wrap:balance;pointer-events:none}
.ebpd-tip:empty{display:none}
.ebpd-tip b{color:var(--w,#ffe08a);letter-spacing:.03em}
.ebpd-wraps{position:absolute;left:calc(12px + ${L});bottom:calc(12px + ${B});display:grid;grid-template-columns:repeat(2,82px);gap:8px}
.ebpd-layer .ebpd-wraps button{min-height:50px;padding:4px 2px;white-space:nowrap;border-color:color-mix(in srgb,var(--e) 55%,transparent)}
.ebpd-wraps button::before{content:"";display:inline-block;width:9px;height:9px;margin-right:6px;border-radius:50%;background:var(--e)}
.ebpd-layer .ebpd-wraps button[aria-checked=true]{border-color:#fff3d6;background:color-mix(in srgb,var(--e) 48%,#17130f);box-shadow:0 0 0 1px #fff3d6}
.ebpd-layer .ebpd-strike,.ebpd-layer .ebpd-burst{position:absolute;border-radius:50%;border-width:2px}
.ebpd-layer .ebpd-strike{right:calc(16px + ${R});bottom:calc(16px + ${B});width:102px;height:102px;border-color:#f3e6c8;font-size:18px}
.ebpd-layer .ebpd-burst{right:calc(130px + ${R});bottom:calc(16px + ${B});width:80px;height:80px;border-color:var(--w);font-size:15px;overflow:hidden}
.ebpd-burst::before{content:"";position:absolute;inset:0;background:rgba(243,230,200,.24);transform:scaleY(var(--cool,0));transform-origin:bottom}
.ebpd-burst.cool{color:#cfc1a0;border-color:rgba(243,230,200,.35)}
.ebpd-layer button.down{background:color-mix(in srgb,var(--w) 45%,#17130f)}
.ebpd-num{position:absolute;left:0;top:0;opacity:0;pointer-events:none;white-space:nowrap;font:700 21px/1 "Avenir Next","Segoe UI",sans-serif;font-variant-numeric:tabular-nums;text-shadow:0 1px 3px #000,0 0 8px rgba(0,0,0,.7);will-change:transform,opacity}
.ebpd-num.big{font-size:31px}
.ebpd-num.word{font-size:24px;letter-spacing:.06em}
@media (pointer:coarse){.ebpd-layer kbd{display:none}}
@media (max-width:760px) and (orientation:landscape){.ebpd-board{width:284px;padding-inline:8px}.ebpd-best{gap:1px 8px;padding-inline:8px}}
@media (max-width:560px),(orientation:portrait){
  .ebpd-board{top:calc(76px + ${T});width:min(400px,calc(100% - 20px))}
  .ebpd-tip{top:calc(169px + ${T})}
  .ebpd-wraps{left:calc(10px + ${L});right:calc(10px + ${R});grid-template-columns:repeat(4,1fr);gap:6px;max-width:460px;margin:0 auto}
  .ebpd-layer .ebpd-strike{bottom:calc(76px + ${B})}
  .ebpd-layer .ebpd-burst{bottom:calc(76px + ${B})}
}
`

/** Puts the styles on the page; what comes back takes them off. */
export function addStyles(): () => void {
  const s = document.createElement('style')
  s.id = 'ebpd-css'
  s.textContent = CSS
  document.head.append(s)
  return () => s.remove()
}

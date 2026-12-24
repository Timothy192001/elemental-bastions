// The loading screen's CSS (prefix `ebcl-`). Whatever moves here moves by transform or opacity only, so the browser
// can keep it going while the page is busy.

/** Seconds: the picture opens onto the city, the words go first, a tip stays. */
export const TIMES = { fade: 0.75, words: 0.25, full: 0.3, tip: 6 } as const

const CSS = `
.ebcl-root { position: fixed; inset: 0; z-index: 81; overflow: hidden; color: #f2e7d2; background: #0a0709; font: 15px/1.45 "Avenir Next", "Segoe UI", system-ui, sans-serif; pointer-events: all; touch-action: none; user-select: none; -webkit-user-select: none; }
.ebcl-scene { position: absolute; inset: 0; background: radial-gradient(60% 34% at 53% 56%, #a4502a 0%, rgba(110, 48, 40, .55) 45%, transparent 100%), linear-gradient(180deg, #0b0c18 0%, #1d1729 34%, #55292c 58%, #1a0f12 74%, #0a0709 100%); transition: transform ${TIMES.fade}s cubic-bezier(.4, 0, .7, 1); }
.ebcl-canvas { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; transition: opacity .25s ease; }
.ebcl-canvas.on { opacity: 1; }
.ebcl-shade { position: absolute; inset: 0; background: linear-gradient(180deg, rgba(10, 7, 9, 0) 46%, rgba(10, 7, 9, .55) 70%, rgba(10, 7, 9, .93) 100%); }
.ebcl-hud { position: absolute; left: max(24px, env(safe-area-inset-left)); right: max(24px, env(safe-area-inset-right)); bottom: max(34px, calc(env(safe-area-inset-bottom) + 14px)); display: flex; flex-direction: column; align-items: center; transition: opacity ${TIMES.words}s ease; }
.ebcl-title { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px 38px; margin: 0; filter: drop-shadow(0 5px 14px rgba(0, 0, 0, .6)); }
.ebcl-word { position: relative; display: block; height: clamp(44px, 7.2vw, 92px); }
.ebcl-word svg { display: block; height: 100%; width: auto; }
.ebcl-glint { position: absolute; inset: 0; overflow: hidden; -webkit-mask: var(--shape) 0 0 / 100% 100% no-repeat; mask: var(--shape) 0 0 / 100% 100% no-repeat; }
.ebcl-glint i { position: absolute; inset: 0 auto 0 0; width: 100%; background: linear-gradient(105deg, transparent 42%, rgba(255, 250, 232, .75) 50%, transparent 58%); transform: translateX(-100%); animation: ebcl-glint 6.5s ease-in-out infinite; }
.ebcl-word:nth-child(2) .ebcl-glint i { animation-delay: .35s; }
@keyframes ebcl-glint { 0%, 55% { transform: translateX(-100%); } 85%, 100% { transform: translateX(100%); } }
.ebcl-load { width: min(760px, 100%); margin-top: 24px; }
.ebcl-line { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; }
.ebcl-line p, .ebcl-tip { margin: 0; }
.ebcl-stage { font-weight: 600; }
.ebcl-pct { font-weight: 600; font-variant-numeric: tabular-nums; }
.ebcl-bar { position: relative; height: 10px; margin: 8px 0 14px; padding: 2px; box-sizing: border-box; background: rgba(8, 5, 6, .72); box-shadow: 0 0 0 1px rgba(226, 178, 108, .55); }
.ebcl-track { position: relative; height: 100%; overflow: hidden; }
.ebcl-fill { position: absolute; inset: 0; transform: translateX(-100%); transition: transform .5s cubic-bezier(.2, .7, .2, 1); background: linear-gradient(90deg, #7fae3f 0%, #38a7d8 34%, #d8ede6 62%, #ff8a34 88%, #ffd9a0 100%); overflow: hidden; }
.ebcl-fill i { position: absolute; inset: 0 auto 0 0; width: 200%; background: repeating-linear-gradient(100deg, transparent 0 26px, rgba(255, 255, 255, .42) 40px, transparent 58px 90px); animation: ebcl-run 1.5s linear infinite; }
@keyframes ebcl-run { from { transform: translateX(-90px); } to { transform: translateX(0); } }
.ebcl-head { position: absolute; inset: -9px 2px; transform: translateX(0); transition: transform .5s cubic-bezier(.2, .7, .2, 1); pointer-events: none; }
.ebcl-head i { position: absolute; left: -26px; top: 0; bottom: 0; width: 52px; background: radial-gradient(closest-side, rgba(255, 226, 170, .95), rgba(255, 140, 50, .42) 38%, transparent 72%); animation: ebcl-beat .9s ease-in-out infinite alternate; }
@keyframes ebcl-beat { from { opacity: .65; transform: scale(.9); } to { opacity: 1; transform: scale(1.12); } }
.ebcl-tip { min-height: 1.45em; text-align: center; text-wrap: balance; color: rgba(242, 231, 210, .86); transition: opacity .35s ease; }
.ebcl-tip.off { opacity: 0; }
.ebcl-root.ebcl-out { pointer-events: none; opacity: 0; transition: opacity ${TIMES.fade}s ease; }
.ebcl-out .ebcl-scene { transform: scale(1.09); }
.ebcl-out .ebcl-hud { opacity: 0; }
@media (max-height: 480px) {
  .ebcl-root { font-size: 13px; }
  .ebcl-hud { bottom: max(14px, env(safe-area-inset-bottom)); }
  .ebcl-word { height: 42px; }
  .ebcl-title { gap: 6px 24px; }
  .ebcl-load { margin-top: 12px; width: min(620px, 100%); }
  .ebcl-bar { margin: 5px 0 8px; }
}
@media (orientation: portrait) and (max-width: 700px) {
  .ebcl-title { flex-direction: column; align-items: center; }
  .ebcl-word { height: min(12.4vw, 62px); }
  .ebcl-tip { min-height: 2.9em; }
}
@media (prefers-reduced-motion: reduce) {
  .ebcl-glint, .ebcl-fill i { display: none; }
  .ebcl-head i { animation: none; }
  .ebcl-out .ebcl-scene { transform: none; }
}
`

export function addLoadingStyles(): void {
  if (document.getElementById('ebcl-style')) return
  const el = document.createElement('style')
  el.id = 'ebcl-style'
  el.textContent = CSS
  document.head.append(el)
}

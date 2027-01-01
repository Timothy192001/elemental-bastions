// The cinematics' CSS (prefix `eblc-`). What moves here moves by transform or opacity only, so the browser can keep it
// going while the page is busy.
import { GLIDE } from './progressBarEpic.ts'

/** Seconds: the picture opens onto the city, a tip stays, a tip changes. */
export const TIMES = { fade: 0.7, tip: 6, swap: 0.3 } as const

const CSS = `
.eblc-root { position: fixed; inset: 0; z-index: 81; overflow: hidden; contain: strict; color: #f4ead9; background: var(--ground); font: 15px/1.45 "Avenir Next", "Segoe UI", system-ui, sans-serif; touch-action: none; user-select: none; -webkit-user-select: none; }
.eblc-root p, .eblc-root h2 { margin: 0; }
.eblc-scene, .eblc-scene canvas, .eblc-shade { position: absolute; inset: 0; width: 100%; height: 100%; }
.eblc-root { background-image: radial-gradient(70% 30% at 50% 58%, var(--low), transparent), linear-gradient(180deg, var(--top) 0%, var(--mid) 42%, var(--ground) 74%); }
.eblc-scene { opacity: 0; transition: opacity .3s ease; }
.eblc-scene.on { opacity: 1; }
.eblc-shade { background: linear-gradient(180deg, transparent 50%, rgba(6, 5, 7, .62) 74%, rgba(6, 5, 7, .94) 100%); }
.eblc-hud { position: absolute; left: max(24px, env(safe-area-inset-left)); right: max(24px, env(safe-area-inset-right)); bottom: max(28px, calc(env(safe-area-inset-bottom) + 14px)); display: grid; justify-items: center; text-align: center; transition: opacity .25s ease; }
.eblc-kicker { color: var(--accent); font-weight: 600; text-shadow: 0 1px 8px rgba(0, 0, 0, .9); }
.eblc-root .eblc-title { font: 600 clamp(28px, 5.4vw, 60px)/1.08 "Cormorant Garamond", "Palatino Linotype", Palatino, Georgia, serif; color: #fff7ea; text-wrap: balance; text-shadow: 0 2px 4px rgba(0, 0, 0, .85), 0 0 34px color-mix(in srgb, var(--accent) 45%, transparent); }
.eblc-load { width: min(620px, 100%); margin-top: 18px; }
.eblc-line { display: flex; justify-content: space-between; gap: 16px; font-weight: 600; text-shadow: 0 1px 4px rgba(0, 0, 0, .9); }
.eblc-stage { text-align: left; }
.eblc-pct { font-variant-numeric: tabular-nums; }
.eblc-bar { display: flex; align-items: center; margin-top: 7px; }
.eblc-sign { flex: none; display: grid; place-items: center; width: 34px; height: 34px; margin-right: -9px; z-index: 1; color: var(--accent); background: #0d0a0c; clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%); }
.eblc-sign svg { width: 17px; height: 17px; }
.eblc-frame { position: relative; flex: 1; height: 14px; }
.eblc-track { position: absolute; inset: 0; overflow: hidden; background: rgba(8, 6, 8, .78); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 42%, transparent); clip-path: polygon(0 0, 100% 0, calc(100% - 9px) 100%, 0 100%); }
.eblc-fill { position: absolute; inset: 2px 0; overflow: hidden; transform: translateX(-100%); background: linear-gradient(90deg, var(--deep), var(--main) 45%, var(--accent)); }
.eblc-fill, .eblc-head { transition: transform ${GLIDE}s cubic-bezier(.33, 1, .68, 1); }
.eblc-fill i { position: absolute; inset: 0 0 0 -120px; animation: eblc-run 2.4s linear infinite; }
.eblc-flame .eblc-fill i { background: repeating-linear-gradient(102deg, transparent 0 22px, rgba(255, 214, 120, .5) 34px, transparent 46px 60px); }
.eblc-tide .eblc-fill i { background: radial-gradient(circle at 30px 15px, transparent 13px, rgba(226, 248, 255, .55) 14px, transparent 17px) 0 0 / 60px 100%; }
.eblc-stone .eblc-fill i { background: repeating-linear-gradient(90deg, rgba(8, 16, 6, .6) 0 2px, rgba(230, 255, 210, .28) 2px 4px, transparent 4px 30px); animation: none; }
.eblc-gale .eblc-fill i { background: repeating-linear-gradient(118deg, transparent 0 8px, rgba(255, 255, 255, .6) 11px, transparent 14px 20px); animation-duration: 1.2s; }
.eblc-head { position: absolute; inset: 0; pointer-events: none; }
.eblc-head i { position: absolute; left: -26px; top: 50%; width: 52px; height: 44px; margin-top: -22px; background: radial-gradient(closest-side, #fff 0, var(--accent) 16%, transparent 72%); mix-blend-mode: screen; animation: eblc-beat 1.1s ease-in-out infinite alternate; }
.eblc-bar.full .eblc-head i { opacity: 0; animation: none; }
.eblc-frame b { position: absolute; top: 3px; bottom: 3px; width: 1px; background: rgba(255, 255, 255, .24); }
.eblc-tip { min-height: 4.4em; width: min(620px, 100%); margin-top: 12px !important; transition: opacity ${TIMES.swap}s ease; text-wrap: balance; text-shadow: 0 1px 4px rgba(0, 0, 0, .9); }
.eblc-tip b { display: block; color: var(--accent); font-weight: 600; }
.eblc-tip.off { opacity: 0; }
.eblc-out { pointer-events: none; opacity: 0; transition: opacity ${TIMES.fade}s ease; }
.eblc-out .eblc-hud { opacity: 0; }
@keyframes eblc-run { to { transform: translateX(120px); } }
@keyframes eblc-beat { from { opacity: .65; } to { opacity: 1; } }
@media (max-height: 480px) {
  .eblc-hud { bottom: max(12px, env(safe-area-inset-bottom)); }
  .eblc-root .eblc-title { font-size: 28px; }
  .eblc-load { margin-top: 6px; }
  .eblc-bar { margin-top: 2px; }
  .eblc-tip { margin-top: 3px !important; min-height: 2.9em; font-size: 14px; }
}
@media (prefers-reduced-motion: reduce) { .eblc-fill i, .eblc-head i { animation: none; } }
.eblc-calm .eblc-fill i, .eblc-calm .eblc-head i { animation: none; }
`

export function addCinematicStyles(): void {
  if (document.getElementById('eblc-css')) return
  const style = document.createElement('style')
  style.id = 'eblc-css'
  style.textContent = CSS
  document.head.append(style)
}

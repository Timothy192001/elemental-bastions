// The page's side of the progression, `ebpg-` CSS, put in once.

import { ELEMENTS } from '../game/elements.ts'
import type { ElementId } from '../game/elements.ts'
import type { BountyView } from './rules.ts'

export const elColor = (el: ElementId): string => `#${ELEMENTS[el].accent.toString(16).padStart(6, '0')}`

export const COIN = '<i class="ebpg-coin" aria-hidden="true"></i>'

export const bountyList = (list: readonly BountyView[]): string =>
  list.map((b) => `<li class="${b.done ? 'done' : ''}"><span>${b.text}</span><b>${b.done ? '✓' : `${b.n}/${b.goal}`}</b><em>${COIN}${b.coins}</em><i class="ebpg-line" style="--k:${(b.n / b.goal).toFixed(3)}"></i></li>`).join('')

const CSS = `
.ebpg-coin{display:inline-block;width:.72em;height:.72em;margin-right:.3em;transform:rotate(45deg);border-radius:2px;background:linear-gradient(135deg,#ffe9a6,#d99a2b);vertical-align:.02em}
.ebpg-list{list-style:none;margin:0;padding:0;display:grid;gap:5px}
.ebpg-list li{position:relative;display:grid;grid-template-columns:minmax(0,1fr) auto 3.4em;gap:8px;align-items:baseline;padding-bottom:4px;font-size:12px;color:#efe2c4}
.ebpg-list b{font-variant-numeric:tabular-nums;color:#cbbd9f}
.ebpg-list em{font-style:normal;text-align:right;color:#ffd76a;font-weight:700;white-space:nowrap}
.ebpg-list .done span{color:#a99f8a}.ebpg-list .done b{color:#8fdc8a}
.ebpg-line{position:absolute;left:0;right:0;bottom:0;height:2px;border-radius:2px;background:linear-gradient(90deg,#e2b84a,#ffd76a) 0 0/calc(var(--k)*100%) 100% no-repeat,rgba(255,244,220,.12)}
.ebpg-list .done .ebpg-line{background:rgba(143,220,138,.55)}

#ebpg-end{--el:#e2b84a;display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:8px 18px;margin:0 0 12px;padding:10px 12px;border:1px solid color-mix(in srgb,var(--el) 45%,transparent);border-radius:12px;background:color-mix(in srgb,var(--el) 9%,rgba(0,0,0,.2));font-family:system-ui,sans-serif}
#ebpg-end h3{margin:0;font:700 14px/1.2 system-ui,sans-serif;letter-spacing:0;text-transform:none;color:#fff;display:flex;justify-content:space-between;gap:8px;align-items:baseline}
#ebpg-end h3 b{color:color-mix(in srgb,var(--el) 70%,#fff);white-space:nowrap}
.ebpg-bar{height:8px;margin:7px 0 4px;border-radius:5px;background:rgba(255,244,220,.13);overflow:hidden}
.ebpg-bar i{display:block;height:100%;width:100%;border-radius:5px;background:linear-gradient(90deg,var(--el),color-mix(in srgb,var(--el) 45%,#fff));transform-origin:0 50%;transform:scaleX(var(--k,0));transition:transform .9s cubic-bezier(.2,.8,.25,1)}
.ebpg-small{margin:0;font-size:11px;line-height:1.45;color:#cbbd9f}
.ebpg-small b{color:#ffd76a}
#ebpg-end .ebpg-up{color:#fff;font-weight:800}
#ebpg-end .ebpg-foot{grid-column:1/-1;display:flex;align-items:center;justify-content:space-between;gap:10px}
#ebpg-end .ebpg-foot button{min-height:44px;padding:6px 14px;border:1px solid #e2b84a;border-radius:9px;background:rgba(226,184,74,.18);color:#ffe9b0;font:700 13px/1.1 system-ui,sans-serif;touch-action:manipulation;cursor:pointer}
#ebpg-end .ebpg-foot button.ready{background:linear-gradient(180deg,#ffdf8a,#d99a2b);color:#241a08}
/* the way on is always in reach, however long the record is */
#end .row{position:sticky;bottom:calc(-1*clamp(16px,3vw,28px));z-index:1;margin:0 -4px;padding:8px 4px max(8px,clamp(10px,2vw,20px));background:linear-gradient(180deg,transparent,rgba(16,13,10,.96) 26%)}
#end .row #rematch{flex:2;min-height:52px;border-color:#ffdf8a;background:linear-gradient(180deg,#ffdf8a,#d99a2b);color:#241a08;font-weight:800;font-size:16px;box-shadow:0 0 22px rgba(226,184,74,.35)}
#end .row #rematch:hover{background:linear-gradient(180deg,#ffe9a6,#e6aa3b)}
@media (max-width:560px){
  #ebpg-end{grid-template-columns:minmax(0,1fr)}
  #end .row{flex-wrap:wrap}
  #end .row #rematch{flex:1 0 100%}
}
@media (max-height:430px){
  #end #endkicker{float:right;margin:0}
  #end #endstats h3{display:none}
  #end .sheet #ebpg-end{margin-bottom:6px;padding:7px 10px;gap:3px 16px}
  #ebpg-end .ebpg-list{gap:2px}#ebpg-end .ebpg-list li{font-size:11px;padding-bottom:3px}
  #ebpg-end .ebpg-bar{height:6px;margin:4px 0 2px}
  #end .row{bottom:-12px;padding:6px 4px 12px}
  #end .row #rematch{min-height:46px}
  #end .eba-end{margin:0 0 6px}
}

#ebpg-pop{position:absolute;left:calc(50% - 330px);top:33%;z-index:5;pointer-events:none;color:#fff;font:700 13px/1.25 system-ui,sans-serif;text-shadow:0 1px 3px rgba(0,0,0,.8);opacity:0;transition:opacity .25s}
#ebpg-pop.on{opacity:1}
#ebpg-pop b{display:block;color:#ffd76a;font-size:15px}
#ebpg-pop.bounty{padding:7px 11px;border-left:3px solid #ffd76a;border-radius:4px 10px 10px 4px;background:rgba(16,13,10,.74)}
/* (under the start card, over the stick) */
body.eb-phone #ebpg-pop{left:max(14px,env(safe-area-inset-left));top:42%;font-size:11px}
body.eb-phone #ebpg-pop b{font-size:13px}

.ebcd-head .ebpg-purse{min-height:44px;padding:6px 12px;border-color:rgba(226,184,74,.6);color:#ffd76a;white-space:nowrap}
.ebpg-shop{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
.ebcd-overlay .ebpg-shop button{display:flex;flex-direction:column;align-items:flex-start;justify-content:center;gap:3px;padding:7px 10px;text-align:left}
.ebpg-shop small{font-size:11px;font-weight:600;color:#cbbd9f}
.ebpg-shop button.can small,.ebpg-shop button.ask small{color:#ffd76a}
.ebcd-overlay .ebpg-shop button.ask{border-color:#ffd76a;box-shadow:0 0 0 1px #ffd76a}
.ebpg-shop button.short{opacity:.72}
@media (prefers-reduced-motion:reduce){.ebpg-bar i,#ebpg-pop{transition:none}}
`

export function ensureStyles(): void {
  if (document.getElementById('ebpg-css')) return
  const s = document.createElement('style')
  s.id = 'ebpg-css'
  s.textContent = CSS
  document.head.append(s)
}

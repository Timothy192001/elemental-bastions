// The queue overlay's own CSS (prefix ebmq-), put into the page once, and the words and colours only it needs.
import type { Difficulty } from '../../../game/bot-skill.ts'
import { FACTION_COLORS, type FactionId } from '../../core/index.ts'

/** The levels as players read them everywhere else (`DIFFICULTY_NAMES` in the game). */
export const DIFFICULTY_LABEL: Readonly<Record<Difficulty, string>> = {
  recruit: 'Easy', samurai: 'Medium', shogun: 'Hard', master: 'Master',
}

const hex = (f: FactionId): string => `#${FACTION_COLORS[f].accent.toString(16).padStart(6, '0')}`

/** Each faction's light colour: it has to read on a dark ground. */
export const FACTION_CSS: Readonly<Record<FactionId, string>> = {
  stone: hex('stone'), tide: hex('tide'), flame: hex('flame'), gale: hex('gale'),
}

const SERIF = '"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif'
const SANS = '"Avenir Next","Segoe UI",sans-serif'

const CSS = `
.ebmq-root{position:fixed;inset:0;z-index:40;box-sizing:border-box;display:flex;overflow:auto;overscroll-behavior:contain;touch-action:pan-y;outline:0;
  padding:max(16px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(16px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left));
  color:#f3e6c8;font:16px/1.4 ${SANS};user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;background:#14110e}
.ebmq-root *{box-sizing:border-box}
.ebmq-root [hidden],.ebmq-root[hidden]{display:none!important}
.ebmq-panel{display:flex;flex-direction:column;align-items:center;justify-content:space-between;gap:20px;width:100%;max-width:440px;margin:auto;min-height:min(100%,600px)}
.ebmq-dial{position:relative;flex:none;display:grid;place-items:center;width:clamp(150px,30vh,230px);aspect-ratio:1;margin:auto 0;border-radius:50%;border:2px solid rgba(243,230,200,.16)}
.ebmq-dial::before{content:"";position:absolute;inset:-2px;border-radius:50%;border:2px solid transparent;border-top-color:var(--ebmq-c);border-right-color:var(--ebmq-c);animation:ebmq-turn 2.4s linear infinite}
.ebmq-root[data-phase=offline] .ebmq-dial::before{display:none}
.ebmq-root[data-phase=found] .ebmq-dial::before{animation:none;border-color:var(--ebmq-c)}
@keyframes ebmq-turn{to{transform:rotate(1turn)}}
.ebmq-timer{font:600 clamp(40px,9vh,60px)/1 ${SERIF};font-variant-numeric:lining-nums tabular-nums}
.ebmq-side{display:flex;flex-direction:column;gap:18px;width:100%}
.ebmq-news{min-height:5.6em;text-align:center}
.ebmq-news h2{margin:0 0 4px;font:600 clamp(22px,4vh,28px)/1.2 ${SERIF}}
.ebmq-news p{margin:0;color:#d3c7ac;text-wrap:balance}
.ebmq-facts{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:0;text-align:center}
.ebmq-facts dt{font-size:14px;color:#b9ad93}
.ebmq-facts dd{margin:0;font-weight:600;font-variant-numeric:tabular-nums}
.ebmq-acts{display:flex;flex-direction:column;gap:10px}
.ebmq-root button{min-height:48px;padding:8px 18px;border-radius:10px;border:1px solid rgba(243,230,200,.35);background:transparent;color:inherit;font:600 16px/1.2 ${SANS};cursor:pointer;touch-action:manipulation;transition:background-color .2s,color .2s,border-color .2s}
.ebmq-root button:disabled{opacity:.35;cursor:default}
.ebmq-root button:focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebmq-root .ebmq-ai{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;min-height:60px;border-color:var(--ebmq-c)}
.ebmq-about{font-size:14px;font-weight:400}
.ebmq-offer .ebmq-ai{background:var(--ebmq-c);color:#14110e}
@media (orientation:landscape) and (max-height:520px){
  .ebmq-panel{flex-direction:row;gap:clamp(20px,5vw,56px);max-width:760px;min-height:0}
  .ebmq-dial{width:clamp(140px,46vh,190px);margin:0}
  .ebmq-side{gap:12px;flex:1;min-width:0}
  .ebmq-news,.ebmq-facts{text-align:left}
  .ebmq-news{min-height:4.9em}
  .ebmq-acts{flex-direction:row}
  .ebmq-root .ebmq-ai{flex:1}
}
@media (prefers-reduced-motion:reduce){.ebmq-dial::before{animation:none;border-color:var(--ebmq-c)}.ebmq-root button{transition:none}}
`

export function addStyles(doc: Document): void {
  if (doc.getElementById('ebmq-css')) return
  const s = doc.createElement('style')
  s.id = 'ebmq-css'
  s.textContent = CSS
  doc.head.append(s)
}

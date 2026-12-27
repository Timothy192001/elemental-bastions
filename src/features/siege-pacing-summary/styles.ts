// `ebps-`: the wave banner (over the field, under the HUD), the three numbers on the end cards, and what makes room for both.
import { STANDS } from './rules.ts'

const CSS = `
.ebps-wave{position:fixed;z-index:3;left:0;right:0;top:calc(25% + 44px);margin:0 auto;width:min(400px,60vw);box-sizing:border-box;padding:7px 20px 9px;pointer-events:none;user-select:none;-webkit-user-select:none;text-align:center;color:#e9dcbc;font:600 14px/1.2 system-ui,-apple-system,"Segoe UI",sans-serif;--k:#f0a45d;
  background:linear-gradient(90deg,transparent,rgba(14,12,10,.88) 18%,rgba(14,12,10,.88) 82%,transparent);border-block:1px solid;border-image:linear-gradient(90deg,transparent,var(--k) 25%,var(--k) 75%,transparent) 1;animation:ebps-wave ${STANDS.start}s both}
.ebps-wave b{display:block;font:600 25px/1.1 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;letter-spacing:.02em;color:#fff3d6;font-variant-numeric:tabular-nums}
.ebps-wave[data-kind=clear]{--k:#9fd08f;animation-duration:${STANDS.clear}s}
.ebps-wave[data-kind=lost]{--k:#ff8a75;animation-duration:${STANDS.lost}s}
.ebps-wave[data-kind=clear] b{color:#d6f3c4}
.ebps-wave[data-kind=lost] b{color:#ffc3b5}
@keyframes ebps-wave{0%{opacity:0;transform:scaleX(.75)}9%,86%{opacity:1;transform:none}100%{opacity:0}}
@keyframes ebps-still{0%,92%{opacity:1}100%{opacity:0}}
.ebps-wave[data-still]{animation-name:ebps-still}
@media (prefers-reduced-motion:reduce){.ebps-wave{animation-name:ebps-still}}
/* always under the announcer's line, which stands at 25%. Phones: under it and the champion's bar, over the hero; upright,
   under the status card. An open Orders drawer has the page to itself there. */
@media (max-height:480px){.ebps-wave{top:calc(max(8px,env(safe-area-inset-top)) + 108px);width:min(330px,42vw);padding:4px 14px 6px;font-size:13px}.ebps-wave b{font-size:21px}}
@media (max-width:480px){.ebps-wave{top:calc(max(8px,env(safe-area-inset-top)) + 244px);width:min(330px,calc(100vw - 48px))}}
body.eb-phone.ebmo-open .ebps-wave{visibility:hidden}
/* (the War Gate's tactics name the same waves; and their last word would lie over the end card) */
body.eb-siege .ebtk-word[data-word=wave],body.eb-siege[data-state=ended] .ebtk-word{visibility:hidden}

.ebps-facts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:0 0 12px;padding:0;list-style:none}
.ebps-facts li{min-width:0;padding:7px 4px 8px;border-radius:8px;background:rgba(243,230,200,.08);text-align:center;color:#d8c9a6;font:500 12px/1.2 system-ui,-apple-system,"Segoe UI",sans-serif}
.ebps-facts b{display:block;margin-bottom:2px;font:600 24px/1.1 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;color:#fff3d6;font-variant-numeric:tabular-nums;white-space:nowrap}
/* (another summary: a siege's waves stay 0 in it, a raid's damage and time too, and in the raid's card it broke the columns) */
body.eb-siege #end .ebbc-summary,.ebcw-end .ebbc-summary{display:none}
.ebvs-end .ebps-facts{grid-column:1/-1;margin:0}
.ebcf-card .ebcf-facts{gap:6px 10px;grid-template-columns:repeat(auto-fit,minmax(98px,1fr))}
body.eb-siege #end .row button{min-height:48px;font-weight:600}
@media (max-height:480px){.ebps-facts{gap:6px;margin-bottom:8px}.ebps-facts li{padding:4px 4px 5px}.ebps-facts b{font-size:20px;margin:0}}
`

export function addStyles(): () => void {
  const style = document.createElement('style')
  style.id = 'ebps-css'
  style.textContent = CSS
  document.head.append(style)
  return () => style.remove()
}

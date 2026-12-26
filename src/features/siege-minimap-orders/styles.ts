// `ebmo-`: the squads' row and the gate warnings, both in one place beside the Orders button (`ebod-`), and the rings on the
// siege's map. Nothing here can be pressed. Held sideways the place is the empty strip beside the button, so the drawer
// opens as high as before (the stick begins right under it); upright the row lies under the drawer, and a warning
// under the button.
export const CSS = `
.ebmo{position:absolute;top:0;width:max-content;height:48px;display:flex;align-items:stretch;pointer-events:none;font:600 12px/1.15 system-ui,-apple-system,"Segoe UI",sans-serif;color:#f7f1e3}
.ebod-siege{position:relative}
.ebod-siege .ebmo{left:122px}
.ebod-raid .ebmo{right:122px}
.ebmo [hidden]{display:none!important}
.ebmo-squads{display:flex;gap:3px;margin:0;padding:4px 3px;list-style:none;border-radius:12px;background:rgba(17,15,12,.92);border:1px solid rgba(241,206,136,.35)}
.ebod-siege .ebmo-squads{max-width:calc(100vw - 372px - env(safe-area-inset-left) - env(safe-area-inset-right))}
/* (where a row is too short for both, the name gives way, never the count) */
.ebmo-squads li{position:relative;flex:1 1 auto;min-width:72px;display:grid;grid-template-columns:fit-content(100%) auto;column-gap:3px;justify-content:start;align-content:start;padding:4px 2px 0 16px;border-radius:8px;background:rgba(255,255,255,.06);white-space:nowrap;overflow:hidden}
.ebmo-squads b{min-width:0;overflow:hidden;text-overflow:ellipsis;font-weight:700}
.ebmo-squads em{font-style:normal;font-weight:500;color:#d8cdb2;font-variant-numeric:tabular-nums}
.ebmo-squads small{grid-column:1/3;margin-top:2px;overflow:hidden;text-overflow:ellipsis;font-size:11px;font-weight:500;color:#d8cdb2}
/* how they stand, by shape and colour: a full disc in place, an arrowhead on the way, a diamond fighting, a hollow ring falling back */
.ebmo i{display:block;width:9px;height:9px;background:#8fd48a;border-radius:50%}
.ebmo i[data-d=moving]{background:#ffc24f;border-radius:0;clip-path:polygon(0 0,100% 50%,0 100%)}
.ebmo i[data-d=fighting]{background:#ff8a5c;border-radius:0;clip-path:polygon(50% 0,100% 50%,50% 100%,0 50%)}
.ebmo i[data-d=back]{background:none;box-shadow:inset 0 0 0 2px #ff8a70}
.ebmo-squads i{position:absolute;left:4px;top:6px}
.ebod-open[aria-expanded=false]~.ebmo .ebmo-squads,.ebmo:has(.ebmo-warn:not([hidden])) .ebmo-squads{display:none}
.ebmo-warn{display:flex;flex-direction:column;justify-content:center;margin:0;padding:3px 12px;max-width:226px;border-radius:12px;background:rgba(58,24,10,.94);border:1px solid #ffb03a;border-left-width:5px;animation:ebmo-in .25s ease-out}
.ebmo-warn[data-g="2"]{background:rgba(84,16,10,.95);border-color:#ff6a4d}
.ebmo-warn b{font-size:14px;font-weight:700;color:#fff3d6}
.ebmo-warn span{margin-top:2px;color:#f0dcc0}
@keyframes ebmo-in{from{opacity:0;transform:translateY(-5px)}}
.ebmo-map{position:absolute;right:var(--safe-r);top:var(--safe-t);width:var(--map);height:var(--map);pointer-events:none}
/* a siege's captions run through the same strip: they give way while something stands there */
@media (orientation:landscape){
  body.eb-siege.eb-phone.ebmo-warned #ebf-call{top:calc(98px + env(safe-area-inset-top))}
  body.eb-siege.eb-phone.ebmo-open #ebf-call{top:calc(98px + env(safe-area-inset-top));left:calc(386px + env(safe-area-inset-left));width:calc(100% - 636px - env(safe-area-inset-left) - env(safe-area-inset-right))}
}
@media (orientation:landscape) and (max-width:780px){body.eb-siege.eb-phone.ebmo-open #ebf-call{visibility:hidden}}
@media (orientation:portrait) and (max-width:675px){
  .ebod-siege{display:flex;flex-direction:column;align-items:flex-start}
  .ebmo{position:static;order:1;width:auto;height:auto}
  .ebmo:not(:has(.ebmo-warn:not([hidden]))):has(~.ebod-drawer[hidden]){display:none}
  .ebmo-squads{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));width:min(364px,calc(100vw - 24px));max-width:none!important;margin-top:6px;box-sizing:border-box}
  .ebmo-squads li{min-width:0;padding-bottom:4px}
  .ebmo-warn{box-sizing:border-box;width:174px;margin-top:6px;padding:6px 10px}
  .ebod-siege .ebmo-warn{width:138px}
}
@media (prefers-reduced-motion:reduce){.ebmo-warn{animation:none}}
`

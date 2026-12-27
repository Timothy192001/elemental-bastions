// `ebho-`: the Orders tray's two pages, and the base screen's menu. Everything is only hidden: without this feature it is back.
export const CSS = `
/* one page of orders; whatever else a feature lays into the tray is behind More */
.ebod.ebho:not(.ebho-2) :is(.ebod-drawer>:not(.ebaw,.ebod-tiles,.ebod-note),.ebod-tiles>:not([data-id],.ebho-order,.ebho-more)){display:none!important}
.ebod.ebho-2 .ebod-tiles>:is([data-id],.ebho-order){display:none!important}
.ebod.ebho .ebho-more{grid-column:4}
/* (whatever comes into the tray after us still fills the place left of More) */
.ebod.ebho :is(.ebod-drawer,.ebod-tiles){grid-auto-flow:row dense}
.ebod.ebho .ebod-tiles>.ebod-tile[data-id=guns],.ebod.ebho-2 .ebod-tiles>.ebrh-tile{grid-column:span 3}
.ebod.ebho .ebho-order[data-order=focus]{grid-column:span 2}
.ebod.ebho-2 .ebho-more,.ebod.ebho-2 .ebrh-tile{min-height:50px}
.ebod.ebho.ebho-2 .ebod-more .ebod-wide{grid-column:1/-1}
/* the second row is as low as a thumb allows */
.ebod.ebho :is(.ebho-order,.ebho-more){min-height:54px;gap:2px;padding:4px 3px}
.ebho :is(.ebho-order,.ebho-more) svg{width:20px;height:20px}
.ebho .ebho-more{border-style:dashed;background:transparent}
/* it slides down and away; a tray on its way out takes no finger */
.ebho .ebod-drawer{transform-origin:50% 0;transition:opacity .16s ease-out,transform .16s ease-out,display .16s allow-discrete}
.ebho .ebod-drawer[hidden]{opacity:0;transform:translateY(-8px) scale(.97)}
.ebho .ebod-drawer[hidden],.ebho .ebod-drawer[hidden] *{pointer-events:none!important}
@starting-style{.ebho .ebod-drawer:not([hidden]){opacity:0;transform:translateY(-8px) scale(.97)}}
.ebod-full .ebho .ebod-drawer{transition:none}
@media (prefers-reduced-motion:reduce){.ebho .ebod-drawer{transition:none}}
/* a phone held sideways: the traps had a column beside the tray, for it was full. Now it has room for them */
@media (max-height:480px) and (min-width:600px){
  .ebod.ebho .ebgt{position:static;width:auto;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin-top:6px;padding:0;border:0;border-radius:0;background:none}
  .ebod.ebho .ebgt h4{display:none}
  .ebod.ebho .ebgt .ebgt-tile{display:flex;min-height:54px;gap:1px;padding:3px 2px;text-align:center}
}

/* the base screen */
.ebst-root .ebho-top>.ebst-leave,.ebst-root .ebho-top .ebho-tab:not([aria-selected=true]){display:none}
.ebho-base{position:relative;flex:none}
.ebst-root .ebho-base button{border:1px solid #b89666a6;border-radius:4px 9px;background:var(--hud-brush),var(--hud-glass);color:var(--hud-ivory);font-weight:650;box-shadow:var(--hud-rim)}
.ebst-root .ebho-base .ebho-menu{display:flex;align-items:center;gap:7px;padding:4px 12px}
.ebho-menu svg{flex:none;width:16px;height:16px}
.ebst-root .ebho-base .ebho-menu[aria-expanded=true],.ebst-root .ebho-list button[aria-current=true]{color:#251808;background:var(--hud-bronze);border-color:#ffdea0}
.ebho-list{position:absolute;z-index:3;top:calc(100% + 6px);right:0;display:grid;gap:6px;width:176px;padding:8px;border-radius:12px;background:rgba(17,15,12,.98);border:1px solid rgba(241,206,136,.45);box-shadow:0 10px 34px rgba(0,0,0,.55);transform-origin:100% 0;animation:ebho-in .14s ease-out}
.ebst-root .ebho-list button{width:100%;min-height:46px;text-align:left}
.ebst-root .ebho-list .ebho-leave{margin-top:4px;background:transparent}
@keyframes ebho-in{from{opacity:0;transform:translateY(-6px) scale(.97)}}
@media (prefers-reduced-motion:reduce){.ebho-list{animation:none}}
`

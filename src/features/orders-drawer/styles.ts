// `ebod-`: the Orders button and its drawer, and what gives way to them. The older buttons are only hidden while the drawer
// is there (`ebod-on`): without this feature they are all back.
export const CSS = `
.ebod{pointer-events:none;color:#f7f1e3;font:600 12px/1.15 system-ui,-apple-system,"Segoe UI",sans-serif;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}
.ebod *{box-sizing:border-box}
.ebod[hidden],.ebod [hidden]{display:none!important}
.ebod button{position:relative;margin:0;color:inherit;font:inherit;pointer-events:auto;cursor:pointer;touch-action:none}
.ebod button:focus-visible{outline:2px solid #fff;outline-offset:2px}
.ebod svg{display:block;flex:none;width:22px;height:22px;color:#f1ce88}
.ebod .ebod-open{display:flex;align-items:center;gap:8px;min-width:104px;height:48px;padding:0 14px 0 10px;border-radius:14px;border:1px solid #e2b84a;background:rgba(74,54,16,.92);text-align:left}
.ebod-open b{display:block;font-size:14px;font-weight:700}
.ebod-open small{display:block;margin-top:1px;font-size:11px;font-weight:500;color:#e8dab8;white-space:nowrap}
.ebod-open small:empty{display:none}
.ebod .ebod-open[aria-expanded=true]{background:#f1ce88;color:#21180c;border-color:#ffe2a9}
.ebod-open[aria-expanded=true] :is(small,svg){color:#21180c}
.ebod-drawer{pointer-events:auto;width:min(364px,calc(100vw - 24px));margin-top:6px;padding:8px;border-radius:16px;background:rgba(17,15,12,.98);border:1px solid rgba(241,206,136,.45);box-shadow:0 10px 34px rgba(0,0,0,.5)}
.ebod-tiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}
.ebod .ebod-tile{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;min-height:74px;padding:6px 3px;border-radius:12px;border:1px solid rgba(243,230,200,.24);background:rgba(255,255,255,.06);text-align:center}
.ebod-tile b{font-size:13px;font-weight:700;white-space:nowrap}
.ebod-tile small{font-size:11px;line-height:1.1;font-weight:500;color:#d8cdb2}
.ebod .ebod-tile[data-id=guns]{grid-column:1/-1;flex-direction:row;justify-content:flex-start;gap:10px;min-height:46px;padding:4px 12px;text-align:left}
.ebod-tile[data-id=guns] span{flex:1}
.ebod-tile[data-id=guns] small{display:block;margin-top:2px}
.ebod-tile[data-id=guns]::after{content:"Off";flex:none;min-width:44px;padding:5px 0;border-radius:12px;background:rgba(255,255,255,.12);text-align:center}
.ebod-tile[data-id=guns][aria-pressed=true]::after{content:"On";background:#f1ce88;color:#21180c}
.ebod .ebod-tile[aria-pressed=true]{border-color:#f1ce88;background:rgba(241,206,136,.2)}
.ebod .ebod-hit{border-color:#fff;background:rgba(241,206,136,.42)}
.ebod-more{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin-top:6px}
.ebod .ebod-chip{min-height:44px;padding:3px;border-radius:10px;border:1px solid rgba(243,230,200,.18);background:transparent;color:#e8dfca;font-size:12px}
.ebod .ebod-chip[aria-pressed=true]{border-color:#f1ce88;color:#fff}
.ebod .ebod-chip[aria-disabled=true]{color:#9b917c}
.ebod-chip.ebod-wide{grid-column:1/-1}
.ebod-note{margin:6px 2px 0;padding:0;font-size:12px;font-weight:600;color:#ffc27a}
.ebod-note:empty{display:none}

/* the raid on the base: top right, where the row of the base's own buttons was; a wide page still has that row */
.ebod-raid{position:absolute;z-index:9;right:max(12px,env(safe-area-inset-right));top:calc(max(10px,env(safe-area-inset-top)) + 58px);display:flex;flex-direction:column;align-items:flex-end}
body.eb-phone .ebod-raid{top:max(8px,env(safe-area-inset-top))}
.ebct-root.ebod-on :is(.ebtc,.ebwd-dock,.ebga,.ebcw-gate,.ebsx-row [data-act=trap]),.ebct-root.ebod-on :is(.ebtc,.ebga,.ebcw-gate) *{visibility:hidden!important}
body.eb-phone .ebct-root.ebod-on .ebct-top>:not([data-do=leave]){display:none!important}
body.eb-phone .ebct-root.ebod-on .ebct-top{justify-content:flex-start}
body.eb-phone .ebct-root.ebod-on .ebct-top>[data-do=leave]{flex:0 0 auto}
body.eb-phone .ebct-root.ebod-on .ebmx-open{visibility:hidden!important}
@media (max-width:675px){body.eb-phone .ebct-root.ebod-on .ebcw{--t:calc(max(6px,env(safe-area-inset-top)) + 56px)}}
/* what the hidden rows kept free */
body.eb-phone .ebct-root.ebod-on .ebsx-row{bottom:max(12px,env(safe-area-inset-bottom))}
/* while it is open the throws lie under it */
.ebct-root.ebod-out :is(.ebwd-throws,.ebut-leap,.ebut-aim){visibility:hidden}
/* a phone: the raid's card upright (and on a short one sideways), the row at the bottom and the surge's button sideways, lie under it as well: a finger
   beside a tile must not meet what sticks out. Small buttons as many to a row as fit, or the drawer grows a row too long */
@media (orientation:portrait),(max-height:480px) and (max-width:780px){body.eb-phone .ebct-root.ebod-out .ebcw-state{visibility:hidden}}
@media (max-height:480px) and (orientation:landscape){body.eb-phone .ebct-root.ebod-out :is(.ebsx-row,.ebus-gauge){visibility:hidden!important}}
body.eb-phone .ebod-raid .ebod-more{grid-template-columns:repeat(auto-fit,minmax(60px,1fr))}
body.eb-phone .ebod-raid .ebod-chip{font-size:11.5px;padding:3px 1px}

/* a base siege: first in the siege HUD's own left column */
.ebod-siege{order:-1}
/* (as flat as it can be: the stick begins right under it) */
.ebod-siege .ebod-drawer{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}
.ebod-siege :is(.ebod-tiles,.ebod-more){display:contents}
.ebod-siege .ebod-tile[data-id=guns]{grid-column:span 3}
.ebod-siege.ebod-guns .ebod-more .ebod-wide{grid-column:span 1}
.ebod-siege .ebod-note{grid-column:1/-1;margin:0 2px}
.ebsg-root.ebod-on:not(.ebod-full) .ebsg-left>:is(.ebsg-squads,.ebsg-row){display:none!important}
/* upright, the siege's own card stands to the right of the button and lower: the drawer opens under both, where there is height */
@media (orientation:portrait) and (max-width:640px) and (min-height:780px){body.eb-phone .ebod-siege .ebod-drawer{margin-top:42px}}

/* fights on a phone: settings, sound and help are in the pause menu */
body.eb-phone[data-state=play] :is(.ebs-settings-button,.ebt-help,#hud #mute){display:none!important}
body.eb-phone[data-state=play] #hud #mute{display:none!important}

/* the base's bar on a phone: stone and the army first; trophies are on the War Gate's card, shards are spent under Looks */
body.eb-phone .ebst-root .ebph-bar :is(.ebph-league,.ebph-shards){display:none}
body.eb-phone .ebst-root:has(.ebst-tabs button:last-child[aria-selected=true]) .ebph-bar .ebph-shards{display:flex}
body.eb-phone .ebst-root .ebph-bar:has(.ebhr-stone){grid-template-columns:repeat(5,auto)}
body.eb-phone .ebst-root .ebph-bar:has(.ebhr-stone) .ebph-cell{border-top:0;border-left:0}
@media (max-width:640px){body.eb-phone .ebst-root .ebph-bar:has(.ebhr-stone) .ebph-cell{padding:0 3px;gap:4px}
  body.eb-phone .ebst-root .ebph-bar .ebph-hero svg{display:none}}
body.eb-phone .ebst-root .ebph-bar .ebhr-stone{order:-2}
body.eb-phone .ebst-root .ebph-bar .ebph-army{order:-1}
`

// Stage 4's own CSS (prefix ebs4-): the note, the Backup panel and the buttons that lead to them.
const CSS = `
.ebs4-note{position:fixed;z-index:60;left:50%;bottom:calc(max(12px,env(safe-area-inset-bottom)) + 12px);transform:translateX(-50%);box-sizing:border-box;width:max-content;max-width:min(560px,calc(100vw - 24px));margin:0;padding:9px 16px;
  border:1px solid rgba(226,184,74,.6);border-radius:12px;background:rgba(18,15,12,.92);color:#f3e6c8;font:600 14px/1.35 system-ui,sans-serif;text-align:center;pointer-events:none}
.ebs4-link{align-self:flex-start;pointer-events:auto;min-height:44px;margin:-4px 0 0;padding:4px 2px;border:0;background:none;color:#d9c9a6;font:600 14px/1.2 system-ui,sans-serif;text-decoration:underline;text-underline-offset:3px;cursor:pointer;touch-action:manipulation}
.ebs4-link:focus-visible,.ebs4-sheet :focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebs4-sheet{position:fixed;inset:0;z-index:41;box-sizing:border-box;display:grid;place-items:center;overflow:auto;background:rgba(10,8,6,.72);color:#f3e6c8;font:400 14px/1.35 system-ui,sans-serif;
  padding:max(8px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left))}
.ebs4-sheet *{box-sizing:border-box}.ebs4-sheet [hidden]{display:none}
.ebs4-card{width:min(760px,100%);display:grid;grid-template-columns:1fr 1fr;gap:10px 18px;padding:14px 18px;border:1px solid rgba(226,184,74,.5);border-radius:14px;background:#1b1713}
.ebs4-card header,.ebs4-say{grid-column:1/-1}.ebs4-card header{display:flex;justify-content:space-between;align-items:center}
.ebs4-card h2{margin:0;font:700 24px/1.1 Georgia,serif;color:#f0cf74}.ebs4-card p{margin:0}
.ebs4-half{display:flex;flex-direction:column;gap:8px}.ebs4-half p{min-height:2.7em}
.ebs4-card textarea{width:100%;resize:none;padding:8px;border:1px solid rgba(243,230,200,.3);border-radius:8px;background:#0f0d0b;color:#f3e6c8;font:16px/1.3 ui-monospace,Menlo,Consolas,monospace;user-select:text;-webkit-user-select:text}
.ebs4-card button{min-height:44px;padding:4px 14px;border:1px solid rgba(243,230,200,.35);border-radius:10px;background:rgba(243,230,200,.08);color:inherit;font:600 15px system-ui,sans-serif;cursor:pointer;touch-action:manipulation}
.ebs4-card button.warn{border-color:#e08a5c;color:#ffc7a6}.ebs4-say{min-height:1.4em;color:#e9c25a}
@media (max-width:600px){.ebs4-card{grid-template-columns:1fr}}
/* what only shows once the modules are together: the city spreads every canvas in it over the page, the practice siege's
   too; and with Reduce motion the queue's unseen curtain lies over its buttons */
.ebct-root .ebgd-play canvas{position:static;width:auto;height:auto}
.ebqs-root .ebqs-bar{pointer-events:none}
/* the guide's hint keeps clear of the city's buttons, and stands in for the city's own line */
@media (max-width:1250px){.ebct-root .ebgd-hint{top:calc(max(8px,env(safe-area-inset-top)) + 52px)}}
.ebct-root:has(.ebgd-root:not([hidden])) .ebct-hint{display:none}
`

export function addStyles(): void {
  if (document.getElementById('ebs4-css')) return
  const s = document.createElement('style')
  s.id = 'ebs4-css'
  s.textContent = CSS
  document.head.append(s)
}

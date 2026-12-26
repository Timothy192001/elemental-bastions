// Scoped styles for the Clean City HUD Menu Drawer (`ebhc-` prefix).
export const STYLE_ID = 'ebhc-styles'

const CSS = `
.ebct-root.ebhc-active:not(.ebct-defend) [data-ebhc-hidden="1"] {
  display: none !important;
}
.ebct-root.ebhc-active:not(.ebct-defend):not(.ebhc-show-nav) :is(.ebnv-hud, .ebcx-strip) {
  display: none !important;
}
.ebct-root.ebhc-active:not(.ebct-defend) .ebct-top {
  flex-wrap: nowrap !important;
  justify-content: space-between !important;
  align-items: center !important;
  gap: 8px !important;
  padding: max(10px, env(safe-area-inset-top)) max(12px, env(safe-area-inset-right)) 10px max(12px, env(safe-area-inset-left)) !important;
}
.ebct-root.ebhc-active:not(.ebct-defend) .ebct-top > button {
  flex: 0 0 auto !important;
}
.ebct-root.ebhc-active:not(.ebct-defend) .ebct-top h2 {
  display: block !important;
  flex: 1 1 0% !important;
  width: auto !important;
  max-width: none !important;
  min-width: 0 !important;
  font-size: clamp(15px, 2.2vh, 21px) !important;
  margin: 0 6px !important;
}
.ebct-root.ebhc-active:not(.ebct-defend) .ebct-top .eb-hud-menu-btn {
  margin-left: auto !important;
  order: 99 !important;
}
/* the narrow page's row break (city-details/styles.ts) would take all the room there is for the name */
.ebct-root.ebhc-active:not(.ebct-defend) .ebct-top::before {
  display: none !important;
}
.eb-hud-menu-btn {
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-width: 44px;
  min-height: 44px;
  padding: 6px 14px;
  border: 1px solid rgba(241, 206, 136, 0.58);
  border-radius: 11px;
  background: linear-gradient(180deg, rgba(38, 30, 22, 0.88), rgba(20, 16, 12, 0.88));
  color: #f6e7c8;
  font: 600 14px/1.1 system-ui, -apple-system, sans-serif;
  cursor: pointer;
  touch-action: manipulation;
  box-shadow: 0 3px 12px rgba(0, 0, 0, 0.35);
  transition: border-color 0.15s ease, background 0.15s ease, transform 0.1s ease;
}
.eb-hud-menu-btn:hover {
  border-color: #ffe2a9;
}
.eb-hud-menu-btn:active {
  transform: scale(0.97);
}
.eb-hud-menu-btn[aria-expanded="true"] {
  background: #f1ce88;
  color: #21180c;
  border-color: #ffe2a9;
}
.eb-hud-menu-btn svg {
  width: 17px;
  height: 17px;
  flex: none;
}
.ebhc-backdrop {
  position: absolute;
  inset: 0;
  z-index: 60;
  background: rgba(10, 8, 6, 0.52);
  backdrop-filter: blur(3px);
  -webkit-backdrop-filter: blur(3px);
  display: flex;
  justify-content: flex-end;
  align-items: stretch;
}
.ebhc-backdrop[hidden] {
  display: none !important;
}
.ebhc-drawer {
  width: min(368px, 90vw);
  max-height: 100%;
  display: flex;
  flex-direction: column;
  background: linear-gradient(180deg, rgba(24, 20, 16, 0.96), rgba(15, 13, 10, 0.97));
  border-left: 1px solid rgba(241, 206, 136, 0.32);
  box-shadow: -8px 0 28px rgba(0, 0, 0, 0.55);
  color: #f3e6c8;
  padding: max(12px, env(safe-area-inset-top)) max(12px, env(safe-area-inset-right)) max(12px, env(safe-area-inset-bottom)) 14px;
  box-sizing: border-box;
  overflow: hidden;
}
.ebhc-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-bottom: 10px;
  margin-bottom: 8px;
  border-bottom: 1px solid rgba(243, 230, 200, 0.14);
  flex: none;
}
.ebhc-head-title {
  margin: 0;
  font: 600 17px/1.2 "Iowan Old Style", "Palatino Linotype", Georgia, serif;
  letter-spacing: 0.03em;
  color: #f8e9cb;
}
.ebhc-close {
  min-width: 44px;
  min-height: 44px;
  border-radius: 10px;
  border: 1px solid rgba(243, 230, 200, 0.28);
  background: rgba(255, 255, 255, 0.06);
  color: #f3e6c8;
  font: 600 18px/1 system-ui, sans-serif;
  cursor: pointer;
  touch-action: manipulation;
}
.ebhc-close:hover {
  border-color: #f1ce88;
}
.ebhc-body {
  flex: 1 1 auto;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  padding-right: 2px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.ebhc-group-label {
  margin: 0 0 6px 2px;
  font: 600 11px/1.1 system-ui, sans-serif;
  text-transform: uppercase;
  letter-spacing: 0.09em;
  color: rgba(243, 230, 200, 0.58);
}
.ebhc-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.ebhc-tile {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 8px;
  min-height: 44px;
  padding: 7px 9px;
  border-radius: 10px;
  border: 1px solid rgba(243, 230, 200, 0.2);
  background: rgba(255, 255, 255, 0.055);
  color: #f3e6c8;
  font: 600 12.5px/1.2 system-ui, -apple-system, sans-serif;
  text-align: left;
  cursor: pointer;
  touch-action: manipulation;
  transition: border-color 0.14s ease, background 0.14s ease;
}
.ebhc-tile:hover {
  border-color: rgba(241, 206, 136, 0.65);
  background: rgba(241, 206, 136, 0.12);
}
.ebhc-tile[aria-pressed="true"] {
  background: rgba(241, 206, 136, 0.22);
  border-color: #f1ce88;
  color: #fff3d6;
}
.ebhc-tile-icon {
  font-size: 15px;
  line-height: 1;
  flex: none;
  opacity: 0.9;
}
.ebhc-tile-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1 1 auto;
}
/* a blur over a picture that is drawn anew every frame is worked out every frame as well */
@media (pointer: coarse) {
  .ebhc-backdrop {
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
  }
}
/* a phone held sideways: three in a row, less to scroll, and the base still in sight beside it */
@media (max-height: 480px) and (orientation: landscape) {
  .ebhc-drawer {
    width: min(500px, 66vw);
  }
  .ebhc-head {
    padding-bottom: 6px;
    margin-bottom: 6px;
  }
  .ebhc-body {
    gap: 8px;
  }
  .ebhc-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
  }
  .ebhc-tile-text {
    white-space: normal;
  }
}
.ebhc-empty {
  margin: 12px 0;
  font-size: 13px;
  color: rgba(243, 230, 200, 0.65);
}
`

export function ensureStyles(doc: Document): void {
  if (doc.getElementById(STYLE_ID)) return
  const style = doc.createElement('style')
  style.id = STYLE_ID
  style.textContent = CSS
  doc.head.appendChild(style)
}

export function removeStyles(doc: Document): void {
  doc.getElementById(STYLE_ID)?.remove()
}

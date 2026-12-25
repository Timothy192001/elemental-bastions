// Scoped CSS (prefix: ebbc-) for pooled battle callouts and Victory/Defeat summary stats.
// Phone-first (390x844 portrait & 844x390 landscape with safe areas), zero permanent HUD buttons.

const STYLE_ID = 'ebbc-battle-cinematics-style'

const CSS = `
.ebbc-layer {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 34;
  overflow: hidden;
  contain: layout style size;
  user-select: none;
  -webkit-user-select: none;
}
.ebbc-num {
  position: fixed;
  left: 0;
  top: 0;
  margin: 0;
  padding: 0;
  pointer-events: none;
  will-change: transform, opacity;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  font-weight: 900;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.02em;
  line-height: 1;
  white-space: nowrap;
  font-size: 19px;
  color: var(--ebbc-fill, #fff6e0);
  text-shadow:
    0 2px 0 var(--ebbc-edge, #1a120a),
    0 -1px 0 var(--ebbc-edge, #1a120a),
    1.5px 0 0 var(--ebbc-edge, #1a120a),
    -1.5px 0 0 var(--ebbc-edge, #1a120a),
    0 0 10px var(--ebbc-glow, rgba(255, 196, 92, 0.55));
}
.ebbc-num[data-kind="crit"] {
  font-size: 26px;
  letter-spacing: 0.03em;
  color: #fff3b8;
  text-shadow:
    0 2.5px 0 #3a1904,
    0 -1px 0 #3a1904,
    2px 0 0 #3a1904,
    -2px 0 0 #3a1904,
    0 0 14px var(--ebbc-glow, rgba(255, 180, 56, 0.8));
}
.ebbc-num[data-kind="parry"] {
  font-size: 17px;
  letter-spacing: 0.12em;
  color: #e9f9ff;
  padding: 2px 7px;
  border-radius: 999px;
  background: rgba(14, 28, 42, 0.62);
  border: 1px solid rgba(190, 238, 255, 0.72);
  text-shadow: 0 1.5px 0 #091824, 0 0 10px rgba(130, 224, 255, 0.75);
}
.ebbc-num[data-kind="ko"] {
  font-size: 30px;
  letter-spacing: 0.09em;
  color: #ffe394;
  text-shadow:
    0 3px 0 #3c0a0a,
    0 -1.5px 0 #3c0a0a,
    2px 0 0 #3c0a0a,
    -2px 0 0 #3c0a0a,
    0 0 18px rgba(255, 118, 54, 0.88);
}

@media (max-width: 860px), (max-height: 430px) {
  .ebbc-num { font-size: 15px; }
  .ebbc-num[data-kind="crit"] { font-size: 20px; }
  .ebbc-num[data-kind="parry"] { font-size: 13px; padding: 1px 6px; }
  .ebbc-num[data-kind="ko"] { font-size: 23px; }
}

.ebbc-summary {
  margin: 12px 0 14px;
  padding: 10px 12px;
  border-radius: 12px;
  background: linear-gradient(155deg, rgba(28, 24, 18, 0.92), rgba(14, 13, 11, 0.92));
  border: 1px solid rgba(235, 200, 130, 0.34);
  text-align: left;
}
.ebbc-summary-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 0 0 8px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: #d9c59d;
}
.ebbc-summary-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px;
  margin: 0;
}
.ebbc-stat {
  margin: 0;
  padding: 7px 8px;
  border-radius: 8px;
  background: rgba(255, 244, 214, 0.05);
  border: 1px solid rgba(255, 244, 214, 0.08);
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.ebbc-stat dt {
  margin: 0;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #bfb093;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ebbc-stat dd {
  margin: 0;
  font-size: 17px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  color: #fff4da;
  line-height: 1.15;
}
.ebbc-stat small {
  font-size: 10px;
  font-weight: 600;
  color: #e6c67c;
  line-height: 1.1;
}

@media (max-width: 680px) {
  .ebbc-summary-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
  }
  .ebbc-stat { padding: 6px 7px; }
  .ebbc-stat dd { font-size: 15px; }
}
@media (max-height: 430px) {
  .ebbc-summary { margin: 8px 0 8px; padding: 7px 10px; }
  .ebbc-summary-head { margin-bottom: 5px; font-size: 10px; }
  .ebbc-summary-grid { grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 5px; }
  .ebbc-stat { padding: 5px 6px; }
  .ebbc-stat dd { font-size: 14px; }
}
`

export function injectBattleStyles(doc: Document = document): () => void {
  const existing = doc.getElementById(STYLE_ID)
  if (existing) return () => existing.remove()
  const style = doc.createElement('style')
  style.id = STYLE_ID
  style.textContent = CSS
  doc.head.appendChild(style)
  return () => style.remove()
}

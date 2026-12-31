import type { FeaturePlugin } from '../types.ts'

// Only the outer attack has the lane drawer and up to four active squads.
// Keep the existing display rules so closing Orders or showing a breach
// warning still hides the strip.
const strip = 'body.eb-phone .ebod-siege.eblo-on .ebmo-squads'
const css = `
${strip} {
  grid-template-columns: none;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  padding: 3px;
}
${strip} li {
  min-width: 0;
  padding: 2px 0;
  grid-template-columns: auto auto;
  grid-template-rows: repeat(3, 12px);
  align-content: center;
  align-items: center;
  justify-content: center;
  justify-items: center;
  line-height: 12px;
}
/* The upright strip uses grid. In the horizontal flex strip, reserve
   enough room for Falling back even when the current order is short. */
@media (orientation: landscape), (min-width: 676px) {
  ${strip} li { width: 72px }
}
${strip} b, ${strip} small {
  grid-column: 1 / -1;
  max-width: 100%;
  margin: 0;
  font-size: 11px;
}
${strip} b { grid-row: 1; color: #ffdf9c }
${strip} small { grid-row: 3; letter-spacing: -.25px }
${strip} i, ${strip} em { grid-row: 2 }
${strip} i { position: static; justify-self: end }
${strip} em { justify-self: start; color: #faf1d9 }
`

const plugin: FeaturePlugin = {
  id: 'siege-squad-strip',
  label: 'Keep attacking squads in one row on phones',
  mount() {
    const style = document.createElement('style')
    style.textContent = css
    document.head.append(style)
    return () => style.remove()
  },
}

export default plugin

import type { FeaturePlugin } from '../types.ts'

// The compact flag normally leaves its caption to screen readers. Battle plans put
// their phase in that caption, but have no dot among the ordinary orders.
// Use the tile's own pressed state so a cancelled plan leaves no stale cue.
const drawer = 'body.ebsc-on .ebsg-root:not(.ebod-full) .ebod-siege'
const active = `${drawer}:has(.ebbp-row [data-plan][aria-pressed=true]) .ebod-open[aria-expanded=false]`

const css = `
${active} { background:#211b11; opacity:1 }
${active}>svg, ${active}::after, ${active}::before { display:none }
${active}>span { position:static; width:100%; height:auto; clip-path:none; text-align:center }
${active} b { position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%) }
${active} small { margin:0; white-space:normal; font:700 11px/1.15 Arial,sans-serif; color:#ffe2a9 }
${active}.ebbp-now { background:#ffda87; border-color:#fff1c5; animation:none }
${active}.ebbp-now small { color:#21180c }
`

const plugin: FeaturePlugin = {
  id: 'siege-plan-signal',
  label: 'Show the active battle plan on the compact Orders button',
  mount() {
    const style = document.createElement('style')
    style.textContent = css
    document.head.append(style)
    return () => style.remove()
  },
}

export default plugin

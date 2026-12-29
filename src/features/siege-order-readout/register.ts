import type { FeaturePlugin } from '../types.ts'

// The army drawer writes the accepted tactic into its live region. The older
// Orders caption still carries plans and special orders, including their phase.
// Pick one source so the button never announces both a plan and its suborder.
const army = 'body.ebsc-on .ebsg-root:not(.ebod-full) .ebod-siege.ebat-army'
const plan = '[data-plan][aria-pressed=true]'
const extra = '[data-order][aria-pressed=true]'
const special = `${army}:has(${plan}, ${extra}) .ebod-open`

// A formation is selected even before the first order. Keep the plain flag
// until a tactic stands. Plans already have a full-height two-phase signal.
const tactic = '.ebat-btn:not(.ebat-shape)[aria-pressed=true]'
const ordered = `${army}:has(${tactic}, ${extra}):not(:has(${plan})) .ebod-open`
const closed = `${ordered}[aria-expanded=false]`

const css = `
${special} .ebat-state { display:none }
${special} small:not(:empty) { display:block }

/* The old dot cannot distinguish left from right and can show Flank for Charge. */
${ordered}::before, ${ordered}::after { display:none }
${closed} {
  display:flex; flex-direction:column; justify-content:center; align-items:center; gap:1px;
  background:#211b11; opacity:1;
}
${closed}>svg { width:16px; height:16px }
${closed}>span { position:static; width:100%; height:auto; clip-path:none; text-align:center }
${closed} b { position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%) }
${closed} :is(.ebat-state,small) {
  margin:0; white-space:normal; font:700 11px/1.1 Arial,sans-serif; color:#ffe2a9;
}
`

const plugin: FeaturePlugin = {
  id: 'siege-order-readout',
  label: 'Show the active army order on the Siege flag',
  mount() {
    const style = document.createElement('style')
    style.textContent = css
    document.head.append(style)
    return () => style.remove()
  },
}

export default plugin

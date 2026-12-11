// Look plan Step 32.1: print today's movement numbers per element against the targets in move-feel.ts.
// usage: node --experimental-strip-types --disable-warning=ExperimentalWarning tools/move-feel.ts
import { ELEMENTS, ORDER } from '../src/game/elements.ts'
import { FEEL_INPUTS, feelReport, measureFeel } from '../src/game/move-feel.ts'

console.log('inputs', JSON.stringify(FEEL_INPUTS))
for (const id of ORDER) {
  const n = measureFeel(ELEMENTS[id].playerSpeed)
  console.log(`\n${id}: run ${n.runSpeed} m/s, sprint ${n.sprintSpeed.toFixed(2)} m/s, double jump +${n.doubleJumpHeight.toFixed(2)} m, flight ${n.flight[id].speed} m/s for ${n.flight[id].seconds} s`)
  for (const [k, r] of Object.entries(feelReport(n))) console.log(`  ${k.padEnd(15)} ${r.value.toFixed(3).padStart(7)}  target ${r.target[0]}-${r.target[1]}  ${r.verdict}`)
}

// usage: node --experimental-strip-types tools/maps/caldera-plan.ts [out.svg]
// Look plan Step 85: Kagami Caldera from above (north up: +z up, east = -x on the left), drawn from caldera.ts:
// height shading with contour lines every 2 m (every 10 m on the rim), the lake and island, the causeways, the
// four terraces and city walls with their gates, the switchback paths, the Conquest posts, the field edge, the
// rim and the landmarks. Turn it into a PNG with tools/maps/svg-png.cjs.
import { writeFileSync } from 'node:fs'
import { CALDERA, SIDES, calderaHeight } from '../../src/game/caldera.ts'

const out = process.argv[2] || 'kagami-caldera-plan.svg'
const E = CALDERA.worldHalf
const S = 1.6 // px per metre
const W = E * 2 * S
// world (x, z) to the picture: north (+z) up, east (-x) on the right as on a map seen from above
const X = (x: number) => ((E - x) * S).toFixed(1)
const Y = (z: number) => ((E - z) * S).toFixed(1)
const parts: string[] = []
const add = (s: string) => parts.push(s)
const label = (x: number, z: number, text: string, size = 13, fill = '#2b2118') =>
  add(`<text x="${X(x)}" y="${Y(z)}" font-size="${size}" font-family="sans-serif" font-weight="600" fill="${fill}" text-anchor="middle" stroke="#f3ead8" stroke-width="3" paint-order="stroke">${text}</text>`)

// height shading (4 m cells) and contour ticks
const C = 4
for (let z = -E; z < E; z += C) {
  for (let x = -E; x < E; x += C) {
    const h = calderaHeight(x + C / 2, z + C / 2)
    let col: string
    if (h < CALDERA.lake.surface) {
      const d = Math.min(1, (CALDERA.lake.surface - h) / 3)
      col = `rgb(${Math.round(120 - 60 * d)},${Math.round(170 - 50 * d)},${Math.round(185 - 30 * d)})`
    } else {
      const t = Math.min(1, h / 70)
      col = `rgb(${Math.round(196 - 80 * t)},${Math.round(204 - 100 * t)},${Math.round(160 - 70 * t)})`
    }
    add(`<rect x="${X(x + C)}" y="${Y(z + C)}" width="${C * S + 0.5}" height="${C * S + 0.5}" fill="${col}"/>`)
  }
}
// contours: a dot where a cell's height crosses a level
for (let z = -E; z < E; z += 2) {
  for (let x = -E; x < E; x += 2) {
    const a = calderaHeight(x, z)
    const b = calderaHeight(x + 2, z)
    const c = calderaHeight(x, z + 2)
    const step = a > 14 ? 10 : 2
    const cross = Math.floor(a / step) !== Math.floor(b / step) || Math.floor(a / step) !== Math.floor(c / step)
    if (cross) add(`<rect x="${X(x)}" y="${Y(z)}" width="1.6" height="1.6" fill="rgba(60,45,30,0.45)"/>`)
  }
}
const circle = (r: number, stroke: string, width = 2, dash = '', fill = 'none') =>
  add(`<circle cx="${X(0)}" cy="${Y(0)}" r="${(r * S).toFixed(1)}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" ${dash ? `stroke-dasharray="${dash}"` : ''}/>`)
circle(CALDERA.lake.r, '#3d6f86', 2)
circle(CALDERA.shore.r, '#a08a62', 1.5, '6 4')
circle(CALDERA.rim.from, '#5b4a3a', 2, '10 5')
circle(CALDERA.rim.to, '#3b2e24', 1.5)
// the field edge (a square in the game: |x|, |z| <= fieldLimit)
// the field edge: round on the caldera (a square edge would run up the rim at the corners)
circle(CALDERA.fieldLimit, '#b33', 1.5, '4 4')
// the island
circle(CALDERA.island.r, '#4c6a3a', 2, '', '#9fb57a')
label(0, -CALDERA.island.r - 9, 'Mirror Shrine', 12)
add(`<circle cx="${X(0)}" cy="${Y(4)}" r="${(4 * S).toFixed(1)}" fill="#2f4a2a"/>`)
const colors: Record<string, string> = { air: '#7fa7cf', fire: '#c2563a', earth: '#7c9a4a', water: '#3b78a8' }
const names: Record<string, string> = { air: 'Galehorn (Air)', fire: 'Ashmark (Fire)', earth: 'Stoneward (Earth)', water: 'Tidecrest (Water)' }
for (const [side, s] of Object.entries(SIDES)) {
  const d = CALDERA.city.dist
  const cx = s.x * d
  const cz = s.z * d
  // causeway: shore to island along the city's line
  const px = -s.z
  const pz = s.x
  const h = CALDERA.causeway.half
  const a = CALDERA.island.r - 1
  const b = CALDERA.shore.r
  add(`<polygon points="${[[a, h], [b, h], [b, -h], [a, -h]].map(([r, o]) => `${X(s.x * r + px * o)},${Y(s.z * r + pz * o)}`).join(' ')}" fill="#cbb489" stroke="#6b5434" stroke-width="1"/>`)
  // terrace edge and ramp foot
  add(`<circle cx="${X(cx)}" cy="${Y(cz)}" r="${(CALDERA.city.plateau * S).toFixed(1)}" fill="none" stroke="#6b5434" stroke-width="1.5"/>`)
  add(`<circle cx="${X(cx)}" cy="${Y(cz)}" r="${((CALDERA.city.plateau + CALDERA.city.ramp) * S).toFixed(1)}" fill="none" stroke="#6b5434" stroke-width="1" stroke-dasharray="3 3"/>`)
  // the city wall and gate (facing the lake)
  add(`<circle cx="${X(cx)}" cy="${Y(cz)}" r="${(44 * S).toFixed(1)}" fill="${colors[s.element]}33" stroke="${colors[s.element]}" stroke-width="4"/>`)
  const gx = s.x * (d - 44)
  const gz = s.z * (d - 44)
  add(`<rect x="${(Number(X(gx)) - 7).toFixed(1)}" y="${(Number(Y(gz)) - 7).toFixed(1)}" width="14" height="14" fill="#f3ead8" stroke="#2b2118" stroke-width="2"/>`)
  label(cx, cz, names[s.element], 15)
  // switchback path from the gate (88 m) to the shore (54 m): legs across the slope
  const pts: [number, number][] = []
  const legs = 4
  for (let i = 0; i <= legs; i++) {
    const r = d - 44 - ((d - 44 - CALDERA.shore.r) * i) / legs
    const o = i === 0 || i === legs ? 0 : i % 2 ? 14 : -14
    pts.push([s.x * r + px * o, s.z * r + pz * o])
  }
  add(`<polyline points="${pts.map(([x, z]) => `${X(x)},${Y(z)}`).join(' ')}" fill="none" stroke="#7a5a32" stroke-width="2.5"/>`)
  // the gate post
  const pr = d * CALDERA.postShare
  add(`<circle cx="${X(s.x * pr)}" cy="${Y(s.z * pr)}" r="7" fill="none" stroke="#c99a1f" stroke-width="3"/>`)
  label(s.x * (CALDERA.rim.to - 12), s.z * (CALDERA.rim.to - 8) - 4, side.toUpperCase(), 12, '#3b2e24')
}
// the centre post
add(`<circle cx="${X(0)}" cy="${Y(0)}" r="9" fill="none" stroke="#c99a1f" stroke-width="3"/>`)
// landmarks
label(0, 214, 'Sky Arch', 13, '#2a3f5c')
label(-120, 52, 'Ember Vent', 13, '#7a2c18')
label(0, -190, 'Thousand Steps', 13, '#3c4f22')
label(222, 0, 'Spillway Falls (notch)', 13, '#1f4e78')
label(0, CALDERA.lake.r - 10, 'Kagami lake', 12, '#1f4e78')
// legend
add(`<text x="12" y="22" font-size="16" font-family="sans-serif" font-weight="700" fill="#2b2118">Kagami Caldera: plan (north up, east and the sunrise on the right)</text>`)
add(`<text x="12" y="42" font-size="12" font-family="sans-serif" fill="#2b2118">lake 42 m · shore 54 m · cities at 132 m on 52 m terraces (8 m up, 25 m ramps) · field edge 184 m (red) · rim 196-270 m </text>`)
add(`<text x="12" y="58" font-size="12" font-family="sans-serif" fill="#2b2118">gold rings: Conquest posts · tan strips: causeways · brown lines: switchbacks · white squares: gates · round field edge (red) in the game</text>`)
writeFileSync(out, `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${W}" viewBox="0 0 ${W} ${W}">${parts.join('')}</svg>`)
console.log('wrote', out)

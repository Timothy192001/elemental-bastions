// usage: node --experimental-strip-types tools/maps/fortress-plan.ts [out.svg] [seed]
// MASTER_PLAN 10.1: draws the Hollow Citadel's layout (fortress.ts) from above as a labelled SVG, north up. Turn it
// into a PNG with tools/maps/svg-png.cjs. Colours: trenches brown, palisade wood, walls grey, cliffs dark,
// the moat blue, buildings tan, objectives gold rings, your spawns green, the garrison's violet, wall walks violet.
import { writeFileSync } from 'node:fs'
import { FORT, FORT_LINES, fortressColliders, fortressFeatures, type FortFeature, type Pt } from '../../src/game/fortress.ts'

const out = process.argv[2] || 'fortress-plan.svg'
const seed = Number(process.argv[3] || 11)
const fs = fortressFeatures({ seed })
const E = FORT.edge + 4
const S = 2.2 // px per metre
const W = E * 2 * S
// world (x, z) to the picture (north up)
const X = (x: number) => ((x + E) * S).toFixed(1)
const Y = (z: number) => ((E - z) * S).toFixed(1)
const poly = (pts: Pt[]) => pts.map((p) => `${X(p.x)},${Y(p.z)}`).join(' ')
const parts: string[] = []
const add = (s: string) => parts.push(s)
const label = (x: number, z: number, text: string, size = 13, fill = '#2b2118', anchor = 'middle') =>
  add(`<text x="${X(x)}" y="${Y(z)}" font-size="${size}" font-family="sans-serif" font-weight="600" fill="${fill}" text-anchor="${anchor}" stroke="#f3ead8" stroke-width="3" paint-order="stroke">${text}</text>`)

add(`<rect width="${W}" height="${W}" fill="#d9cfb4"/>`)
// the lines' bands (shaded behind everything)
const bands: [number, number, string][] = [
  [-236, -180, '#cfe0c0'], [-180, -112, '#e6d7b0'], [-112, -5, '#e2cfa6'], [-5, 44, '#d8c6a2'], [44, 114, '#d4c3a4'], [114, 236, '#c9b9a2'],
]
for (const [z0, z1, c] of bands) add(`<rect x="0" y="${Y(z1)}" width="${W}" height="${((z1 - z0) * S).toFixed(1)}" fill="${c}"/>`)

const draw = (f: FortFeature) => {
  switch (f.k) {
    case 'trench':
      add(`<polyline points="${poly(f.pts)}" fill="none" stroke="#7a5a3a" stroke-width="${(f.w * S).toFixed(1)}" stroke-linejoin="round"/>`)
      add(`<polyline points="${poly(f.pts)}" fill="none" stroke="#5a3f27" stroke-width="${(f.w * S * 0.4).toFixed(1)}" stroke-linejoin="round"/>`)
      break
    case 'moat':
      add(`<polyline points="${poly(f.pts)}" fill="none" stroke="#4f86b8" stroke-width="${(f.w * S).toFixed(1)}"/>`)
      break
    case 'rock':
      add(`<rect x="${X(f.x0)}" y="${Y(f.z1)}" width="${((f.x1 - f.x0) * S).toFixed(1)}" height="${((f.z1 - f.z0) * S).toFixed(1)}" fill="#b5a68e" stroke="#8c7d66" stroke-dasharray="6 4"/>`)
      add(`<rect x="${X(f.ramp.x - f.ramp.w / 2)}" y="${Y(f.ramp.z1)}" width="${(f.ramp.w * S).toFixed(1)}" height="${((f.ramp.z1 - f.ramp.z0) * S).toFixed(1)}" fill="#c8b998" stroke="#8c7d66"/>`)
      break
    case 'camp':
      add(`<circle cx="${X(f.x)}" cy="${Y(f.z)}" r="${(f.r * S).toFixed(1)}" fill="#b8d4a2" stroke="#5c8a46" stroke-width="2"/>`)
      break
    default:
      break
  }
}
// ground first, then everything standing
for (const f of fs) draw(f)
for (const f of fs) {
  switch (f.k) {
    case 'palisade':
      add(`<polyline points="${poly(f.pts)}" fill="none" stroke="#8a5a2b" stroke-width="3" stroke-dasharray="2 1.5"/>`)
      break
    case 'crossing':
      add(`<rect x="${X(f.x - f.w / 2)}" y="${Y(f.z + f.len / 2)}" width="${(f.w * S).toFixed(1)}" height="${(f.len * S).toFixed(1)}" fill="#c99d63" stroke="#6b4a26"/>`)
      break
    case 'bridge':
      add(`<rect x="${X(f.x - f.w / 2)}" y="${Y(f.z + f.len / 2)}" width="${(f.w * S).toFixed(1)}" height="${(f.len * S).toFixed(1)}" fill="#a77a48" stroke="#5a3b1c"/>`)
      break
    case 'fort': {
      const s = f.size / 2
      add(`<rect x="${X(f.x - s)}" y="${Y(f.z + s)}" width="${(f.size * S).toFixed(1)}" height="${(f.size * S).toFixed(1)}" fill="#d7b98a" stroke="#7a4f22" stroke-width="4"/>`)
      add(`<rect x="${X(f.x - f.gateW / 2)}" y="${Y(f.z - s + 1.5)}" width="${(f.gateW * S).toFixed(1)}" height="${(3 * S).toFixed(1)}" fill="#d7b98a"/>`)
      add(`<rect x="${X(f.tower.x - 2.2)}" y="${Y(f.tower.z + 2.2)}" width="${(4.4 * S).toFixed(1)}" height="${(4.4 * S).toFixed(1)}" fill="#7a4f22"/>`)
      break
    }
    case 'redoubt':
      add(`<polygon points="${poly(f.outline)}" fill="#cbbfa8" stroke="#6e6658" stroke-width="5"/>`)
      add(`<circle cx="${X(f.gate.x)}" cy="${Y(f.gate.z)}" r="${((f.gateW / 2) * S).toFixed(1)}" fill="#cbbfa8"/>`)
      break
    case 'battery':
      add(`<circle cx="${X(f.x)}" cy="${Y(f.z)}" r="${(f.r * S).toFixed(1)}" fill="none" stroke="#a08a5a" stroke-width="5" stroke-dasharray="20 6"/>`)
      add(`<circle cx="${X(f.x)}" cy="${Y(f.z)}" r="${(1.6 * S).toFixed(1)}" fill="#5a3b1c"/>`)
      break
    case 'wall':
      for (const s of f.sections) {
        const col = s.kind === 'cliff' ? '#5d564c' : s.kind === 'weak' ? '#b07a5a' : s.kind === 'gate' ? '#6b4a26' : '#7d7a74'
        const w = s.kind === 'cliff' ? 6 * S : f.th * S
        add(`<line x1="${X(s.ax)}" y1="${Y(s.az)}" x2="${X(s.bx)}" y2="${Y(s.bz)}" stroke="${col}" stroke-width="${w.toFixed(1)}"/>`)
      }
      break
    case 'tower':
      add(`<circle cx="${X(f.x)}" cy="${Y(f.z)}" r="${(f.r * S).toFixed(1)}" fill="#6a6762" stroke="#3f3c38" stroke-width="2"/>`)
      break
    case 'gatehouse':
      for (const side of [-1, 1]) add(`<circle cx="${X(f.x + side * (f.gateW / 2 + f.towerR))}" cy="${Y(f.z)}" r="${(f.towerR * S).toFixed(1)}" fill="#55524d" stroke="#2f2c28" stroke-width="2"/>`)
      break
    case 'building':
      add(`<rect x="${X(f.x - f.w / 2)}" y="${Y(f.z + f.d / 2)}" width="${(f.w * S).toFixed(1)}" height="${(f.d * S).toFixed(1)}" fill="#b38f62" stroke="#6b5233" stroke-width="2"/>`)
      label(f.x, f.z - 1, f.kind, 11, '#3a2a17')
      break
    case 'keep':
      add(`<rect x="${X(f.x - f.w / 2)}" y="${Y(f.z + f.w / 2)}" width="${(f.w * S).toFixed(1)}" height="${(f.w * S).toFixed(1)}" fill="#4d4a52" stroke="#2b2830" stroke-width="3"/>`)
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(`<circle cx="${X(f.x + (sx * f.w) / 2)}" cy="${Y(f.z + (sz * f.w) / 2)}" r="${(4 * S).toFixed(1)}" fill="#3b3840"/>`)
      label(f.x, f.z, 'GREAT KEEP', 15, '#f1e6ff')
      break
    case 'throne':
      add(`<circle cx="${X(f.x)}" cy="${Y(f.z)}" r="${(f.r * S).toFixed(1)}" fill="#8a4fd0" stroke="#2b1840" stroke-width="2"/>`)
      break
    default:
      break
  }
}
// walks, zones, spawns on top
for (const f of fs) {
  if (f.k === 'walk') add(`<polyline points="${poly(f.pts)}" fill="none" stroke="#8a4fd0" stroke-width="1.6" stroke-dasharray="4 3"/>`)
  if (f.k === 'zone') add(`<circle cx="${X(f.x)}" cy="${Y(f.z)}" r="${(f.r * S).toFixed(1)}" fill="rgba(240,190,60,0.18)" stroke="#d29a12" stroke-width="2.5" stroke-dasharray="7 4"/>`)
  if (f.k === 'spawn') {
    const c = f.side === 'band' ? '#2f8f3a' : '#7b3fc0'
    const x = +X(f.x)
    const y = +Y(f.z)
    add(`<polygon points="${x},${y - 7} ${x - 6},${y + 5} ${x + 6},${y + 5}" fill="${c}" stroke="#fff" stroke-width="1.2"/>`)
  }
}
// the colliders, faint, to see what blocks
if (process.env.COLLIDERS === '1') for (const c of fortressColliders(fs)) add(`<circle cx="${X(c.x)}" cy="${Y(c.z)}" r="${(c.r * S).toFixed(1)}" fill="rgba(200,0,0,0.25)"/>`)

// labels
label(0, -228, 'YOUR CAMP (war band spawns)', 15, '#1f4d1a')
label(-150, -108, 'watch fort', 12)
label(150, -108, 'watch fort', 12)
label(0, -166, 'trench + palisade, 3 crossings', 12)
label(0, -55, 'REDOUBT', 14)
label(0, -112, 'zig-zag trench, 3 crossings', 12)
label(-110, -12, 'battery', 12)
label(110, -12, 'battery', 12)
label(0, 18, 'drawbridge · flooded moat', 12, '#1d3f63')
label(-80, 30, 'weak section', 11, '#6b3314')
label(80, 30, 'weak section', 11, '#6b3314')
label(0, 52, 'gatehouse · gate yard', 12)
label(120, 62, 'armoury (+tickets)', 11)
label(0, 108, 'ramp road', 11)
label(0, 132, 'inner gate', 12)
label(0, 142, 'HOLLOW THRONE', 13, '#4b1d80')
label(200, 30, 'cliffs', 12, '#2b2118')
label(-195, 30, 'cliffs', 12, '#2b2118')
// the line names down the left edge
const lineZ = [-215, -150, -70, 40, 80, 175]
FORT_LINES.forEach((L, i) => label(-E + 4, lineZ[i] + 6, `${L.line}. ${L.name}`, 13, '#3d2f20', 'start'))
// a scale bar
add(`<line x1="${W - 30 - 100 * S}" y1="${W - 20}" x2="${W - 30}" y2="${W - 20}" stroke="#2b2118" stroke-width="3"/>`)
label(E - 12 - 50, -E + 14, '100 m', 12)
add(`<text x="${W - 24}" y="28" font-size="18" font-family="sans-serif" font-weight="700" fill="#2b2118" text-anchor="middle">N ↑</text>`)

writeFileSync(out, `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${W}" viewBox="0 0 ${W} ${W}">${parts.join('')}</svg>`)
console.log(`wrote ${out} (${fs.length} features, ${fortressColliders(fs).length} colliders)`)

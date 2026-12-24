// A city's plan from above as a small picture, in its faction's colours. The War Gate (+z) is at the bottom.
import { FACTION_COLORS } from '../../core/index.ts'
import { resolveBlueprint, themeFor, type CityBlueprint } from '../../city-details/district-composer/index.ts'

const NS = 'http://www.w3.org/2000/svg'
const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`

function part(parent: Element, tag: string, attrs: Record<string, string | number>): SVGElement {
  const e = document.createElementNS(NS, tag)
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v))
  parent.append(e)
  return e
}

/** The composer's yaw turns +z towards +x, which on a page with z downwards is anticlockwise. */
const at = (o: { x: number; z: number; yaw: number }): string => `translate(${o.x} ${o.z}) rotate(${(-o.yaw * 180) / Math.PI})`

/** Drawn from the blueprint alone (streets as straight legs), so eight of them cost nothing. */
export function cityMap(city: CityBlueprint): SVGSVGElement {
  const b = resolveBlueprint(city)
  const { palette } = themeFor(b.faction, b.factionOverrides[b.faction]?.theme)
  const accent = hex(FACTION_COLORS[b.faction].accent)
  const { halfWidth: w, halfDepth: d } = b.ground
  const svg = document.createElementNS(NS, 'svg')
  svg.setAttribute('viewBox', `${-w} ${-d} ${w * 2} ${d * 2}`)
  svg.setAttribute('aria-hidden', 'true')
  part(svg, 'rect', { x: -w, y: -d, width: w * 2, height: d * 2, rx: 3, fill: hex(palette.ground) })
  for (const q of b.districts) {
    part(svg, 'rect', { x: -q.width / 2, y: -q.depth / 2, width: q.width, height: q.depth, transform: at(q), fill: hex(palette.paving), 'fill-opacity': 0.28 })
  }
  for (const r of b.roads) {
    part(svg, 'polyline', {
      points: r.points.map((p) => `${p.x},${p.z}`).join(' '),
      fill: 'none', stroke: hex(palette.road), 'stroke-width': r.width, 'stroke-linejoin': 'round',
    })
  }
  for (const q of b.districts) {
    const g = part(svg, 'g', { transform: at(q) })
    for (const p of q.plots) {
      const flat = p.kind === 'court' || p.kind === 'yard'
      const stone = p.kind === 'rampart' || p.kind === 'gateTower' || p.kind === 'gateArch' || p.kind === 'arena'
      const fill = p.kind === 'monument' ? accent : hex(flat ? palette.paving : stone ? palette.wall : palette.roof)
      part(g, 'rect', {
        x: -p.width / 2, y: -p.depth / 2, width: p.width, height: p.depth, transform: at(p), fill,
        rx: p.kind === 'arena' ? Math.min(p.width, p.depth) / 3 : p.kind === 'monument' ? Math.min(p.width, p.depth) / 2 : 0.4,
        ...(flat ? {} : { stroke: '#14110e', 'stroke-width': 0.5 }),
      })
    }
  }
  return svg
}

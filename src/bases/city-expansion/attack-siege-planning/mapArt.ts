// The planning map as SVG: the attackers' side at the bottom, the wall across, the base behind it. Pure strings made of
// our own numbers and names; nothing a player typed gets in here.
import { FACTION_COLORS } from '../../core/index.ts'
import {
  LANE_IDS, TARGET_IDS, TARGET_NAMES, along, fireAt, wayTo,
  type EngineKind, type LaneId, type PlanningSite, type Point,
} from './deploymentZones.ts'
import { INNER_GOALS, INNER_GOAL_TEXT, enginesOn, squadsOn, type AttackPlan, type InnerGoal, type PlanArmy } from './plan.ts'

/** Metres of the field, turned so that the attackers' left is on the left and the wall is up; the base above it is a sketch. */
export const VIEW = { width: 120, height: 170 } as const
const X = (x: number): number => Math.round((60 - x) * 10) / 10
const Y = (z: number): number => Math.round((VIEW.height - 80 - z) * 10) / 10
const at = (p: Point): string => `${X(p.x)} ${Y(p.z)}`
const path = (line: readonly Point[]): string => `M${line.map(at).join('L')}`

export const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`

/** How the ground is painted by the turrets that reach it: none, one, two, three and more. */
export const FIRE_COLORS: readonly string[] = ['#8f8a63', '#c49a45', '#d8712f', '#e2412f']
const INNER_AT: Readonly<Record<InnerGoal, { x: number; y: number }>> = {
  barracks: { x: 26, y: 13 }, auto: { x: 60, y: 13 }, forge: { x: 94, y: 13 },
}

/** 24 x 24, in the button's own colour. */
const icon = (d: string): string =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`
const SHAPES: Readonly<Record<EngineKind | 'squad', string>> = {
  squad: '<circle cx="12" cy="7" r="3.4"/><path d="M5 21c0-5 3-8 7-8s7 3 7 8z"/>',
  ram: '<path d="M2 14h15l4-2.5-4-2.5H2zM4 9l5-5 6 5"/><circle cx="6" cy="18" r="2.4"/><circle cx="14" cy="18" r="2.4"/>',
  catapult: '<path d="M3 17h18M7 17l5-8 4 8M12 9 4 4M2.5 6.5l4-4.5"/><circle cx="7" cy="20" r="2"/><circle cx="17" cy="20" r="2"/>',
}
export const ICONS: Readonly<Record<EngineKind | 'squad', string>> = {
  squad: icon(SHAPES.squad), ram: icon(SHAPES.ram), catapult: icon(SHAPES.catapult),
}

/** The key to the map, for screens with room for it. */
export const KEY: readonly { art: string; text: string }[] = [
  ...FIRE_COLORS.map((c, i) => ({ art: `<i style="--c:${c}"></i>`, text: i === 0 ? 'no turret reaches it' : i === 1 ? '1 turret' : i === 2 ? '2' : '3 or more' })),
  { art: '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1 1.5h8L5 9z" fill="#ff9a5c"/></svg>', text: 'turret' },
  { art: '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 2l6 6m0-6L2 8" stroke="#d9a3ff" stroke-width="2"/></svg>', text: 'likely trap' },
]

const text = (x: number, y: number, s: string, extra = ''): string =>
  `<text x="${x}" y="${y}" text-anchor="middle" font-size="5.6" font-weight="600" fill="#f3e6c8" stroke="#14110e" stroke-width="1.2" paint-order="stroke" ${extra}>${s}</text>`

/** What does not change with the plan: ground, roads by the fire on them, rocks, the wall, the turrets that stand. */
export function groundArt(site: PlanningSite): string {
  const { field } = site
  const out: string[] = []
  for (const o of field.obstacles) {
    if (o.kind === 'tower') continue
    out.push(`<path d="${path([o.a, { x: o.b.x + 0.01, z: o.b.z }])}" stroke="${o.kind === 'ridge' ? '#4a4634' : '#5b5748'}" stroke-width="${(o.radius * 2).toFixed(1)}"/>`)
  }
  for (const id of LANE_IDS) {
    const lane = field.lanes[id]
    out.push(`<path d="${path(lane.line)}" stroke="#4b4430" stroke-width="${lane.halfWidth * 2}" opacity=".75"/>`)
    const road = along(lane.line)
    for (let i = 1; i < road.length; i++) {
      const mid = { x: (road[i].x + road[i - 1].x) / 2, z: (road[i].z + road[i - 1].z) / 2 }
      const fire = Math.min(FIRE_COLORS.length - 1, fireAt(site, mid.x, mid.z))
      out.push(`<path d="${path([road[i - 1], road[i]])}" stroke="${FIRE_COLORS[fire]}" stroke-width="3"/>`)
    }
  }
  const face = Y(field.wall.faceZ)
  const c = FACTION_COLORS[site.brief.defender]
  // the base behind its wall
  out.push(`<path d="M0 0H${VIEW.width}V${face}H0z" fill="${hex(c.dark)}" opacity=".5" stroke="none"/>`)
  out.push(`<path d="M0 ${face - 2}H${VIEW.width}" stroke="#b9ad93" stroke-width="4" stroke-linecap="butt"/>`)
  for (const t of site.turrets) {
    out.push(`<g><circle cx="${X(t.x)}" cy="${Y(t.z)}" r="3.4" fill="#14110e" stroke="none"/><path d="M${X(t.x)} ${Y(t.z) + 2.4}l-2.2-3.8h4.4z" fill="#ff9a5c" stroke="none"/></g>`)
  }
  return `<g fill="none" stroke-linecap="round" stroke-linejoin="round">${out.join('')}</g>`
}

export interface MapState {
  plan: AttackPlan
  army: PlanArmy
  /** The road being looked at. */
  lane: LaneId
}

/** What the plan puts on the map. */
export function planArt(site: PlanningSite, { plan, army, lane: active }: MapState): string {
  const own = hex(FACTION_COLORS[site.brief.attacker].accent)
  const out: string[] = []
  // where each road can be pressed
  for (const id of LANE_IDS) {
    out.push(`<path data-lane="${id}" d="${path(site.field.lanes[id].line)}" fill="none" stroke="#fff" stroke-opacity="0" stroke-width="24"/>`)
  }
  for (const id of LANE_IDS) {
    const z = site.zones[id]
    const on = id === active
    out.push(`<rect data-lane="${id}" x="${X(z.area.maxX)}" y="${Y(z.area.maxZ)}" width="${z.area.maxX - z.area.minX}" height="${z.area.maxZ - z.area.minZ}" rx="2" fill="${own}" fill-opacity="${on ? 0.24 : 0.1}" stroke="${on ? '#ffd76a' : own}" stroke-width="${on ? 1.2 : 0.6}" stroke-dasharray="${on ? 'none' : '2 1.5'}"/>`)
  }
  const aimed = new Set(LANE_IDS.filter((l) => squadsOn(army, plan, l).length).map((l) => plan.lanes[l].target))
  for (const id of TARGET_IDS) {
    const t = site.targets[id]
    const hot = aimed.has(id)
    const can = site.zones[active].targets.includes(id)
    const w = t.halfWidth * 2
    out.push(`<g data-section="${id}"><rect x="${X(t.x) - 15}" y="${Y(t.z) - 11}" width="30" height="21" fill="#fff" fill-opacity="0"/>`
      + `<rect x="${X(t.x) - w / 2}" y="${Y(t.z) - 4.5}" width="${w}" height="5.5" rx="1" fill="${hot ? '#ff5c48' : id === 'gate' ? '#8a5a2c' : '#e9dcc0'}" stroke="${can ? '#ffd76a' : '#14110e'}" stroke-width="1"/>`
      + `${text(X(t.x), Y(t.z) - 6.5, TARGET_NAMES[id])}</g>`)
  }
  for (const id of LANE_IDS) {
    if (!squadsOn(army, plan, id).length) continue
    const way = wayTo(site, id, plan.lanes[id].target)
    const line = path(way.filter((p, i) => i === 0 || Math.hypot(p.x - way[i - 1].x, p.z - way[i - 1].z) > 1))
    out.push(`<path d="${line}" fill="none" stroke="#14110e" stroke-width="2.6" stroke-linejoin="round" pointer-events="none"/><path d="${line}" fill="none" stroke="${id === active ? '#ffd76a' : own}" stroke-width="1.4" stroke-linejoin="round" stroke-dasharray="${plan.lanes[id].march === 'rush' ? '3 2' : 'none'}" marker-end="url(#ebap-tip)" pointer-events="none"/>`)
  }
  for (const t of site.field.traps) {
    out.push(`<path d="M${X(t.x) - 1.8} ${Y(t.z) - 1.8}l3.6 3.6m0-3.6l-3.6 3.6" fill="none" stroke="#d9a3ff" stroke-width="1.3" stroke-linecap="round" pointer-events="none"/>`)
  }
  for (const id of LANE_IDS) {
    const zone = site.zones[id]
    squadsOn(army, plan, id).forEach((s, i) => {
      const p = zone.squads[i]
      out.push(`<circle data-lane="${id}" cx="${X(p.x)}" cy="${Y(p.z)}" r="2.9" fill="${own}" stroke="#14110e" stroke-width=".8"/><text data-lane="${id}" x="${X(p.x)}" y="${Y(p.z) + 1.5}" text-anchor="middle" font-size="4.2" font-weight="700" fill="#14110e">${s.id.replace('squad-', '')}</text>`)
    })
    let post = 0
    enginesOn(army, plan, id).forEach((e, i) => {
      const spots: Point[] = [zone.engines[i]]
      if (e.kind === 'catapult' && zone.posts[post]) spots.push(zone.posts[post++])
      spots.forEach((p, k) => out.push(`<g data-lane="${id}" transform="translate(${X(p.x) - 3.5} ${Y(p.z) - 3.5}) scale(.29)" fill="${k ? '#14110e' : 'none'}" stroke="#ffd76a" stroke-width="2.6" stroke-linejoin="round">${SHAPES[e.kind]}</g>`))
    })
  }
  // Stage 2: from every breach that is planned to what is taken first
  const goal = INNER_AT[plan.inner]
  for (const id of aimed) {
    const t = site.targets[id]
    out.push(`<path d="M${X(t.x)} ${Y(t.z) - 13}L${goal.x} ${goal.y + 5}" stroke="#ffd76a" stroke-width=".9" stroke-dasharray="1.5 1.5" pointer-events="none"/>`)
  }
  for (const id of INNER_GOALS) {
    const p = INNER_AT[id]
    const on = plan.inner === id
    out.push(`<g data-goal="${id}"><rect x="${p.x - 16}" y="${p.y - 11}" width="32" height="18" fill="#fff" fill-opacity="0"/>`
      + `<path d="M${p.x - 4} ${p.y + 3}v-5h2v-2h4v2h2v5z" fill="${on ? '#ffd76a' : '#b9ad93'}" stroke="#14110e" stroke-width=".7"/>${text(p.x, p.y - 5, INNER_GOAL_TEXT[id].name)}</g>`)
  }
  return out.join('')
}

export const mapSvg = (ground: string): string =>
  `<svg viewBox="0 0 ${VIEW.width} ${VIEW.height}" role="img" aria-label="The ground before the base: three roads, the wall, its turrets and your camp">`
  + `<defs><marker id="ebap-tip" viewBox="0 0 6 6" refX="4" refY="3" markerWidth="4" markerHeight="4" orient="auto"><path d="M0 0l6 3-6 3z" fill="#ffd76a"/></marker></defs>`
  + `${ground}<g class="ebap-live"></g></svg>`


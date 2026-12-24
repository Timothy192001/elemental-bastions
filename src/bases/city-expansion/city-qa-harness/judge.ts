// Measurements in, verdicts out. Pure.
import type { FactionId } from '../../core/index.ts'
import { QA_RULES, type CityQaBudget, type CityQaLook } from './config.ts'
import { colorGap } from './pixels.ts'
import type { CityQaCell, CityQaCheck, CityQaCrossCheck, CityQaShot } from './types.ts'

const verdict = (ok: boolean): 'pass' | 'fail' => (ok ? 'pass' : 'fail')
const pct = (v: number): string => `${(v * 100).toFixed(1)}%`
const count = (v: number): string => Math.round(v).toLocaleString('en-US')

export interface CellMeasure {
  shots: readonly CityQaShot[]
  frameP95: number
  timingJudged: boolean
  errors: readonly string[]
}

export function judgeCell(m: CellMeasure, budget: Readonly<CityQaBudget>, look: Readonly<CityQaLook>): CityQaCheck[] {
  const calls = Math.max(0, ...m.shots.map((s) => s.drawCalls))
  const tris = Math.max(0, ...m.shots.map((s) => s.triangles))
  const checks: CityQaCheck[] = [
    { id: 'draw calls', verdict: verdict(calls > 0 && calls <= budget.drawCalls), detail: `${count(calls)} of ${count(budget.drawCalls)}` },
    { id: 'triangles', verdict: verdict(tris > 0 && tris <= budget.triangles), detail: `${count(tris)} of ${count(budget.triangles)}` },
    {
      id: 'frame time',
      verdict: m.timingJudged ? verdict(m.frameP95 <= budget.frameMs) : 'skip',
      detail: m.timingJudged ? `${m.frameP95.toFixed(1)} ms of ${budget.frameMs.toFixed(1)}` : `${m.frameP95.toFixed(1)} ms in software, not judged`,
    },
    { id: 'WebGL', verdict: verdict(m.errors.length === 0), detail: m.errors[0]?.slice(0, 300) ?? 'no errors' },
  ]
  for (const { view, picture: p } of m.shots) {
    const wrong: string[] = []
    if (p.coverage < look.coverage) wrong.push(`city fills ${pct(p.coverage)}, at least ${pct(look.coverage)}`)
    if (p.detail < look.detail) wrong.push(`detail ${p.detail.toFixed(2)}, at least ${look.detail}`)
    if (p.flat > look.flat) wrong.push(`${pct(p.flat)} plain, at most ${pct(look.flat)}`)
    if (p.white > look.white) wrong.push(`${pct(p.white)} burnt out, at most ${pct(look.white)}`)
    if (p.black > look.black) wrong.push(`${pct(p.black)} black, at most ${pct(look.black)}`)
    checks.push({
      id: `look: ${view}`,
      verdict: verdict(wrong.length === 0),
      detail: wrong.join('; ') || `fills ${pct(p.coverage)}, detail ${p.detail.toFixed(1)}, ${pct(p.flat)} plain`,
    })
  }
  return checks
}

/** The biggest tier against the smallest, for each faction and viewport of one source. */
export function judgeGrowth(source: string, cells: readonly CityQaCell[]): CityQaCrossCheck[] {
  const out: CityQaCrossCheck[] = []
  const here = cells.filter((c) => c.source === source && c.status !== 'missing' && c.shots.length > 0)
  for (const small of here) {
    const same = here.filter((c) => c.faction === small.faction && c.viewport === small.viewport)
    if (same.some((c) => c.tier < small.tier)) continue
    const big = same.reduce((a, b) => (b.tier > a.tier ? b : a))
    if (big === small) continue
    const wide = big.span / Math.max(1e-6, small.span)
    const rich = big.triangles / Math.max(1, small.triangles)
    out.push({
      source,
      subject: `${small.faction} ${small.viewport}`,
      id: 'growth',
      verdict: verdict(Math.max(wide, rich) >= QA_RULES.growth),
      detail: `tier ${big.tier} is ${wide.toFixed(2)}x as wide and ${rich.toFixed(2)}x the triangles of tier ${small.tier}`,
    })
  }
  return out
}

/** Every two factions, from the air at one tier: they must not be the same city. */
export function judgeDistinct(source: string, cells: readonly CityQaCell[]): CityQaCrossCheck[] {
  const groups = new Map<string, { faction: FactionId; color: readonly number[] }[]>()
  for (const c of cells) {
    const shot = c.source === source ? c.shots.find((s) => s.view === 'aerial') : undefined
    if (!shot) continue
    const key = `tier ${c.tier} ${c.viewport}`
    const list = groups.get(key) ?? []
    list.push({ faction: c.faction, color: shot.picture.color })
    groups.set(key, list)
  }
  const out: CityQaCrossCheck[] = []
  for (const [subject, list] of groups) {
    let least = Infinity
    let pair = ''
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const gap = colorGap(list[i].color, list[j].color)
        if (gap < least) {
          least = gap
          pair = `${list[i].faction} and ${list[j].faction}`
        }
      }
    }
    if (pair) out.push({ source, subject, id: 'factions apart', verdict: verdict(least >= QA_RULES.distinct), detail: `closest are ${pair}, ${least.toFixed(1)} of ${QA_RULES.distinct}` })
  }
  return out
}

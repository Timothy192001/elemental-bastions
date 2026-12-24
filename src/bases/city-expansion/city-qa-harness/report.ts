// The report as text: a summary to read at a glance, then only what went wrong. Markdown. Pure.
import { TIER_NAMES } from './config.ts'
import type { CityQaReport } from './types.ts'

const count = (v: number): string => Math.round(v).toLocaleString('en-US')
/** Text from a shader log may hold anything a table cannot. */
const plain = (s: string): string => s.replace(/\s+/g, ' ').replaceAll('|', '/').trim()

export function formatCityQaReport(report: CityQaReport): string {
  const { totals, cross } = report
  const crossFailed = cross.filter((c) => c.verdict === 'fail')
  const out = [
    `# City QA: ${report.verdict.toUpperCase()}`,
    '',
    `Cities: ${totals.pass} passed, ${totals.fail} failed, ${totals.missing} missing. Checks across cities: ${cross.length - crossFailed.length} of ${cross.length} passed.`,
    `Seed ${report.seed}. Drawn by ${plain(report.gpu.name)}.`,
  ]
  if (!report.timingJudged) out.push('', '**Frame times are not judged:** this is a software renderer. Run it on a real phone for a verdict on 60 fps.')
  for (const source of new Set(report.cells.map((c) => c.source))) {
    out.push(
      '', `## ${source}`, '',
      '| Verdict | City | Picture | Draw calls | Triangles | Frame ms, median / p95 | Built in ms |',
      '| --- | --- | --- | --- | --- | --- | --- |',
    )
    for (const c of report.cells) {
      if (c.source !== source) continue
      const city = `${c.faction} ${c.tier} (${TIER_NAMES[c.tier]})`
      const numbers = c.shots.length
        ? `${count(c.drawCalls)} | ${count(c.triangles)} | ${c.frame.median.toFixed(1)} / ${c.frame.p95.toFixed(1)} | ${count(c.buildMs)}`
        : '- | - | - | -'
      out.push(`| ${c.status.toUpperCase()} | ${city} | ${c.viewport} | ${numbers} |`)
    }
  }
  const wrong = [
    ...report.cells.flatMap((c) => c.checks.filter((k) => k.verdict === 'fail').map((k) => `- ${c.source}, ${c.faction} ${c.tier}, ${c.viewport}: **${k.id}**: ${plain(k.detail)}`)),
    ...crossFailed.map((k) => `- ${k.source}, ${k.subject}: **${k.id}**: ${plain(k.detail)}`),
  ]
  if (wrong.length) out.push('', '## Failed', '', ...wrong)
  return `${out.join('\n')}\n`
}

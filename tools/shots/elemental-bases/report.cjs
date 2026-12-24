// The suite's results, pure: reads the PASS / FAIL / SKIP lines of a check, decides how a job went, writes the summary.
// A check that says nothing, stops half way or runs out of time is a failure, whatever lines came before.

/** @param {string} text @returns {{ result: 'PASS' | 'FAIL' | 'SKIP', what: string }[]} */
function readLines(text) {
  return text.split(/\r?\n/).flatMap((line) => {
    const m = /^(PASS|FAIL|SKIP) (.+)$/.exec(line.trim())
    return m ? [{ result: m[1], what: m[2].trim() }] : []
  })
}

/** How one job went. `end`: its exit code, or 'timeout'. */
function judge(job, text, end) {
  const lines = readLines(text)
  const of = (r) => lines.filter((l) => l.result === r)
  const failures = of('FAIL').map((l) => l.what)
  if (end === 'timeout') failures.push('ran out of time')
  else if (end !== 0 && !failures.length) failures.push(`stopped with exit code ${end}: ${text.trim().split('\n').slice(-1)[0] || 'no output'}`)
  else if (!lines.length) failures.push('checked nothing')
  const passed = of('PASS').length
  return {
    id: job.id, area: job.area, size: job.size, passed, failures,
    skipped: of('SKIP').map((l) => l.what),
    result: failures.length ? 'FAIL' : passed ? 'PASS' : 'SKIP',
  }
}

const cell = (s) => s.replace(/\|/g, '/').replace(/\s+/g, ' ').slice(0, 220)

/** The whole run as markdown: a table, then what failed and what this build does not have yet. */
function summary(results) {
  const n = (r) => results.filter((x) => x.result === r).length
  const pics = results.reduce((a, r) => a + (r.shots?.length ?? 0), 0)
  const out = [
    `# Elemental Bases QA: ${n('FAIL') ? 'FAIL' : n('PASS') ? 'PASS' : 'NOTHING CHECKED'}`, '',
    `${n('PASS')} passed, ${n('FAIL')} failed, ${n('SKIP')} skipped, ${pics} pictures.`, '',
    '| Check | Area | Screen | Result | Passed | Failed | Skipped | Pictures | Seconds |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    ...results.map((r) => `| ${r.id} | ${r.area} | ${r.size} | ${r.result} | ${r.passed} | ${r.failures.length} | ${r.skipped.length} | ${r.shots?.length ?? 0} | ${Math.round(r.seconds ?? 0)} |`),
  ]
  const list = (title, key) => {
    const rows = results.flatMap((r) => r[key].map((w) => `- ${r.id} (${r.size}): ${cell(w)}`))
    if (rows.length) out.push('', `## ${title}`, '', ...rows)
  }
  list('Failed', 'failures')
  list('Not in this build, so not checked', 'skipped')
  return out.join('\n') + '\n'
}

/** 0 only when something was checked and nothing failed. */
const exitCode = (results) => (results.some((r) => r.result === 'FAIL') || !results.some((r) => r.result === 'PASS') ? 1 : 0)

module.exports = { readLines, judge, summary, exitCode }

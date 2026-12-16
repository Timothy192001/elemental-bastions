// Dev: keeps one Arena Duel page open and runs JS files dropped in /tmp/arena-cmd/<n>.js (evaluated in the page;
// the result goes to <n>.out; the special line "//shot path.png" at the top takes a screenshot after). Stop with /tmp/arena-cmd/quit.
const { startMatch } = require('./combat-common.cjs')
const fs = require('fs')
;(async () => {
  const dir = process.env.DIR || '/tmp/arena-cmd'
  fs.mkdirSync(dir, { recursive: true })
  for (const f of fs.readdirSync(dir)) fs.unlinkSync(`${dir}/${f}`)
  const run = await startMatch({ element: 'earth', map: 'steppe', mode: 'arena', quality: process.env.QUALITY || 'medium', port: Number(process.env.PORT || 47403), duel: { foe: 'water', rounds: 3, standoff: false, dojo: null } })
  const { page } = run
  await page.evaluate(() => window.__bastions.duelSetup({ standoff: false }))
  fs.writeFileSync(`${dir}/ready`, 'ok')
  const done = new Set()
  for (;;) {
    if (fs.existsSync(`${dir}/quit`)) break
    for (const f of fs.readdirSync(dir).filter((x) => /^\d+\.js$/.test(x)).sort()) {
      if (done.has(f)) continue
      done.add(f)
      let src = fs.readFileSync(`${dir}/${f}`, 'utf8')
            let out
      const vp = src.match(/^\/\/viewport (\d+)x(\d+)/)
      if (vp) { await page.setViewportSize({ width: +vp[1], height: +vp[2] }); src = src.replace(/^\/\/viewport .*\n/, '') }
      const m2 = src.match(/^\/\/shot (\S+)/)
      try {
        out = await page.evaluate(`(async()=>{${src.replace(/^\/\/shot .*\n/, '')}})()`)
        if (m2) await page.screenshot({ path: m2[1], timeout: 400000 })
        out = JSON.stringify(out) ?? 'undefined'
      } catch (e) { out = 'ERR ' + e.message }
      fs.writeFileSync(`${dir}/${f.replace('.js', '.out')}`, out)
    }
    await new Promise((r) => setTimeout(r, 300))
  }
  await run.close()
})()

// usage: node startup.cjs <army: standard|25|50> [teams]  -- how long the page stalls when a match starts:
// the longest main-thread tasks in the first seconds, and where the time goes (CPU profile).
const { chromium } = require('playwright')
const army = process.argv[2] === 'standard' || !process.argv[2] ? 'standard' : +process.argv[2]
const teams = process.argv[3] || 'ffa'
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 422, height: 195 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.addInitScript(([army, teams]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
    localStorage.setItem('eb_match', JSON.stringify({ mode: 'siege', teams, army }))
    window.__long = []
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push([Math.round(e.startTime), Math.round(e.duration)]) }).observe({ type: 'longtask', buffered: true })
  }, [army, teams])
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47321}/`)
  await p.waitForFunction(() => window.__bastions)
  await p.waitForTimeout(4000)
  const warmT0 = Date.now()
  if (process.env.WARM) await p.waitForFunction(() => window.__bastions.warmed && window.__bastions.warmed(), null, { timeout: 120000 }).catch(() => {})
  const warmS = Math.round((Date.now() - warmT0) / 1000)
  const c = await p.context().newCDPSession(p)
  await c.send('Profiler.enable'); await c.send('Profiler.setSamplingInterval', { interval: 500 }); await c.send('Profiler.start')
  await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
  const t0 = await p.evaluate(() => { window.__long.length = 0; const t = performance.now(); document.querySelector('#choices .choice[data-faction="fire"]').click(); document.querySelector('.ebq-start').click(); return t })
  await p.waitForTimeout(+(process.env.WAIT || 25000))
  const { profile } = await c.send('Profiler.stop')
  const long = await p.evaluate(() => window.__long)
  const info = await p.evaluate(() => ({ fighters: window.__bastions.snapshot().soldiers.length, state: window.__bastions.snapshot().state }))
  const byId = new Map(profile.nodes.map((n) => [n.id, n])); const parent = new Map()
  for (const n of profile.nodes) for (const ch of n.children || []) parent.set(ch, n.id)
  const cnt = new Map(); profile.samples.forEach((id, i) => cnt.set(id, (cnt.get(id) || 0) + (profile.timeDeltas[i] || 0)))
  const incl = new Map(); let total = 0
  for (const [id, t] of cnt) {
    if ((byId.get(id).callFrame.functionName || '') === '(idle)') continue
    total += t; const seen = new Set(); let cur = id
    while (cur !== undefined) { const f = byId.get(cur).callFrame.functionName || '(anon)'; if (!seen.has(f)) { incl.set(f, (incl.get(f) || 0) + t); seen.add(f) } cur = parent.get(cur) }
  }
  const top = [...incl].sort((a, b) => b[1] - a[1]).slice(0, +(process.env.TOP || 40)).map(([k, v]) => `${Math.round(v / 1000)}ms ${k}`)
  const sum = long.reduce((a, l) => a + l[1], 0)
  console.log(JSON.stringify({ warmS, army, teams, fighters: info.fighters, state: info.state, longTasks: long.length, longTotalMs: sum, longest: long.sort((a, b) => b[1] - a[1]).slice(0, 6).map(([t, d]) => [t - Math.round(t0), d]), busyMs: Math.round(total / 1000), errors }))
  console.log(top.join('\n'))
  await b.close()
})()

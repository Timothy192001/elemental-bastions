// usage: node tools/shots/profile.cjs [armySize] [warmSeconds] [mode]   (TEAMS=ffa|duo|solo, Q=low|medium|high)
// Speed work: plays a real match, then records a CPU profile of (a) 10 s of game logic (advanceSim) and
// (b) 30 drawn frames, and prints the functions with the most self time in each, plus frameCost's split.
// Writes shots/profile-sim.cpuprofile and shots/profile-frame.cpuprofile (open them in Chrome's Performance tab).
const { chromium } = require('playwright')
const fs = require('fs')
const size = Number(process.argv[2] || 100)
const warm = Number(process.argv[3] || 20)
const mode = process.argv[4] || 'siege'
function top(profile, n) {
  const self = new Map()
  const byId = new Map(profile.nodes.map((x) => [x.id, x]))
  const dt = profile.timeDeltas
  const ticks = new Map()
  profile.samples.forEach((id, i) => ticks.set(id, (ticks.get(id) || 0) + (dt[i] || 0)))
  let total = 0
  for (const [id, us] of ticks) {
    const f = byId.get(id).callFrame
    const key = `${f.functionName || '(anon)'} ${(f.url || '').split('/').pop()}:${f.lineNumber + 1}`
    self.set(key, (self.get(key) || 0) + us)
    total += us
  }
  // total (self + everything it calls) per function, counted once per sample even if it recurses
  const parent = new Map()
  for (const x of profile.nodes) for (const c of x.children || []) parent.set(c, x.id)
  const incl = new Map()
  for (const [id, us] of ticks) {
    const seen = new Set()
    for (let at = id; at !== undefined; at = parent.get(at)) {
      const f = byId.get(at).callFrame
      if (!f.url.includes('/src/')) continue
      const key = `${f.functionName || '(anon)'} ${(f.url || '').split('/').pop().split('?')[0]}:${f.lineNumber + 1}`
      if (seen.has(key)) continue
      seen.add(key)
      incl.set(key, (incl.get(key) || 0) + us)
    }
  }
  const inclTop = [...incl].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, us]) => `${(us / 1000).toFixed(1).padStart(8)} ms  ${k}`)
  return { inclTop, total: +(total / 1000).toFixed(0), top: [...self].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, us]) => `${(us / 1000).toFixed(1).padStart(8)} ms ${(100 * us / total).toFixed(1).padStart(5)}%  ${k}`) }
}
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 844, height: 390 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  // SEED=n: Math.random from a fixed seed, so the same code plays the same battle (before / after comparisons)
  if (process.env.SEED) await p.addInitScript((seed) => {
    let a = seed >>> 0
    Math.random = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  }, Number(process.env.SEED))
  await p.addInitScript(([size, mode, q, teams]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
    localStorage.setItem('eb_match', JSON.stringify({ mode, teams, army: size === 5 ? 'standard' : size }))
  }, [size, mode, process.env.Q || 'low', process.env.TEAMS || 'ffa'])
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47321}/`)
  await p.waitForFunction(() => window.__bastions)
  await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
  await p.click('#choices .choice[data-faction="fire"]', { timeout: 180000 })
  await p.click('.ebq-start', { timeout: 180000 })
  await p.evaluate(() => { window.__bastions.skipIntro(); window.__bastions.freezeSim(true) })
  for (let i = 0; i < 200; i++) {
    const c = await p.evaluate(() => window.__bastions.crowdInfo())
    if (c.baked.length === 4) break
    await p.waitForTimeout(500)
  }
  for (let t = 0; t < warm; t += 5) { await p.evaluate(() => window.__bastions.advanceSim(5)); await p.evaluate(() => window.__bastions.frameCost(1, false)) }
  const cdp = await p.context().newCDPSession(p)
  await cdp.send('Profiler.enable')
  await cdp.send('Profiler.setSamplingInterval', { interval: 200 })
  await cdp.send('Profiler.start')
  const simMs = await p.evaluate(() => { const t0 = performance.now(); window.__bastions.advanceSim(10); return performance.now() - t0 })
  const sim = (await cdp.send('Profiler.stop')).profile
  await cdp.send('Profiler.start')
  const cost = await p.evaluate(() => window.__bastions.frameCost(30, false))
  const frame = (await cdp.send('Profiler.stop')).profile
  fs.writeFileSync('shots/profile-sim.cpuprofile', JSON.stringify(sim))
  fs.writeFileSync('shots/profile-frame.cpuprofile', JSON.stringify(frame))
  const n = Number(process.env.TOP || 30)
  // a fingerprint of the battle (who is where), to see that a speed change did not change the game
  const battle = await p.evaluate(() => window.__bastions.battlePrint())
  console.log(JSON.stringify({ size, battle, alive: cost.alive, simMsPer10s: +simMs.toFixed(0), frameCost: { sim: cost.sim, visuals: cost.visuals, render: cost.render, calls: cost.calls } }))
  const s = top(sim, n); console.log(`--- game logic, 10 s (${s.total} ms sampled)\n` + s.top.join('\n') + '\n--- game logic, total per function (with what it calls)\n' + s.inclTop.join('\n'))
  const f = top(frame, n); console.log(`--- 30 frames (${f.total} ms sampled)\n` + f.top.join('\n') + '\n--- 30 frames, total per function (game code)\n' + f.inclTop.join('\n'))
  console.log(JSON.stringify({ errors }))
  await b.close()
})()

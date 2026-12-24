// Siege benchmark on an emulated phone: 844x390, touch, processor slowed THROTTLE times (4: a mid-range phone).
//   npm run dev            (in another terminal)
//   node src/bases/perf/lab/bench.cjs
// For each case: script time and draw submission a frame, the frame rate the two together leave on a 60 Hz screen (a frame
// that is late waits for the next refresh), draw calls and triangles against the tier's limits. The cases take turns, ROUNDS
// times, so other work on this machine falls on all of them. FAIL when a paced case is under 54 a second or over a limit.
// The graphics card's own time is not in it, nor the driver's: a machine without one draws by software, so nothing is drawn
// while it measures. Judge that on a real phone, with ?run. `live` is drawn, by whatever this machine has.
// env: PORT (47321), THROTTLE (4), ROUNDS (3), FRAMES (80 a round), SHOT=<jpg>
const { chromium } = require('playwright')
const env = process.env
// [tier, soldiers, paced, camera in the breach]; unpaced: as it is without this module
const CASES = [['medium', 300, false, false], ['medium', 300, true, false], ['medium', 300, false, true], ['medium', 300, true, true], ['low', 200, true, true], ['medium', 520, false, true], ['medium', 520, true, true]]
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: env.SHOT ? 2 : 1 })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto(`http://127.0.0.1:${env.PORT || 47321}/src/bases/perf/lab/index.html`, { timeout: 60000 })
  await p.waitForFunction(() => window.lab, null, { timeout: 60000 })
  await p.evaluate(() => window.lab.load())
  const shot = async () => {
    await p.evaluate(() => { window.lab.setup('medium', 300, true, true); window.lab.run(12) })
    console.log('live', JSON.stringify(await p.evaluate(() => window.lab.live(4))))
    console.log('audit', JSON.stringify(await p.evaluate(() => window.lab.audit())))
    if (env.SHOT) await p.screenshot({ path: env.SHOT, quality: 85, type: 'jpeg' })
  }
  const cdp = await p.context().newCDPSession(p)
  const slow = (rate) => cdp.send('Emulation.setCPUThrottlingRate', { rate })
  const limits = await p.evaluate(async () => (await import('/src/bases/perf/index.ts')).SIEGE_LIMITS)
  const all = CASES.map(() => ({ script: [], submit: [], calls: 0, tris: 0 }))
  for (let round = 0; round < Number(env.ROUNDS || 3); round++) {
    for (const [k, c] of CASES.entries()) {
      // (only what is measured is slowed)
      await p.evaluate((c) => { window.lab.setup(...c); window.lab.run(12) }, c)
      await slow(Number(env.THROTTLE || 4))
      const r = await p.evaluate((f) => { window.lab.bench(20); return window.lab.bench(f) }, Number(env.FRAMES || 80))
      await slow(1)
      const a = all[k]
      all[k] = { ...r, script: a.script.concat(r.script), submit: a.submit.concat(r.submit), calls: Math.max(a.calls, r.calls), tris: Math.max(a.tris, r.tris) }
    }
  }
  let bad = 0
  const pc = (l) => { const s = [...l].sort((x, y) => x - y); return [0.5, 0.95].map((q) => +s[Math.floor(s.length * q)].toFixed(1)) }
  for (const [k, [tier, n, paced, breach]] of CASES.entries()) {
    const r = all[k], L = limits[tier]
    const total = r.script.map((x, i) => x + r.submit[i])
    const tick = 1000 / 60
    const fps = +((60 * total.length) / total.reduce((s, t) => s + Math.max(1, Math.ceil(t / tick)), 0)).toFixed(1)
    // (520 is more than a phone's tier allows: shown to see how it bends, not judged)
    const judged = paced && n <= L.soldiers
    const ok = fps >= 54 && r.calls <= L.drawCalls && r.tris <= L.triangles
    if (judged && !ok) bad++
    console.log(judged ? (ok ? 'PASS' : 'FAIL') : '  --', tier, n, breach ? 'breach' : 'wall  ', paced ? 'paced  ' : 'as it was', JSON.stringify({ ...r, script: pc(r.script), submit: pc(r.submit), fps }))
  }
  await shot()
  console.log('errors', errors.length, errors.slice(0, 3))
  await b.close()
  process.exit(bad || errors.length ? 1 : 0)
})()

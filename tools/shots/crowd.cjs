// usage: node crowd.cjs 5 25 50 100   -- soldiers per bastion to test (all four bastions get that many)
// For each size: fills the armies (hook crowd), lets them fight, then times the sim, the main-thread
// work per frame, draw calls and memory. PORT env picks the server (default 47321, the built game).
const { chromium } = require('playwright')
const sizes = process.argv.slice(2).map(Number)
;(async () => {
  const out = []
  for (const n of sizes) {
    const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-precise-memory-info'] })
    const p = await b.newPage({ viewport: { width: +(process.env.W || 844), height: +(process.env.H || 390) }, deviceScaleFactor: +(process.env.DSF || 1) })
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
    await p.addInitScript(() => {
      try { localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('eb_settings', JSON.stringify({ quality: process.env?.Q || 'medium' })) } catch {}
      // time every animation-frame callback (main-thread work per frame)
      const raf = window.requestAnimationFrame.bind(window)
      window.__cb = []
      window.requestAnimationFrame = (f) => raf((t) => { const t0 = performance.now(); f(t); window.__cb.push(performance.now() - t0) })
    })
    const step = (s) => process.env.DEBUG && console.error(new Date().toISOString().slice(11, 19), s)
    await p.goto(`http://127.0.0.1:${process.env.PORT || 47321}/`)
    await p.waitForFunction(() => window.__bastions)
    await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
    await p.evaluate(() => document.querySelector('#choices .choice[data-faction="fire"]').click())
    await p.evaluate(() => document.querySelector('.ebq-start').click())
    await p.evaluate(([on, k]) => { window.__bastions.bigArmy(on); window.__bastions.lodScale(k) }, [process.env.SAVE !== '0', +(process.env.LODK || 1)])
    await p.evaluate(() => window.__bastions.skipIntro())
    const frames = (k) => p.evaluate((k) => new Promise((res) => { let i = 0; const f = () => { if (++i >= k) res(); else requestAnimationFrame(f) }; requestAnimationFrame(f) }), k)
    await frames(20)
    await p.evaluate(() => window.__bastions.advanceSim(4))
    step('crowd'); const fighters = await p.evaluate((n) => window.__bastions.crowd(n), n)
    // let the soldier models load, then march them into each other
    await frames(60)
    await p.waitForTimeout(3000)
    await p.evaluate((n) => { window.__bastions.advanceSim(25); window.__bastions.crowd(n); window.__bastions.advanceSim(5) }, n)
    await frames(30)
    step('sims'); const sims = []
    for (let r = 0; r < 3; r++) sims.push(await p.evaluate((n) => { window.__bastions.crowd(n); const t0 = performance.now(); window.__bastions.advanceSim(10); return performance.now() - t0 }, n))
    await p.evaluate((n) => window.__bastions.crowd(n), n)
    await frames(20)
    step('frames'); await p.evaluate(() => { window.__cb.length = 0 })
    const t0 = Date.now()
    await frames(+(process.env.F || 150))
    const wall = (Date.now() - t0) / +(process.env.F || 150)
    const cb = await p.evaluate(() => window.__cb.slice().sort((a, b) => a - b))
    const info = await p.evaluate(() => ({ draw: window.__bastions.drawInfo(), perf: window.__bastions.perfInfo(), heap: performance.memory ? performance.memory.usedJSHeapSize : 0, alive: window.__bastions.snapshot().soldiers.filter((s) => s.alive).length }))
    await p.screenshot({ path: `shots/crowd-${n}.png` })
    const row = {
      perBastion: n, savings: process.env.SAVE !== '0', fighters, alive: info.alive,
      simMsPer10s: Math.round(sims.sort((a, b) => a - b)[1]),
      frameCpuMedian: +cb[Math.floor(cb.length / 2)].toFixed(1), frameCpuP95: +cb[Math.floor(cb.length * 0.95)].toFixed(1),
      wallMsPerFrame: +wall.toFixed(1),
      calls: info.draw.calls, tris: info.draw.triangles, captainCalls: info.perf.captainCalls, captainTris: info.perf.captainTris, lods: info.perf.captainLods,
      heapMB: Math.round(info.heap / 1e6), errors: errors.slice(0, 3),
    }
    console.log(JSON.stringify(row))
    out.push(row)
    await b.close()
  }
})()

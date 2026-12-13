// What one post pass costs (look plan Step 13.2): a fixed view looking toward the sun (so the sun shafts do
// their work), with an army filling the field, timed with the pass on and off in turn (frameCost, no sim).
// usage: node pass-cost.cjs [pass] [quality]    pass from lookInfo().passes (default sunShafts), quality medium
// env: PORT (default 47321), PAIRS (on / off pairs, default 8), FRAMES (frames per block, default 30), TOD, PHONE=1
// Needs a server (npm run dev, or vite preview of a build). Milliseconds are software WebGL: compare, don't quote.
const { chromium } = require('playwright')

const pass = process.argv[2] || 'sunShafts'
const quality = process.argv[3] || 'medium'
const PORT = process.env.PORT || 47321
const PAIRS = Number(process.env.PAIRS || 8)
const FRAMES = Number(process.env.FRAMES || 30)
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b)
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2
}

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext(process.env.PHONE ? { viewport: { width: 844, height: 390 }, hasTouch: true } : { viewport: { width: 1280, height: 720 } })
  const p = await ctx.newPage()
  const errors = []
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text().slice(0, 200)) })
  await p.addInitScript((Q) => {
    try {
      localStorage.setItem('eb_tutorial_seen', '1')
      localStorage.setItem('eb_settings', JSON.stringify({ quality: Q }))
      localStorage.setItem('eb_match', JSON.stringify({ map: 'bastions', mode: 'siege', teams: 'ffa', army: 50 }))
    } catch {}
  }, quality)
  await p.goto(`http://127.0.0.1:${PORT}/`)
  await p.waitForFunction(() => window.__bastions, null, { timeout: 300000 })
  // the mode-first menu (merged from main): pick the side through the hook
  await p.waitForFunction((e) => !!window.__bastions && window.__bastions.menuSide(e), 'fire', { timeout: 300000, polling: 200 })
  await p.click('.ebq-start', { timeout: 300000 })
  await p.waitForFunction(() => window.__bastions.snapshot().state === 'play', null, { timeout: 600000, polling: 200 })
  const B = (f, a) => p.evaluate(f, a)
  if (process.env.TOD) await B((t) => window.__bastions.timeOfDay(t), process.env.TOD)
  await B(() => {
    const h = window.__bastions
    h.skipIntro()
    h.army(30)
    h.stillFoes(3600)
    h.warp(0, -34)
    h.freezeSim(true)
  })
  // look toward the sun, a little above the horizon, from head height
  const dir = await B(() => window.__bastions.lookInfo().sunDir)
  const flat = Math.hypot(dir[0], dir[2]) || 1
  await B(([dx, dz]) => window.__bastions.pinCamera([0, 1.8, -34], [dx * 60, 8, -34 + dz * 60]), [dir[0] / flat, dir[2] / flat])
  await B(() => window.__bastions.frameCost(20, false))
  const on = []
  const off = []
  let found = 0
  for (let i = 0; i < PAIRS; i++) {
    for (const state of i % 2 ? [false, true] : [true, false]) {
      found = await B(([n, s]) => window.__bastions.passOn(n, s), [pass, state])
      await B((f) => window.__bastions.frameCost(5, false), FRAMES)
      const c = await B((f) => window.__bastions.frameCost(f, false), FRAMES)
      ;(state ? on : off).push(c.render)
    }
  }
  await B((n) => window.__bastions.passOn(n, true), pass)
  const info = await B(() => window.__bastions.lookInfo())
  const mOn = median(on)
  const mOff = median(off)
  console.log(JSON.stringify({ pass, quality, found, passes: info.passes, renderOn: +mOn.toFixed(2), renderOff: +mOff.toFixed(2), cost: +(mOn - mOff).toFixed(2), on: on.map((v) => +v.toFixed(2)), off: off.map((v) => +v.toFixed(2)), errors }))
  await browser.close()
})()

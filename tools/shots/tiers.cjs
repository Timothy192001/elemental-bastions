// Quality tier audit (look-and-move plan, Step 6): what each tier turns on, read live from the game (lookInfo), and
// whether Auto quality settles instead of bouncing between tiers.
// usage: node tiers.cjs [map]     env: PORT (default 47321), PHONE=1 (a touch phone: Auto starts at Medium, never rises)
// Prints one JSON line per tier, then the Auto checks:
//   steady   20 s at 50 fps (between the drop and rise lines): no change of tier
//   bounce   60 s switching between 40 and 60 fps every 6 s: at most 3 changes (perf.ts MAX_BOUNCES_PER_MIN)
//   real     20 s of real frames in this browser (software WebGL, very slow): Auto steps down and stays down
const { chromium } = require('playwright')

const map = process.argv[2] || 'bastions'
const MODE = { bastions: 'siege', 'ruined-plain': 'stand', 'hollow-citadel': 'assault' }[map] || 'siege'
const PORT = process.env.PORT || 47321

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext(process.env.PHONE ? { viewport: { width: 844, height: 390 }, hasTouch: true } : { viewport: { width: 1280, height: 720 } })
  const p = await ctx.newPage()
  const errors = []
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  await p.addInitScript(([M, MODE]) => {
    try {
      localStorage.setItem('eb_tutorial_seen', '1')
      localStorage.setItem('eb_settings', JSON.stringify({ quality: 'auto' }))
      localStorage.setItem('eb_match', JSON.stringify({ map: M, mode: MODE }))
    } catch {}
  }, [map, MODE])
  await p.goto(`http://127.0.0.1:${PORT}/`)
  await p.waitForFunction(() => window.__bastions, null, { timeout: 300000 })
  await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
  await p.click('#choices .choice[data-faction="earth"]', { timeout: 300000 })
  await p.click('.ebq-start', { timeout: 300000 })
  await p.waitForFunction(() => window.__bastions.snapshot().state === 'play', null, { timeout: 600000, polling: 200 })
  const B = (f, a) => p.evaluate(f, a)
  await B(() => window.__bastions.skipIntro())
  const tiers = {}
  for (const q of ['low', 'medium', 'high']) {
    await B((q) => window.__bastions.setQuality(q), q)
    await B(() => window.__bastions.frameCost(3, false))
    tiers[q] = await B(() => window.__bastions.lookInfo())
    console.log(JSON.stringify(tiers[q]))
  }
  // Auto, driven by fake frame times (perf.frame) so the result does not depend on this machine's speed
  const auto = {}
  await B(() => window.__bastions.setQuality('auto'))
  await B(() => { window.__bastions.setQuality('high'); window.__bastions.setQuality('auto'); window.__bastions.clearTierLog() })
  await B(() => window.__bastions.advancePerf(20, 50))
  auto.steady = (await B(() => window.__bastions.perfInfo().tierLog)).length
  await B(() => window.__bastions.clearTierLog())
  for (let i = 0; i < 5; i++) {
    await B(() => window.__bastions.advancePerf(6, 40))
    await B(() => window.__bastions.advancePerf(6, 60))
  }
  const bounceLog = await B(() => window.__bastions.perfInfo().tierLog)
  auto.bounce = bounceLog.length
  // real frames: whatever this browser manages for 20 s
  await B(() => window.__bastions.clearTierLog())
  await B(() => new Promise((res) => { const t0 = performance.now(); const f = (now) => (now - t0 < 20000 ? requestAnimationFrame(f) : res()); requestAnimationFrame(f) }))
  const realLog = await B(() => window.__bastions.perfInfo().tierLog)
  const ends = realLog.length ? realLog[realLog.length - 1].tier : await B(() => window.__bastions.lookInfo().tier)
  const ups = realLog.filter((e, i) => i > 0 && ['low', 'medium', 'high'].indexOf(e.tier) > ['low', 'medium', 'high'].indexOf(realLog[i - 1].tier)).length
  auto.real = { changes: realLog.map((e) => `${e.sec.toFixed(1)}s ${e.tier}`), endsAt: ends, stepsUp: ups }
  const ok = auto.steady === 0 && auto.bounce <= 3 && ups === 0
  console.log(JSON.stringify({ auto, bounceLog, ok, errors }))
  await browser.close()
  process.exit(ok && !errors.length ? 0 : 1)
})().catch((e) => {
  console.error(e)
  process.exit(1)
})

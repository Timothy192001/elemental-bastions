// usage: node loadtime.cjs -- look plan Step 82: time from pressing Start to the first frame of play on each map, a
// fresh page per map (so no cache of the last match helps). Software WebGL, so compare two builds in one session, not
// phones. env PORT (a built game), MAPS (comma list; default all four), QUALITY (default medium), ROUNDS (default 2;
// the fastest of the rounds is kept).
const { chromium } = require('playwright')
const PORT = process.env.PORT || 47321
const MODE = { bastions: 'siege', 'ruined-plain': 'stand', 'hollow-citadel': 'assault', 'kagami-caldera': 'conquest' }
const MAPS = (process.env.MAPS || Object.keys(MODE).join(',')).split(',')
const QUALITY = process.env.QUALITY || 'medium'
const ROUNDS = +(process.env.ROUNDS || 2)

;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const out = {}
  for (let r = 0; r < ROUNDS; r++) {
    for (const map of MAPS) {
      const ctx = await b.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true })
      const p = await ctx.newPage()
      const errors = []
      p.on('pageerror', (e) => errors.push(e.message))
      await p.addInitScript(([Q, M, MODE]) => {
        localStorage.setItem('eb_tutorial_seen', '1')
        localStorage.setItem('eb_settings', JSON.stringify({ quality: Q }))
        localStorage.setItem('eb_match', JSON.stringify({ map: M, mode: MODE }))
      }, [QUALITY, map, MODE[map] || 'siege'])
      await p.goto(`http://127.0.0.1:${PORT}/`)
      await p.waitForFunction(() => window.__bastions, null, { timeout: 300000 })
      // the mode-first menu (merged from main): pick the side through the hook
  await p.waitForFunction((e) => !!window.__bastions && window.__bastions.menuSide(e), 'earth', { timeout: 120000, polling: 200 })
      const t0 = Date.now()
      await p.click('.ebq-start', { timeout: 120000 })
      await p.waitForFunction(() => window.__bastions.snapshot().state === 'play', null, { timeout: 900000, polling: 100 })
      // the first frame of play: two animation frames after the state turns to play
      await p.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res))))
      const s = (Date.now() - t0) / 1000
      const actual = await p.evaluate(() => window.__bastions.mapInfo ? window.__bastions.mapInfo().id : '?').catch(() => '?')
      console.log(`round ${r + 1} ${map} (${actual}): ${s.toFixed(1)} s${errors.length ? ' errors ' + errors.join(' | ') : ''}`)
      out[map] = Math.min(out[map] ?? Infinity, s)
      await ctx.close()
    }
  }
  console.log('fastest ' + JSON.stringify(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, +v.toFixed(1)]))))
  await b.close()
})()

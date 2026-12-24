// Mobile pass: plays match after match on an emulated phone and checks that nothing piles up between them: what the
// graphics card holds (geometries, textures, shader programs), objects in the scene, skeletons' bone textures, the JS
// heap after a full collection, and the page's own elements. Every lap plays the same matches, so from the second lap on
// each must come back to what it was a lap before.
// env: ROOT (dist), PORT (47610), LAPS (3), QUALITY (auto), MATCHES="mode:map:element:foe,..." ; FAIL lines set the exit code
const { chromium } = require('playwright')
const { serve } = require('./phone-common.cjs')
const env = process.env
const LIST = (env.MATCHES || 'trial2:tide-meadow:earth:water,trial:drowned-field:fire:air,duel:ruined-plain:water:earth').split(',').map((s) => s.split(':'))

;(async () => {
  const server = await serve(Number(env.PORT || 47610), env.ROOT)
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 667, height: 375 }, isMobile: true, hasTouch: true })
  const cdp = await page.context().newCDPSession(page)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript((q) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', '{"faction":"stone"}') // (else the Faction Picker asks first)
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
    // what is uploaded and not given back, straight from WebGL (three.js's own count misses bone textures' owners)
    const P = WebGL2RenderingContext.prototype
    const n = (window.__gl = { textures: 0, buffers: 0, targets: 0, vaos: 0 })
    for (const [k, make, free] of [['textures', 'createTexture', 'deleteTexture'], ['buffers', 'createBuffer', 'deleteBuffer'], ['targets', 'createFramebuffer', 'deleteFramebuffer'], ['vaos', 'createVertexArray', 'deleteVertexArray']]) {
      const a = P[make], b = P[free]
      P[make] = function () { n[k]++; return a.apply(this, arguments) }
      P[free] = function (x) { if (x) n[k]--; return b.apply(this, arguments) }
    }
  }, env.QUALITY || 'auto')
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up && window.__bastions.warmed(), null, { timeout: 900000, polling: 500 })
  const rows = []
  for (let lap = 0; lap < Number(env.LAPS || 3); lap++) for (const [i, [mode, map, el, foe]] of LIST.entries()) {
    await page.evaluate(([mode, map, el, foe]) => window.__bastions.startMode(el, { mode, map, teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', duel: { foe, rounds: 1, standoff: false, dojo: false } }), [mode, map, el, foe])
    await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { timeout: 900000, polling: 250 })
    await page.evaluate(() => { const H = window.__bastions; H.skipIntro(); for (let i = 0; i < 24; i++) H.advanceSim(0.5, 1 / 30) })
    await page.evaluate(() => window.__bastions.frameCost(2, false))
    await cdp.send('HeapProfiler.collectGarbage')
    const heap = await cdp.send('Runtime.getHeapUsage')
    const r = await page.evaluate(() => {
      const H = window.__bastions, m = H.mapInfo(), d = H.drawInfo()
      return { state: H.snapshot().state, scene: m.scene, geometries: m.geometries, textures: m.textures, programs: d.programs, dom: document.querySelectorAll('*').length, ...window.__gl }
    })
    rows.push({ lap, slot: i, match: `${mode} ${el}/${foe}`, heapMB: +(heap.usedSize / 1048576).toFixed(1), ...r })
    console.log(JSON.stringify(rows.at(-1)))
    await page.evaluate(() => window.__bastions.forceEnd('win'))
    await page.waitForFunction(() => window.__bastions.snapshot().state === 'end' || document.body.dataset.state === 'end' || document.querySelector('#resetup')?.offsetParent, null, { timeout: 300000, polling: 200 })
  }
  // the first lap builds pools once; after that nothing may grow (a few are allowed: a pool filling a moment later)
  let bad = 0
  const last = rows.at(-1).lap
  if (last >= 2) for (const [i, m] of LIST.entries()) {
    const a = rows.find((r) => r.lap === 1 && r.slot === i), b = rows.find((r) => r.lap === last && r.slot === i)
    for (const [k, most] of Object.entries({ geometries: 6, textures: 6, programs: 2, scene: 20, dom: 12, buffers: 40, targets: 2, vaos: 12, heapMB: 6 })) {
      const grew = +(b[k] - a[k]).toFixed(1)
      if (grew > most) { bad++; console.log('FAIL', m.join(' '), `${k} grew by ${grew} (${a[k]} -> ${b[k]})`) }
    }
  }
  if (errors.length) { bad++; console.log('FAIL errors', errors.slice(0, 5)) }
  console.log(bad ? 'FAIL' : 'PASS', 'nothing piles up between matches')
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})()

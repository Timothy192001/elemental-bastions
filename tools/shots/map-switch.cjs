// usage: node map-switch.cjs -- look plan Step 97: switches between the maps several times in one page and checks the
// scene comes back to the same object count each time (World.dispose frees everything a map added), the heap does
// not keep growing, and a match on the map already standing does not rebuild it.
// Each round: end the match (forceEnd), Change setup, pick the next map on the Map row, Start, skip the intro, note
// `mapInfo()`, the load time (start to play, s; software WebGL, so compare maps, not phones) and the JS heap. env PORT (a built game), ROUNDS (default 3), MAPS (comma list; default the Map row's; e.g. bastions,mars-hill).
const { chromium } = require('playwright')
// a mode played on each map that is not on Bastion Siege's Map row
const MODE_FOR = { 'ruined-plain': 'stand', 'hollow-citadel': 'assault', 'mars-hill': 'chaos' }
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--js-flags=--expose-gc'] })
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } })
  // the heap after a full garbage collection, from the DevTools protocol (performance.memory is coarse and cached)
  const cdp = await p.context().newCDPSession(p)
  const heapMB = async () => {
    await cdp.send('HeapProfiler.collectGarbage')
    const h = await cdp.send('Runtime.getHeapUsage')
    return +(h.usedSize / 1048576).toFixed(1)
  }
  const errs = []
  p.on('pageerror', (e) => errs.push('pageerror ' + e.message))
  await p.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_controls_hide', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', damageNumbers: false }))
    localStorage.setItem('eb_match', JSON.stringify({ map: 'bastions', mode: 'siege' }))
  })
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47321}/`, { timeout: 180000 })
  await p.waitForFunction(() => window.__bastions, null, { timeout: 300000 })
  const maps = (process.env.MAPS || 'bastions,ruined-plain,bastions,hollow-citadel,kagami-caldera').split(',')
  const rounds = Number(process.env.ROUNDS || 3)
  const rows = []
  // the menu picks the mode first, then the bastion (Tim, 11 Dec)
  await p.waitForFunction(() => !document.getElementById('menu').hidden, null, { timeout: 180000 })
  await p.evaluate((m) => document.querySelector(`#modes .choice[data-mode="${m}"]`).click(), 'siege')
  await p.evaluate(() => document.querySelector('#choices .choice[data-faction="earth"]').click())
  let first = true
  for (let r = 0; r < rounds; r++) {
    for (const id of maps) {
      if (!first) {
        await p.evaluate(() => window.__bastions.forceEnd('win'))
        await p.waitForSelector('#resetup', { state: 'visible', timeout: 120000 })
        await p.click('#resetup')
      }
      first = false
      // the Map row lists only the maps of the panel's mode: when this map is not there, go back through the Mode
      // button to the mode cards and pick a mode played on it
      if (!(await p.locator(`.ebq-opt[data-key="map:${id}"]`).count())) {
        await p.click('.ebq-modepick', { timeout: 60000 })
        await p.evaluate((m) => document.querySelector(`#modes .choice[data-mode="${m}"]`).click(), MODE_FOR[id] || 'siege')
        await p.evaluate(() => document.querySelector('#choices .choice[data-faction="earth"]').click())
      }
      await p.click(`.ebq-opt[data-key="map:${id}"]`, { timeout: 60000 })
      const t0 = Date.now()
      await p.click('.ebq-start', { timeout: 60000 })
      await p.waitForFunction(() => window.__bastions.snapshot().state === 'play', null, { timeout: 900000, polling: 250 })
      const loadS = Math.round((Date.now() - t0) / 100) / 10
      await p.evaluate(() => window.__bastions.skipIntro())
      await p.evaluate(() => window.__bastions.advanceSim(1))
      const info = await p.evaluate(() => {
        if (window.gc) window.gc()
        const m = window.__bastions.mapInfo()
        return { map: m.map, mode: window.__bastions.snapshot().mode, built: m.built, scene: m.scene, colliders: m.colliders }
      })
      rows.push({ round: r, slot: maps.indexOf(id) + ':' + id, ...info, loadS, heapMB: await heapMB() })
      console.log(JSON.stringify(rows[rows.length - 1]))
    }
  }
  // the same object count in each slot of the round every round after the first (the first match sets up a few
  // things once; the mode a map opens in can follow the map before it), and how much the heap grew
  const byMap = {}
  for (const row of rows) if (row.round > 0 || rounds === 1) (byMap[row.slot] ||= []).push(row)
  const steady = Object.fromEntries(Object.entries(byMap).map(([k, v]) => [k, v.every((x) => x.scene === v[0].scene && x.colliders === v[0].colliders)]))
  const firstHeap = rows.find((x) => x.round === 0 && x.map === maps[0])?.heapMB
  const lastHeap = [...rows].reverse().find((x) => x.map === maps[0])?.heapMB
  console.log(JSON.stringify({ steady, heapFirst: firstHeap, heapLast: lastHeap, errors: errs }))
  await b.close()
})().catch((e) => { console.error(e); process.exit(1) })

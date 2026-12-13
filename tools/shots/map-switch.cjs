// usage: node map-switch.cjs -- look plan Step 97: switches between the maps several times in one page and checks the
// scene comes back to the same object count each time (World.dispose frees everything a map added), the heap does
// not keep growing, and a match on the map already standing does not rebuild it.
// Each round: end the match (forceEnd), Change setup, pick the next map on the Map row, Start, skip the intro, note
// `mapInfo()`, the load time (start to play, s; software WebGL, so compare maps, not phones) and the JS heap. env PORT (a built game), ROUNDS (default 3), MAPS (comma list; default the Map row's), LEAK=1 (after each match print `leakInfo()`: GPU resources that left the scene undisposed).
const { chromium } = require('playwright')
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
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', damageNumbers: false }))
    localStorage.setItem('eb_match', JSON.stringify({ map: 'bastions', mode: 'siege' }))
  })
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47321}/`, { timeout: 180000 })
  await p.waitForFunction(() => window.__bastions, null, { timeout: 300000 })
  const maps = (process.env.MAPS || 'bastions,ruined-plain,bastions,hollow-citadel,kagami-caldera').split(',')
  const rounds = Number(process.env.ROUNDS || 3)
  const rows = []
  // the mode-first menu (merged from main): pick the side through the hook
  await p.waitForFunction((e) => !!window.__bastions && window.__bastions.menuSide(e), 'earth', { timeout: 180000, polling: 200 })
  let first = true
  for (let r = 0; r < rounds; r++) {
    for (let i = 0; i < maps.length; i++) {
      const id = maps[i]
      if (!first) {
        await p.evaluate(() => window.__bastions.forceEnd('win'))
        await p.waitForSelector('#resetup', { state: 'visible', timeout: 120000 })
        await p.click('#resetup')
      }
      first = false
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
        return { map: m.map, mode: window.__bastions.snapshot().mode, built: m.built, scene: m.scene, colliders: m.colliders, geometries: m.geometries, textures: m.textures }
      })
      rows.push({ round: r, slot: i + ':' + id, ...info, loadS, heapMB: await heapMB() })
      console.log(JSON.stringify(rows[rows.length - 1]))
      if (process.env.LEAK) console.log('leak', JSON.stringify(await p.evaluate(() => window.__bastions.leakInfo && window.__bastions.leakInfo())))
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

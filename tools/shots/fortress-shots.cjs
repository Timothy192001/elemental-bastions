// usage: node fortress-shots.cjs [outDir] [spots] -- MASTER_PLAN 10.4 / 10.5 / 10.18 pictures of the Hollow Citadel's castle
// and its outworks (spots named in WORKS are 10.5; the battery spot swings its catapult first).
// LAB=1: the castle alone in tools/fortress-lab/ (exact draw calls per chunk, near and far, at each spot);
// otherwise the game (hook fortressPreview) with its sky, ground and fog. QUALITY (default high), PORT (47321).
const { chromium } = require('playwright')
const out = process.argv[2] || '/tmp'
const SPOTS = {
  'castle-far': [[0, 6, -228], [0, 12, 60]],
  gatehouse: [[16, 5, -4], [0, 12, 40]],
  keep: [[44, 10, 126], [0, 22, 180]],
  'wall-walk': [[-50, 17.4, 39.2], [-115, 15, 39.5]],
  weak: [[-68, 4, 14], [-80, 9, 40]],
  bailey: [[-30, 20, 46], [0, 6, 100]],
  throne: [[8, 10, 138], [0, 8, 158]],
  aerial: [[-160, 140, -60], [0, 0, 120]],
  // 10.5 the outworks
  'outer-works': [[-28, 7, -166], [-75, 1, -144]],
  crossing: [[7, 3.2, -162], [0, 0.5, -140]],
  'watch-fort': [[-127, 10, -150], [-150, 3, -121]],
  redoubt: [[26, 15, -94], [0, 2, -52]],
  battery: [[-101, 5.5, -37], [-110, 3, -24]],
  camp: [[15, 7.5, -195], [0, 1.2, -217]],
  'works-aerial': [[-110, 95, -270], [0, 0, -100]],
  // 10.18 the Long Road's small bases, each from the road as you come up to it, and the valley from your camp
  border: [[28, 6.5, -726], [46, 6, -672]],
  ford: [[50, 5, -642], [60, 3, -585]],
  'hill-forts': [[-30, 20, -575], [-30, 4, -462]],
  village: [[-56, 8, -442], [-50, 4, -383]],
  'village-street': [[-47, 2.4, -396], [-52, 3, -360]],
  vanguard: [[6, 7, -352], [10, 4, -292]],
  valley: [[0, 16, -790], [40, 4, -620]],
  'road-aerial': [[-230, 230, -820], [0, 0, -500]],
  // the valley's detail: paddies, a farmstead, the cliffs' rock faces
  paddies: [[-22, 7, -722], [-55, 0, -675]],
  farmstead: [[-112, 5, -386], [-136, 2, -361]],
  cliffs: [[90, 7, -545], [175, 12, -495]],
}
const WORKS = ['outer-works', 'crossing', 'watch-fort', 'redoubt', 'battery', 'camp', 'works-aerial']
const ROAD = ['border', 'ford', 'hill-forts', 'village', 'village-street', 'vanguard', 'valley', 'road-aerial', 'paddies', 'farmstead', 'cliffs']
const want = (process.argv[3] || Object.keys(SPOTS).join(',')).split(',')
const lab = process.env.LAB === '1'
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const errors = []
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } })
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text()) })
  const port = process.env.PORT || 47321
  const frames = (n) => p.evaluate((n) => new Promise((res) => { let i = 0; const f = () => { if (++i >= n) res(); else requestAnimationFrame(f) }; requestAnimationFrame(f) }), n)
  if (lab) {
    await p.goto(`http://127.0.0.1:${port}/tools/fortress-lab/`, { timeout: 180000 })
    await p.waitForFunction(() => window.lab, null, { timeout: 180000 })
    console.log('breakables', await p.evaluate(() => window.lab.breakables()), 'built ms', await p.evaluate(() => window.lab.built))
    await p.waitForTimeout(1500)
  } else {
    await p.addInitScript((q) => {
      try {
        localStorage.setItem('eb_tutorial_seen', '1')
        localStorage.setItem('eb_settings', JSON.stringify({ quality: q, damageNumbers: false }))
      } catch {}
    }, process.env.QUALITY || 'high')
    await p.goto(`http://127.0.0.1:${port}/`, { timeout: 180000 })
    await p.waitForFunction(() => window.__bastions, null, { timeout: 180000 })
    console.log('map', await p.evaluate(() => window.__bastions.fortressPreview('fire')))
    await p.evaluate(() => window.__bastions.skipIntro())
    await p.evaluate(() => { window.__bastions.clearFoes && window.__bastions.clearFoes(); window.__bastions.freezeSim && window.__bastions.freezeSim(true) })
    console.log("started"); await frames(60)
    await p.addStyleTag({ content: '#hud, #touch, .ebc-feed, .ebm-radar, #eb-fps, #ebx-brief, #topbar, .ebf-pause-btn, #btn-pause, #settings-btn, #help-btn, button { visibility: hidden !important }' })
  }
  for (const name of want) {
    const [from, to] = SPOTS[name]
    let stat
    if (name === 'battery') {
      await p.evaluate(() => (window.lab ? window.lab.fire('battery-west') : window.__bastions.fortressFire && window.__bastions.fortressFire('battery-west')))
      await p.waitForTimeout(220)
    }
    if (lab) {
      await p.evaluate((a) => window.lab.view(a[0], a[1]), [from, to])
      stat = await p.evaluate(() => ({ frame: window.lab.frame(), info: window.lab.info() }))
      stat = `calls ${stat.frame.calls} tris ${stat.frame.triangles} castle ${stat.info.calls} ` + stat.info.chunks.map((c) => `${c.name}:${c.showing}`).join(' ')
    } else {
      await p.evaluate((a) => { window.__bastions.warp(a[0][0], a[0][2]); window.__bastions.pinCamera(a[0], a[1]) }, [from, to])
      await frames(12)
      stat = JSON.stringify(await p.evaluate(() => window.__bastions.drawInfo()))
    }
    console.log(name, stat)
    await p.screenshot({ path: `${out}/${ROAD.includes(name) ? '10.18' : WORKS.includes(name) ? '10.5' : '10.4'}-${name}${lab ? '-lab' : ''}.jpg`, type: 'jpeg', quality: 86 })
  }
  console.log('errors', errors.length, errors.slice(0, 6))
  await b.close()
})()

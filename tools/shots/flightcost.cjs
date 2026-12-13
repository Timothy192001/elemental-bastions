// usage: node flightcost.cjs [quality] [map] -- look plan Step 98: the cost of flying across a map. The player is
// warped to each fixed look spot of the map in turn (spots/look-<map>.json, the ones with a camera, not the crowd or
// captain close-ups) and the camera pinned 25 m above it looking at the spot's target, as a flier would see the
// map; then frameCost (30 frames, sim on) at each. Prints one line per spot and the worst. env PORT, LOADWAIT (s).
// The Caldera's `lake-low` spot is the lake view. Software WebGL: compare calls / triangles, and ms only between runs.
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const quality = process.argv[2] || 'medium'
const map = process.argv[3] || 'bastions'
const MODE = { bastions: 'siege', 'ruined-plain': 'stand', 'hollow-citadel': 'assault', 'kagami-caldera': 'conquest' }[map] || 'siege'
const PORT = process.env.PORT || 47321
const spots = Object.entries(JSON.parse(fs.readFileSync(path.join(__dirname, 'spots', `look-${map}.json`), 'utf8')))
  .filter(([, s]) => !s.rel && !s.crowd && !s.player)

;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.addInitScript(([Q, M, MODE]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: Q }))
    localStorage.setItem('eb_match', JSON.stringify({ map: M, mode: MODE }))
  }, [quality, map, MODE])
  await p.goto(`http://127.0.0.1:${PORT}/`)
  await p.waitForFunction(() => window.__bastions, null, { timeout: 300000 })
  // the mode-first menu (merged from main): pick the side through the hook
  await p.waitForFunction((e) => !!window.__bastions && window.__bastions.menuSide(e), 'earth', { timeout: 120000, polling: 200 })
  await p.click('.ebq-start', { timeout: 120000 })
  await p.waitForFunction(() => window.__bastions.snapshot().state === 'play', null, { timeout: +(process.env.LOADWAIT || 900) * 1000, polling: 200 })
  const B = (f, a) => p.evaluate(f, a)
  await B(() => window.__bastions.skipIntro())
  await B(() => window.__bastions.stillFoes && window.__bastions.stillFoes(3600))
  const rows = []
  for (const [name, s] of spots) {
    const r = await B(([s]) => {
      const h = window.__bastions
      h.warp(s.from[0], s.from[2])
      h.pinCamera([s.from[0], s.from[1] + 25, s.from[2]], s.to)
      h.frameCost(20, true) // let the ground levels, plant cells and captains catch up
      return h.frameCost(30, true)
    }, [s])
    rows.push({ name, ...r })
    console.log(`${name.padEnd(16)} frame ${(r.sim + r.visuals + r.render).toFixed(1)} ms (render ${r.render}) calls ${r.calls} tris ${(r.tris / 1e6).toFixed(2)} M`)
  }
  const worst = (k) => rows.reduce((a, r) => (r[k] > a[k] ? r : a))
  console.log(`worst calls ${worst('calls').calls} (${worst('calls').name}), worst tris ${(worst('tris').tris / 1e6).toFixed(2)} M (${worst('tris').name}), worst render ${worst('render').render} ms (${worst('render').name}); errors ${errors.length ? errors.join(' | ') : 'none'}`)
  await b.close()
})()

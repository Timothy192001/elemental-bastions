// Pictures of the stations from the lab (dev server running): node src/bases/city-expansion/station-life/lab/shots.cjs <outDir>
// Env: PORT (47321), FACTION (stone), ONLY (part of a scene's name), QUALITY, NIGHT=1, W / H.
const { chromium } = require('playwright')
const out = process.argv[2] || 'shots'
const env = process.env
/** In the frame of a place: to the side, up, ahead. */
const SCENES = {
  smith: ['anvil', [1.9, 1.7, 2.6], [0, 1.0, -0.4], [0.1, 0.46, 0.67, 0.84, 5.2, 7.6]],
  forge: ['anvil', [-1, 2.4, 7.5], [1, 1.9, -2], [2]],
  boy: ['hearth', [3.2, 1.8, 3.4], [0.8, 0.9, 0.3], [0.1, 0.95]],
  market: ['stall', [3.5, 2.6, 8], [0, 1.2, 0], [4]],
  merchants: ['stall', [0.9, 1.65, 3.2], [0, 1.25, -0.9], [1, 3.1, 6]],
  buyers: ['stall', [-3, 1.8, 4.5], [0.4, 1.0, 1.2], [3, 3.4]],
  chat: ['chat', [2.2, 1.6, 1.2], [0, 1.1, 0], [1]],
  yard: ['squad', [4, 2.6, 6.5], [0, 0.9, 0], [3.2, 4.9, 7.5, 9.6]],
  spar: ['spar', [2.4, 1.5, 0.2], [0, 1.0, 0], [0.75, 1.5, 2.68]],
}
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: +(env.W || 800), height: +(env.H || 500) } })
  const errors = new Set()
  p.on('pageerror', (e) => errors.add(String(e)))
  p.on('console', (m) => { if (m.type() === 'error' || /shader|WebGL.*(error|invalid)/i.test(m.text())) errors.add(m.text().slice(0, 1200)) })
  for (const faction of (env.FACTION || 'stone').split(',')) {
    await p.goto(`http://127.0.0.1:${env.PORT || 47321}/src/bases/city-expansion/station-life/lab/index.html?still&faction=${faction}&quality=${env.QUALITY || 'high'}${env.NIGHT ? '&night' : ''}`)
    await p.waitForFunction(() => window.lab, null, { timeout: 60000 })
    for (const [name, [place, eye, at, times]] of Object.entries(SCENES)) {
      if (env.ONLY && !env.ONLY.split(',').some((o) => name.includes(o))) continue
      let was = 0
      await p.evaluate(({ place, eye, at }) => {
        const s = window.lab.sites
        const o = { anvil: s.blacksmith.anvil, hearth: s.blacksmith.hearth, stall: s.marketplace.stalls[1], chat: s.marketplace.chat, squad: s.training.squad, spar: s.training.spar }[place]
        const w = ([a, y, d]) => [o.x + Math.cos(o.yaw) * a + Math.sin(o.yaw) * d, y, o.z - Math.sin(o.yaw) * a + Math.cos(o.yaw) * d]
        window.lab.restart()
        window.lab.view(w(eye), w(at))
      }, { place, eye, at })
      for (const t of times) {
        const info = await p.evaluate((dt) => { window.lab.run(dt); return window.lab.info() }, t - was)
        was = t
        await p.screenshot({ path: `${out}/${faction}-${name}-${t}.png` })
        console.log(faction, name, t, JSON.stringify(info))
      }
    }
    if (!env.ONLY) console.log(faction, 'script ms a frame', await p.evaluate(() => window.lab.cost()))
  }
  console.log(JSON.stringify({ errors: [...errors] }))
  await b.close()
})()

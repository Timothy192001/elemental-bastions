// The upgrade pictures: node src/bases/city-expansion/upgrade-transitions/lab/shots.cjs <out dir> (dev server running).
// Env: PORT, KIND (building / walls / city), TIER, W / H, FACTIONS. One row a faction, one column a moment.
const { chromium } = require('playwright')
const path = require('path')
const VIEWS = { building: [[13, 9, 22], [0, 4, 0]], walls: [[13, 9, 24], [0, 3.6, 0]], city: [[6, 19, 38], [0, 3, -4]] }
;(async () => {
  const out = process.argv[2] || 'shots'
  const { PORT = 47321, KIND = 'building', TIER = 'high', W = 520, H = 330, FACTIONS = 'stone,flame,tide,gale' } = process.env
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: Number(W), height: Number(H) } })
  const errors = []
  p.on('pageerror', (e) => errors.push(String(e)))
  p.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && errors.push(m.text().slice(0, 500)))
  await p.goto(`http://127.0.0.1:${PORT}/src/bases/city-expansion/upgrade-transitions/lab/?still&tier=${TIER}`)
  await p.waitForFunction(() => window.lab, null, { timeout: 60000 })
  const r = await p.evaluate(({ KIND, W, H, rows, view }) => {
    const total = { building: 2.8, walls: 3.4, city: 4.4 }[KIND]
    const cols = [0.18, 0.34, 0.6, 0.78, 0.9].map((t) => t * total)
    const s = document.createElement('canvas')
    s.width = W * cols.length
    s.height = H * rows.length
    const g = s.getContext('2d')
    const numbers = {}
    window.lab.pace('full')
    window.lab.view(...view)
    window.lab.run(0.02)
    const programs = window.lab.numbers().programs
    rows.forEach((f, r) => {
      window.lab.faction(f)
      window.lab.play(KIND)
      let at = 0
      cols.forEach((t, c) => {
        window.lab.run(t - at)
        at = t
        g.drawImage(document.querySelector('canvas'), c * W, r * H, W, H)
        g.font = '15px sans-serif'
        g.fillStyle = '#000'
        g.fillText(`${f}  ${t.toFixed(1)} s`, c * W + 8, r * H + 19)
        if (c === 2) numbers[f] = window.lab.numbers()
      })
    })
    return { url: s.toDataURL('image/jpeg', 0.84), numbers, programs }
  }, { KIND, W: Number(W), H: Number(H), rows: FACTIONS.split(','), view: VIEWS[KIND] })
  const file = path.join(out, `upgrade-${KIND}-${TIER}.jpg`)
  require('fs').writeFileSync(file, Buffer.from(r.url.split(',')[1], 'base64'))
  console.log(file, JSON.stringify({ first: r.programs, ...r.numbers }), JSON.stringify({ errors }))
  await b.close()
})()

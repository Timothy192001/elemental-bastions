// The breach pictures: node src/bases/siege/breach-visuals/lab/shots.cjs <out dir> (dev server running).
// Env: PORT, KIND (wall / gate), TIER, W / H. One row an element (stone, flame, tide, gale), one column a moment.
const { chromium } = require('playwright')
const path = require('path')
;(async () => {
  const out = process.argv[2] || 'shots'
  const { PORT = 47321, KIND = 'wall', TIER = 'high', W = 560, H = 300 } = process.env
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 1000, height: 600 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(String(e)))
  p.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && errors.push(m.text().slice(0, 600)))
  await p.goto(`http://127.0.0.1:${PORT}/src/bases/siege/breach-visuals/lab/`)
  await p.waitForFunction(() => window.ready, null, { timeout: 120000 })
  await p.evaluate(() => { window.lab.play('stone', 'held'); window.lab.frame() })
  await p.waitForTimeout(1500)
  const url = await p.evaluate(async ({ KIND, TIER, W, H }) => {
    const rows = ['stone', 'flame', 'tide', 'gale'], cols = ['held', 0.35, 1.3, 5]
    const s = document.createElement('canvas')
    s.width = W * cols.length
    s.height = H * rows.length
    const g = s.getContext('2d')
    window.lab.view(W, H, [6, 5.5, 21], [0, 3.6, 0])
    rows.forEach((el, r) => cols.forEach((when, c) => {
      window.lab.play(el, when, KIND, TIER)
      window.lab.frame()
      g.drawImage(document.querySelector('canvas'), c * W, r * H, W, H)
      g.font = '15px sans-serif'
      g.fillStyle = '#000'
      g.fillText(`${el}  ${when === 'held' ? 'under attack' : `${when} s after`}`, c * W + 8, r * H + 19)
    }))
    return s.toDataURL('image/jpeg', 0.85)
  }, { KIND, TIER, W: Number(W), H: Number(H) })
  const file = path.join(out, `breach-${KIND}-${TIER}.jpg`)
  require('fs').writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'))
  const numbers = await p.evaluate(() => Object.fromEntries(['stone', 'flame', 'tide', 'gale'].map((e) => {
    const ms = window.lab.cost(e)
    return [e, { ms: +ms.toFixed(3), calls: window.lab.calls(), ...window.lab.info(), programs: undefined }]
  })))
  console.log(file, JSON.stringify(numbers, null, 1), JSON.stringify({ errors }))
  await b.close()
})()

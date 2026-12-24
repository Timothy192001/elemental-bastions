// The pictures: node src/bases/city-expansion/elemental-hit-reactions/lab/shots.cjs <out.jpg> (dev server running).
// Env: PORT, FORCE, ANGLE (radians, 0 = from ahead), TIER, NIGHT=1, TIMES, W / H. One row an element, one column a moment.
const { chromium } = require('playwright')
;(async () => {
  const file = process.argv[2] || 'hits.jpg'
  const { PORT = 47321, FORCE = 2.2, ANGLE = 0, TIER = 'high', NIGHT = '', TIMES = '0.1,0.22,0.45,0.9', W = 420, H = 380, COST = '' } = process.env
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 500, height: 400 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(String(e)))
  p.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && errors.push(m.text().slice(0, 400)))
  await p.goto(`http://127.0.0.1:${PORT}/src/bases/city-expansion/elemental-hit-reactions/lab/?still`)
  await p.waitForFunction(() => window.ready, null, { timeout: 90000 })
  const r = await p.evaluate(({ FORCE, ANGLE, TIER, NIGHT, TIMES, W, H, COST }) => {
    const L = window.lab
    const rows = ['flame', 'tide', 'stone', 'gale'], cols = TIMES.split(',').map(Number)
    const s = document.createElement('canvas')
    s.width = W * cols.length
    s.height = H * rows.length
    const g = s.getContext('2d')
    L.view(W, H)
    L.night(!!NIGHT)
    L.play('flame', 1, 0.1)
    L.frame()
    const before = L.programs()
    rows.forEach((el, y) => cols.forEach((t, x) => {
      L.play(el, FORCE, t, ANGLE, TIER)
      L.frame()
      g.drawImage(document.querySelector('canvas'), x * W, y * H, W, H)
      g.font = '15px sans-serif'
      g.fillStyle = '#fff'
      g.fillText(`${el}  ${t} s`, x * W + 8, y * H + 19)
    }))
    return { url: s.toDataURL('image/jpeg', 0.86), newPrograms: L.programs() - before, leftOver: COST ? rows.map((e) => L.leftOver(e)) : undefined, cost: COST ? Object.fromEntries(rows.map((e) => [e, L.cost(e)])) : undefined }
  }, { FORCE: +FORCE, ANGLE: +ANGLE, TIER, NIGHT, TIMES, W: +W, H: +H, COST })
  require('fs').writeFileSync(file, Buffer.from(r.url.split(',')[1], 'base64'))
  console.log(await p.evaluate(() => window.ready), JSON.stringify({ file, newPrograms: r.newPrograms, leftOver: r.leftOver, cost: r.cost, errors }, null, 1))
  await b.close()
})()

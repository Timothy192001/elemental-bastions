// The pictures: node src/bases/city-expansion/elemental-block-parry/lab/shots.cjs <out.jpg> (dev server running).
// Env: PORT, TIER, BY=shot, EYE=x,y,z, W / H, COLS (what:seconds, ...), CHECK=1 (joints, draw calls, shaders).
const { chromium } = require('playwright')
;(async () => {
  const file = process.argv[2] || 'parry.jpg'
  const { PORT = 47321, TIER = 'high', BY = 'fist', EYE = '2.7,1.75,3.2', W = 380, H = 380, CHECK = '', COLS = 'guard:0,parry:0.05,parry:0.13,parry:0.25,parry:0.45' } = process.env
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 500, height: 400 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(String(e)))
  p.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && errors.push(m.text().slice(0, 400)))
  await p.goto(`http://127.0.0.1:${PORT}/src/bases/city-expansion/elemental-block-parry/lab/?still`)
  await p.waitForFunction(() => window.ready, null, { timeout: 120000 })
  const r = await p.evaluate(({ TIER, BY, EYE, W, H, COLS, CHECK }) => {
    const L = window.lab
    const rows = ['flame', 'tide', 'stone', 'gale'], cols = COLS.split(',').map((c) => c.split(':'))
    const s = document.createElement('canvas')
    s.width = W * cols.length
    s.height = H * rows.length
    const g = s.getContext('2d')
    L.view(W, H, EYE.split(',').map(Number))
    for (const el of rows) L.play(el, 'parry', 0.13), L.frame()
    const before = L.programs()
    const kinds = []
    rows.forEach((el, y) => cols.forEach(([what, t], x) => {
      kinds.push(L.play(el, what, +t, BY, TIER))
      L.frame()
      g.drawImage(document.querySelector('canvas'), x * W, y * H, W, H)
      g.font = '15px sans-serif'
      g.fillStyle = '#fff'
      g.fillText(`${el}  ${what}${+t ? ` ${t} s` : ''}`, x * W + 8, y * H + 19)
    }))
    const each = (f) => Object.fromEntries(rows.map((e) => [e, f(e)]))
    return {
      url: s.toDataURL('image/jpeg', 0.86), kinds: [...new Set(kinds)], newPrograms: L.programs() - before,
      ...(CHECK && { joints: each((e) => L.joints(e)), leftOver: each((e) => L.leftOver(e)), high: each((e) => L.cost(e, 'high')), low: each((e) => L.cost(e, 'low')) }),
    }
  }, { TIER, BY, EYE, W: +W, H: +H, COLS, CHECK })
  require('fs').writeFileSync(file, Buffer.from(r.url.split(',')[1], 'base64'))
  delete r.url
  console.log(await p.evaluate(() => window.ready), JSON.stringify({ file, ...r, errors }, null, 1))
  await b.close()
})()

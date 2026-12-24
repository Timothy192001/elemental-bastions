// Pictures from the lab (dev server running): node src/bases/city-expansion/siege-engines-props/lab/shots.cjs <outDir>
// Env: PORT (47321), ONLY (a sheet: engines / breach / gate), TIER, W / H of one picture.
const { chromium } = require('playwright')
const fs = require('fs')
const { PORT = 47321, ONLY, TIER = 'high', W = 480, H = 300 } = process.env
const out = process.argv[2] || 'shots'
const SHEETS = {
  engines: [
    ['ram', (l) => { l.show('ram'); l.view(480, 300, [6.2, 3.4, 7.2], [0, 1.75, 0.3]) }],
    ['ram hauled back', (l) => { l.show('ram'); l.strike(); l.run(1.2); l.view(480, 300, [9.5, 2.2, 1], [0, 1.8, 0.3]) }],
    ['catapult, loaded', (l) => { l.show('catapult'); l.view(480, 300, [4.8, 3.2, 5.4], [0, 1.6, -0.3]) }],
    ['0.08 s after the arm stops', (l) => { l.show('catapult'); l.fire(); l.run(0.3); l.view(480, 300, [8, 2.4, -1], [0, 2.1, 0.5]) }],
  ],
  breach: [
    ['blow on the wall', (l) => { l.strike(); l.fire(); l.run(1.72); l.view(480, 300, [15, 6, 15], [0, 3, 2]) }],
    ...[0.3, 0.9, 6].map((t) => [`${t} s after`, (l, t) => { l.engines(false); l.breach(); l.run(t); l.view(480, 300, [7, 5, 16], [0, 3, 0]) }, t]),
  ],
}
SHEETS.gate = SHEETS.breach
;(async () => {
  fs.mkdirSync(out, { recursive: true })
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] })
  const errors = []
  const sheet = async (name) => {
    const p = await b.newPage({ viewport: { width: 640, height: 400 } })
    p.on('pageerror', (e) => errors.push(String(e)))
    p.on('console', (m) => (m.type() === 'error' || /shader|WebGL.*(error|invalid)/i.test(m.text())) && errors.push(m.text().slice(0, 500)))
    await p.goto(`http://127.0.0.1:${PORT}/src/bases/city-expansion/siege-engines-props/lab/index.html`)
    await p.waitForFunction(() => window.lab, null, { timeout: 60000 })
    const cells = SHEETS[name], rows = ['stone', 'flame', 'tide', 'gale']
    await p.evaluate(({ w, h }) => {
      const s = (window.sheet = document.createElement('canvas'))
      s.width = w
      s.height = h
    }, { w: W * cells.length, h: H * rows.length })
    for (const [r, f] of rows.entries()) for (const [c, [label, act, arg]] of cells.entries())
      await p.evaluate(`(() => { const l = window.lab; l.setup('${f}', '${name === 'gate' ? 'gate' : 'wall'}', '${TIER}'); l.walls(true); (${act})(l, ${JSON.stringify(arg ?? null)}); l.frame();
        const g = window.sheet.getContext('2d'); g.drawImage(document.querySelector('canvas'), ${c * W}, ${r * H}, ${W}, ${H}); g.font = '15px sans-serif'; g.fillText('${f}: ${label}', ${c * W + 8}, ${r * H + 19}) })()`)
    const url = await p.evaluate(() => window.sheet.toDataURL('image/jpeg', 0.86))
    fs.writeFileSync(`${out}/${name}.jpg`, Buffer.from(url.split(',')[1], 'base64'))
    if (name === 'breach') console.log(JSON.stringify(await p.evaluate(() => { window.lab.setup('stone'); const cost = window.lab.cost(); return { cost, ...window.lab.info() } })))
    await p.close()
  }
  await Promise.all(Object.keys(SHEETS).filter((n) => !ONLY || n === ONLY).map(sheet))
  console.log(JSON.stringify({ errors: [...new Set(errors)] }))
  await b.close()
})()

// Pictures from the lab (dev server running):
//   node src/bases/city-expansion/wall-gate-reinforcements/lab/shots.cjs <outDir>      Env: PORT (47321), ONLY (a faction), W, H
const { chromium } = require('playwright')
const out = process.argv[2] || 'shots'
const { PORT = 47321, ONLY, W = 900, H = 600 } = process.env
const OUT = 'lab.view([10, 6, 21], [0, 5.4, 2])'
const YARD = 'lab.view([-8, 4.5, -14], [0, 3.6, -2])'
const TIP = { flame: 0.7, tide: 0.6, stone: 0.8, gale: 0.45 }
const scenes = (f) => [
  ['idle', `lab.men(false); ${OUT}; lab.run(0.5)`],
  ['fall', `lab.men(true); lab.r().portcullis.lower(); lab.run(3); lab.r().drop.trigger(); lab.run(${TIP[f] + (f === 'gale' ? 0.2 : 1.05)})`],
  ['land', `lab.run(${f === 'gale' ? 0.25 : 0.9})`],
  ['stay', 'lab.run(1.8)'],
  ['yard', `lab.men(false); ${YARD}; lab.r().brace(true); lab.run(1.3)`],
  ['braced', 'lab.run(4)'],
  ['broken', 'lab.blow(0.45); lab.run(1.6)'],
]
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] })
  let bad = 0
  await Promise.all(['flame', 'tide', 'stone', 'gale'].filter((f) => !ONLY || f === ONLY).map(async (f) => {
    const p = await b.newPage({ viewport: { width: +W, height: +H } })
    const errors = new Set()
    p.on('pageerror', (e) => errors.add(String(e)))
    p.on('console', (m) => { if (m.type() === 'error' || (/shader|WebGL/i.test(m.text()) && !/GL Driver Message/.test(m.text()))) errors.add(m.text().slice(0, 900)) })
    await p.goto(`http://127.0.0.1:${PORT}/src/bases/city-expansion/wall-gate-reinforcements/lab/index.html?still&faction=${f}`)
    await p.waitForFunction(() => window.lab, null, { timeout: 60000 })
    for (const [name, code] of scenes(f)) {
      await p.evaluate(code)
      await p.screenshot({ path: `${out}/${f}-${name}.jpg`, type: 'jpeg', quality: 88 })
    }
    console.log(f, JSON.stringify(await p.evaluate('({ ...lab.info(), cost: lab.cost() })')))
    console.log(errors.size ? 'FAIL' : 'PASS', f, 'no errors', [...errors].join('\n'))
    bad += errors.size
  }))
  await b.close()
  process.exit(bad ? 1 : 0)
})()

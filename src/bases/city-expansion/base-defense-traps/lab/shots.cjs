// Pictures of the traps, and a few checks, from the lab (dev server running):
//   node src/bases/city-expansion/base-defense-traps/lab/shots.cjs <outDir>      Env: PORT (47321), ONLY (a scene), W, H
const { chromium } = require('playwright')
const out = process.argv[2] || 'shots'
const { PORT = 47321, ONLY, W = 1000, H = 600 } = process.env
const KINDS = { 'spike-barricade': [-9, 0.35], 'frost-slick': [-3, 1.6], 'ember-pit': [3, 1.3], 'gust-vent': [8.5, 0.3] }
const scenes = []
for (const [kind, [x, t]] of Object.entries(KINDS)) {
  const view = `lab.view([${x + 2.6}, 3.4, 58], [${x}, 0.4, 52])`
  scenes.push([`${kind}-ready`, `lab.men(false); lab.rest(); ${view}; lab.run(0.5)`])
  scenes.push([`${kind}-on`, `lab.men(false); lab.rest(); ${view}; lab.run(0.1); lab.fire('${kind}'); lab.run(${t + 0.3})`])
}
scenes.push(['gust-side', "lab.men(true); lab.rest(); lab.view([18, 3, 54], [8.5, 1.5, 54]); lab.run(2.7)"])
scenes.push(['wave', 'lab.rest(); lab.men(true); lab.view([0, 8, 67], [0, 0.6, 51.5]); lab.run(2.9)'])
scenes.push(['ghost', "lab.men(false); lab.rest(); lab.view([1, 9, 66], [0, 0, 54]); lab.ghost('gust-vent', 0, 57, 0.785); lab.run(0.2)"])
scenes.push(['ghost-no', "lab.ghost('spike-barricade', 0.5, 56, 0); lab.run(0.2)"])
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: +W, height: +H } })
  const errors = new Set()
  p.on('pageerror', (e) => errors.add(String(e)))
  p.on('console', (m) => { if (m.type() === 'error' || (/shader|WebGL/i.test(m.text()) && !/GL Driver Message/.test(m.text()))) errors.add(m.text().slice(0, 900)) })
  await p.goto(`http://127.0.0.1:${PORT}/src/bases/city-expansion/base-defense-traps/lab/index.html?still`)
  await p.waitForFunction(() => window.lab, null, { timeout: 60000 })
  await p.waitForLoadState('networkidle')
  for (const [name, code] of scenes) {
    if (ONLY && !name.includes(ONLY)) continue
    await p.evaluate(code)
    if (name === 'gust-side') console.log('soldiers at the vent (x, height, z):', JSON.stringify((await p.evaluate('lab.info()')).men.slice(9)))
    await p.screenshot({ path: `${out}/${name}.jpg`, type: 'jpeg', quality: 88 })
  }
  console.log(JSON.stringify(await p.evaluate('lab.info()'), null, 1))
  console.log(errors.size ? 'FAIL' : 'PASS', 'no errors', [...errors].join('\n'))
  await b.close()
  process.exit(errors.size ? 1 : 0)
})()

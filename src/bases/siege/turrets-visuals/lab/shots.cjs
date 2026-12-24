// Pictures of the siege turrets from the lab (dev server running). node src/bases/siege/turrets-visuals/lab/shots.cjs [outDir]
// Env: PORT (47321), ONLY (a scene's name), W / H.
const { chromium } = require('playwright')
const out = process.argv[2] || 'shots'
const at = (i) => (1.5 - i) * 10
const SCENES = {}
;['flame', 'stone', 'tide', 'gale'].forEach((k, i) => {
  // close by, from in front and a side; then in the middle of the loading
  for (const [name, t] of [['load', { flame: 0.8, stone: 1.7, tide: 1.3, gale: 0.3 }[k]], ['ready', { flame: 1.75, stone: 2.9, tide: 2.2, gale: 0.45 }[k]]])
    SCENES[`${k}-${name}`] = [(l, a) => { l.clear(); l.run(a.t); l.view([a.x + 3.6, 8.2, 2.6], [a.x + 0.2, 5.9, -2.6]) }, { t, x: at(i) }]
  SCENES[`${k}-back`] = [(l, a) => { l.clear(); l.run(a.t); l.view([a.x + 3.4, 8.4, -7], [a.x, 5.8, -2.4]) }, { t: { flame: 1.3, stone: 2.2, tide: 1.8, gale: 0.4 }[k], x: at(i) }]
  for (const c of [0, 1]) SCENES[`${k}-crew${c}`] = [(l, a) => { l.clear(); l.run(a.t); l.view([a.x + a.s * 3.2, 7.2, -1.2], [a.x + a.s * 1.1, 5.9, -2.6]) }, { t: { flame: 0.7, stone: 2.1, tide: 1.7, gale: 0.3 }[k], x: at(i), s: c ? -1 : 1 }]
})
SCENES.field = [(l) => { l.clear(); l.run(3.55); l.view([-15, 10, 30], [2, 4, 4]) }]
for (const t of [0.08, 0.3, 1, 4])
  SCENES[`impact-${t}`] = [(l, a) => {
    l.quiet()
    ;['flame', 'stone', 'tide', 'gale'].forEach((k, i) => { l.strike(k, (1.5 - i) * 7.5, false, k === 'gale' ? 0 : 2.4); l.strike(k, (1.5 - i) * 7.5, true, k === 'gale' ? 0 : 1.8) })
    l.run(a.t); l.view([0, 8, 24], [0, 1.6, 4])
  }, { t }]
SCENES.storm = [(l) => { l.clear(); l.storm(40); l.run(0.35); l.view([-6, 9, 38], [0, 5, 4]) }]
SCENES.storm2 = [(l) => { l.clear(); l.storm(40); l.run(1); l.view([-6, 9, 38], [0, 5, 4]) }]
SCENES.wreck = [(l) => { l.clear(); l.run(0.5); l.kill(1); l.run(1.6); l.view([9, 9, 6], [5, 5.6, -2.4]) }]
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: +(process.env.W || 1000), height: +(process.env.H || 600) } })
  const errors = []
  p.on('pageerror', (e) => errors.push(String(e)))
  p.on('console', (m) => { if (m.type() === 'error' || /shader|WebGL/i.test(m.text())) errors.push(m.text().slice(0, 900)) })
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47321}/src/bases/siege/turrets-visuals/lab/index.html?still`)
  await p.waitForFunction(() => window.lab, null, { timeout: 120000 })
  await p.waitForTimeout(1500)
  for (const [name, [fn, arg]] of Object.entries(SCENES)) {
    if (process.env.ONLY && !name.includes(process.env.ONLY)) continue
    const info = await p.evaluate(`(${fn})(window.lab, ${JSON.stringify(arg || {})}); window.lab.info()`)
    await p.screenshot({ path: `${out}/${name}.png` })
    console.log(name, JSON.stringify(info))
  }
  if (!process.env.ONLY) console.log('bench', JSON.stringify(await p.evaluate(() => { window.lab.clear(); return window.lab.bench(120, 40) })))
  console.log(JSON.stringify({ errors: [...new Set(errors)] }))
  await b.close()
})()

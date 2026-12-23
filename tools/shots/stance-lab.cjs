// Pictures and numbers of src/character (stances, secondary motion) from tools/stance-lab.
//   npm run dev, then: node tools/shots/stance-lab.cjs [fire water earth air]
// Env: PORT (47321), OUT (shots), OUTFIT ('' | _samurai | _battlegear), VIEW (three | front | left | right | back), WHAT (intro,victory,run), W / H (300x380)
const fs = require('fs')
const { chromium } = require('playwright')
;(async () => {
  const E = process.env
  const out = E.OUT || 'shots'
  fs.mkdirSync(out, { recursive: true })
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 640, height: 480 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(String(e)))
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  p.setDefaultTimeout(240000)
  await p.goto(`http://127.0.0.1:${E.PORT || 47321}/tools/stance-lab/`)
  await p.waitForFunction(() => window.lab && window.lab.ready, null, { timeout: 120000 })
  const els = process.argv.slice(2).length ? process.argv.slice(2) : ['fire', 'water', 'earth', 'air']
  const size = [Number(E.W || 300), Number(E.H || 380)]
  for (const el of els) {
    const id = el + (E.OUTFIT || '')
    console.log(id, 'swings', (await p.evaluate(([e, i]) => window.lab.load(e, i), [el, id])).join(' '))
    for (const kind of (E.WHAT || 'intro,victory,run').split(',')) {
      const times = kind === 'run' ? [0.1, 0.32, 0.8, 1.5, 1.75, 2.3, 2.6, 2.88, 3.1] : kind === 'intro' ? [0.05, 0.4, 0.7, 1.0, 1.4] : [0.05, 0.4, 0.75, 1.1, 2]
      const r = await p.evaluate(([i, k, t, v, s]) => (k === 'run' ? window.lab.run(i, t, v || 'left', ...s) : window.lab.stance(i, k, t, v || 'three', ...s)), [id, kind, times, E.VIEW, size])
      fs.writeFileSync(`${out}/stance-${id}-${kind}.jpg`, Buffer.from(r.url.split(',')[1], 'base64'))
      console.log(id, kind, r.said.join(' | '))
      if (kind !== 'run') console.log('  ', JSON.stringify(await p.evaluate(([i, k]) => window.lab.feel(i, k), [id, kind])))
    }
    console.log(id, 'ms a frame', JSON.stringify(await p.evaluate((i) => window.lab.cost(i), id)))
  }
  console.log(JSON.stringify({ errors: errors.concat(await p.evaluate(() => window.lab.errors)) }))
  await b.close()
})().catch((e) => { console.error(e); process.exit(1) })

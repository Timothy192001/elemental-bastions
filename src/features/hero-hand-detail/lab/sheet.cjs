// Contact sheets of the hero's hands (lab.ts), with `npm run dev` running. env: PORT (47321), OUT (folder), ONLY=flame,tide,
// STATES=rest,fist,cast, VIEWS=back,palm, BEFORE=1 (each picture without the feature beside it)
const { chromium } = require('playwright')
const fs = require('fs')
const env = process.env
const list = (v, d) => (v || d).split(',')
;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage()
  page.on('pageerror', (e) => console.log('ERROR', e.message))
  page.on('console', (m) => { if (m.type() !== 'log' && m.type() !== 'debug') console.log(m.text().slice(0, 1500)) })
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/src/features/hero-hand-detail/lab/index.html`)
  await page.waitForFunction(() => window.lab, null, { polling: 100 })
  const views = list(env.VIEWS, 'back,palm')
  const out = env.OUT || '.'
  fs.mkdirSync(out, { recursive: true })
  for (const f of list(env.ONLY, 'flame,tide,stone,gale')) {
    const said = await page.evaluate((f) => window.lab.load(f), f)
    if (said !== 'ok') { console.log(f, said); process.exitCode = 1; continue }
    const shots = list(env.STATES, 'rest,fist,cast').flatMap((state) => views.flatMap((view) => (env.BEFORE ? [false, true] : [true]).map((on) => ({ faction: f, state, view, on }))))
    const url = await page.evaluate(([s, c]) => window.lab.sheet(s, c), [shots, views.length * (env.BEFORE ? 2 : 1)])
    fs.writeFileSync(`${out}/${f}.jpg`, Buffer.from(url.split(',')[1], 'base64'))
    console.log(`${out}/${f}.jpg`)
  }
  await browser.close()
})().catch((e) => { console.error(e); process.exit(1) })

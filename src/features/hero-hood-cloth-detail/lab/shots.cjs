// Pictures of the robe with and without the feature (npm run dev first), and PASS / FAIL for its shaders.
// env: PORT (47321), FACTIONS (stone,tide,flame,gale), OUT (/tmp/robe-cloth), SPEED (0 m/s), BEFORE=1 (without it as well)
const { chromium } = require('playwright')
const fs = require('fs')
const env = process.env
const OUT = env.OUT || '/tmp/robe-cloth'
const SPEED = Number(env.SPEED || 0)
const VIEWS = { front: [0.5, 3.4, 1.2, 0.9], hood: [0.6, 1.1, 1.65, 1.5], trim: [0.5, 0.75, 1.45, 1.3], hem: [2.6, 1.6, 0.75, 0.6] }

;(async () => {
  fs.mkdirSync(OUT, { recursive: true })
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 600, height: 700 } })
  let bad = 0
  page.on('pageerror', (e) => { bad++; console.log('FAIL', e.message) })
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/src/features/hero-hood-cloth-detail/lab/`)
  await page.waitForFunction(() => window.lab)
  for (const f of (env.FACTIONS || 'stone,tide,flame,gale').split(',')) {
    if (!(await page.evaluate((x) => window.lab.load(x), f))) { bad++; console.log('FAIL no hero for', f); continue }
    for (const on of env.BEFORE ? [false, true] : [true]) {
      await page.evaluate(([o, v]) => { window.lab.detail(o); window.lab.run(1.3, v) }, [on, SPEED])
      for (const [name, v] of Object.entries(VIEWS)) {
        await page.evaluate((a) => window.lab.view(...a), v)
        const url = await page.evaluate((a) => { window.lab.view(...a); return document.querySelector('canvas').toDataURL('image/png') }, v)
        fs.writeFileSync(`${OUT}/${f}-${name}${on ? '' : '-before'}.png`, Buffer.from(url.split(',')[1], 'base64'))
      }
    }
    const errors = await page.evaluate(() => window.lab.errors.splice(0))
    if (errors.length) bad++
    console.log(errors.length ? 'FAIL' : 'PASS', f, 'shaders', errors.join('\n').slice(0, 1500), JSON.stringify(await page.evaluate(() => window.lab.info())))
  }
  await browser.close()
  process.exit(bad ? 1 : 0)
})()

// Pictures of the outfits new and worn (npm run dev first), and PASS / FAIL for shaders and for going away whole.
// env: PORT (47321), FACTIONS (stone,tide,flame,gale), OUT (/tmp/gear-wear), VIEWS (front,bracer,belt,hem,boots,plates)
const { chromium } = require('playwright')
const fs = require('fs')
const env = process.env
const OUT = env.OUT || '/tmp/gear-wear'
const VIEWS = { front: [0.95, 0.5, 3.3, 0.3], bracer: ['hand_l', 1.0, 0.5, -0.02], belt: [1.07, 0.15, 0.62, 0.05], hem: [0.42, 0.6, 1.15, 0.2], boots: [0.17, 0.7, 0.75, 0.15], plates: ['upperarm_l', 0.8, 0.65, 0.2] }
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  fs.mkdirSync(OUT, { recursive: true })
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 620, height: 620 } })
  page.on('pageerror', (e) => say('page', false, e.message))
  page.on('console', (m) => { if (/could not be weathered/.test(m.text())) say('console', false, m.text()) })
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/src/features/hero-gear-weathering/lab/`)
  await page.waitForFunction(() => window.lab)
  const shoot = async (file, v) => {
    const url = await page.evaluate((a) => { window.lab.view(...a); return document.querySelector('canvas').toDataURL('image/png') }, v)
    fs.writeFileSync(`${OUT}/${file}.png`, Buffer.from(url.split(',')[1], 'base64'))
  }
  for (const f of (env.FACTIONS || 'stone,tide,flame,gale').split(',')) {
    if (!(await page.evaluate((x) => window.lab.load(x), f))) { say(`${f}: a hero`, false); continue }
    await page.evaluate(() => window.lab.run(1.2))
    for (const [name, v] of Object.entries(VIEWS)) {
      if (env.VIEWS && !env.VIEWS.includes(name)) continue
      if (name === 'plates') {
        // the wardrobe's cape with a shoulder plate
        const on = await page.evaluate(async () => { const ok = await window.lab.mantle('captain'); window.lab.run(1.2); return ok })
        say(`${f}: a mantle`, on)
      }
      for (const k of [1, 0]) {
        await page.evaluate((x) => window.lab.worn(x), k)
        await shoot(`${f}-${name}${k ? '' : '-before'}`, v)
      }
      await page.evaluate(() => window.lab.worn(1))
    }
    const i = await page.evaluate(() => window.lab.info())
    say(`${f}: worn`, i.heroes === 1 && i.layers >= 5 && i.shapes >= 2, JSON.stringify(i))
    const errors = await page.evaluate(() => window.lab.errors.splice(0))
    say(`${f}: shaders`, !errors.length, errors.join('\n').slice(0, 1500))
  }
  // away in the middle of it: the picture as if it had never been there, and no shape keeps its edges. And back again
  const [left, same, back] = await page.evaluate(() => {
    const { lab } = window
    // (nothing moves between the pictures)
    const draw = () => { lab.view(1, 0.5, 3); return document.querySelector('canvas').toDataURL('image/png') }
    lab.worn(0)
    const without = draw()
    lab.worn(1)
    const worn = draw()
    lab.plug(false)
    const gone = draw()
    const left = lab.left()
    lab.plug(true)
    lab.run(0.1)
    draw()
    return [left, without === gone && worn !== gone, [lab.info(), lab.errors.splice(0)]]
  })
  say('taken away whole', !left.length && same, left.join(', '))
  say('and put back', back[0].layers >= 5 && !back[1].length, JSON.stringify(back).slice(0, 900))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

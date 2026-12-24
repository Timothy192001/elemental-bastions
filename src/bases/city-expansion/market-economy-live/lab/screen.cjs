// Checks the trading screen in a real page at three sizes, by mouse, touch and keyboard, and that dispose leaves nothing
// behind (npm run dev first). env: OUT=<folder> PORT=47321. Exits 1 when something fails.
const { chromium } = require('playwright')
const fs = require('fs')
const OUT = process.env.OUT || '/tmp/caravan'
let bad = 0
;(async () => {
  fs.mkdirSync(OUT, { recursive: true })
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  await Promise.all([[1280, 800, false, 'stone'], [844, 390, true, 'flame'], [390, 844, true, 'tide']].map(async ([width, height, touch, f]) => {
    const tag = `${width}x${height}`
    const ok = (name, yes, more = '') => { if (!yes) bad++; console.log(yes ? 'PASS' : 'FAIL', tag, name, more) }
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, isMobile: touch })
    page.setDefaultTimeout(120000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(`http://127.0.0.1:${process.env.PORT || 47321}/src/bases/city-expansion/market-economy-live/lab/?visitor=${f}&low`)
    await page.waitForFunction(() => window.lab)
    const cost = await page.evaluate(async () => {
      const l = window.lab
      l.hold(true)
      await l.caravans.ready()
      l.run(1)
      l.stand(l.caravans.interactions[0])
      l.run(2)
      l.shoot([-1.5, 3.4, 12.5], [0, 1, 27], 52)
      window.leaked = 0
      addEventListener('keydown', () => window.leaked++)
      return l.info()
    })
    console.log('INFO', tag, JSON.stringify(cost))
    ok('opens for its zone only', await page.evaluate(() => !window.lab.caravans.interact('shop') && window.lab.caravans.interact(window.lab.zone)))
    const run = (s = 0.6) => page.evaluate((n) => window.lab.run(n), s)
    await run()
    const fit = await page.evaluate(() => {
      const p = document.querySelector('.ebcv-panel').getBoundingClientRect()
      const small = [...document.querySelectorAll('.ebcv-root button')].filter((b) => { const r = b.getBoundingClientRect(); return r.width < 44 || r.height < 44 }).map((b) => b.textContent)
      const wide = [...document.querySelectorAll('.ebcv-panel,.ebcv-body,.ebcv-deals,.ebcv-side')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.className)
      return { in: p.left >= 0 && p.top >= 0 && p.right <= innerWidth && p.bottom <= innerHeight, small, wide }
    })
    ok('fits the page', fit.in && !fit.wide.length, fit.wide.join())
    ok('buttons are 44 px', !fit.small.length, fit.small.join())
    await page.screenshot({ path: `${OUT}/screen-${tag}.png` })
    const press = (sel) => (touch ? page.locator(sel).first().tap() : page.locator(sel).first().click())
    const purse = () => page.evaluate(() => ({ g: window.lab.wallet.gold, e: window.lab.wallet.essence }))
    const a = await purse()
    await press('.ebcv-deal button:enabled')
    const b = await purse()
    ok('a deal is bought once', b.g < a.g && await page.evaluate(() => window.lab.trade.history.length === 1), `${a.g} -> ${b.g}`)
    await run()
    await page.screenshot({ path: `${OUT}/bought-${tag}.png` })
    await press('[aria-label="More essence"]')
    await press('.ebcv-side button.go')
    const c = await purse()
    ok('25 essence is weighed out', c.e === b.e + 25 && c.g < b.g)
    await run(1)
    ok('the purse shows it', await page.evaluate(() => document.querySelector('.ebcv-purse b').textContent === window.lab.wallet.gold.toLocaleString('en-US')))
    let inside = true
    for (let i = 0; i < 20; i++) { await page.keyboard.press('Tab'); inside &&= await page.evaluate(() => !!document.activeElement.closest('.ebcv-root')) }
    ok('Tab stays inside', inside)
    ok('keys do not reach the game', await page.evaluate(() => window.leaked === 0))
    await page.keyboard.press('Escape')
    ok('Escape closes', await page.evaluate(() => document.querySelector('.ebcv-root').hidden))
    await page.keyboard.press('w')
    ok('keys work again', await page.evaluate(() => window.leaked === 1))
    const left = await page.evaluate(async () => {
      const l = window.lab, c = l.caravans, before = l.info()
      c.interact(l.zone)
      c.dispose()
      c.dispose()
      const gone = !document.querySelector('.ebcv-root') && !c.group.parent
      const look = () => { l.shoot([-1.5, 3.4, 12.5], [0, 1, 27], 52); const i = l.info(); return `${i.geometries} ${i.textures} ${i.surfaces}` }
      const empty = look()
      // (without people: the hero module keeps its fighters' shared files on purpose)
      l.put('gale', 2, true, true)
      await l.caravans.ready()
      l.run(0.5)
      const full = look()
      l.caravans.dispose()
      return { gone, before: before.surfaces, empty, full, after: look() }
    })
    ok('dispose leaves nothing', left.gone && left.empty.endsWith(' 0') && left.after === left.empty && left.full !== left.empty, JSON.stringify(left))
    ok('no page errors', !errors.length, errors.join(' | '))
    await page.close()
  }))
  await browser.close()
  process.exit(bad ? 1 : 0)
})()

// The barracks used as a player would, in a real page. With `npm run dev` running:
//   node src/bases/city-expansion/garrison-barracks/lab/check.cjs [faction]
const { chromium } = require('playwright')
const [faction = 'stone'] = process.argv.slice(2)
let bad = 0
const check = (name, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', name, more) }
;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(`http://127.0.0.1:${process.env.PORT || 47321}/${__dirname.split('/elemental-bastions/')[1]}/?still&faction=${faction}&quality=low`)
  await page.waitForFunction('window.lab', null, { timeout: 60000 })
  check('soldiers stand in the yard', await page.evaluate(() => window.lab.barracks.ready))
  const at = (id) => page.evaluate((zone) => {
    const p = window.lab.barracks.interactionPoints().find((x) => x.zoneId === zone)
    Object.assign(window.lab.player, { x: p.x, z: p.z })
    window.lab.play(0.3)
    window.lab.draw()
  }, id)
  const squad = (id) => page.evaluate((i) => window.lab.book().garrison.squads[i] ?? null, id)
  const open = () => page.evaluate(() => window.lab.barracks.isOpen)

  await at('garrison-infantry')
  check('a prompt at the infantry', await page.getByText('Inspect Infantry').isVisible())
  await page.keyboard.press('e')
  check('E opens the inspector', await open())
  const gold = () => page.evaluate(() => window.lab.book().resources.gold)
  const was = await gold()
  await page.locator('.ebgb-gear button').first().tap()
  check('upgrade: paid and carried', (await gold()) < was && (await squad('infantry-1')).weapon === 2, `${was} to ${await gold()}`)
  await page.locator('.ebgb-tabs button', { hasText: 'Banner' }).tap()
  await page.locator('[aria-label="Cloth"] button').nth(4).tap()
  await page.locator('[aria-label="Emblem"] button').nth(5).tap()
  const b = (await squad('infantry-1')).banner
  check('banner: dyed, and another emblem', b.field === 4 && b.emblem === 'star')
  await page.locator('.ebgb-squads button', { hasText: 'Shield' }).tap()
  await page.locator('.ebgb-tabs button', { hasText: 'Orders' }).tap()
  await page.locator('.ebgb-post', { hasText: 'Wall Defense' }).tap()
  check('orders: to the wall', (await squad('shield-1')).post === 'wall')
  await page.evaluate(() => window.lab.play(0.5))
  check('they set off', await page.evaluate(() => window.lab.barracks.info().marching > 0))
  await page.evaluate(() => window.lab.play(18, 0.1))
  check('and get there', await page.evaluate(() => window.lab.barracks.info().marching === 0))
  await page.keyboard.press('Escape')
  check('Escape closes it', !(await open()))
  await at('garrison-shield')
  check('hailed from under the wall', await page.getByText('Inspect Shield Bearers').isVisible())
  await at('garrison-armory')
  await page.getByText('Open Armory').tap()
  check('a tap at the armory opens it', await open())

  const cost = await page.evaluate(() => {
    const { lab } = window
    const { gl } = { gl: lab.renderer.getContext() }
    const t = performance.now()
    for (let i = 0; i < 200; i++) lab.barracks.update(1 / 60, lab.player)
    const ms = (performance.now() - t) / 200
    lab.view([3, 8, 25], [0, 2, -1])
    gl.finish()
    return { ms: +ms.toFixed(3), ...lab.info().render, own: lab.barracks.info() }
  })
  check('light enough for a phone', cost.ms < 2 && cost.calls <= 90, JSON.stringify(cost))
  const left = await page.evaluate(async () => {
    const { lab } = window
    lab.barracks.dispose()
    lab.barracks.update(0.1, lab.player)
    lab.draw()
    const first = { ...lab.renderer.info.memory }
    const later = await lab.again()
    const grown = Math.max(later.geometries - first.geometries, later.textures - first.textures)
    return { grown, ...later, sheet: !!document.querySelector('.ebgb-root'), styles: [...document.querySelectorAll('style')].filter((s) => s.textContent.includes('ebgb-')).length }
  })
  // (the page's own light and ground stay, and the fighter's files, on the game's own shelf: neither may grow)
  check('taken away, nothing piles up on the card', left.grown === 0 && !left.sheet && !left.styles, JSON.stringify(left))
  check('no errors', !errors.length, errors.join('; '))
  await browser.close()
  process.exitCode = bad ? 1 : 0
})()

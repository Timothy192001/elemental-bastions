// The forge in a real page: walk up, open with E, forge a piece, leave with Escape, take it all down again. With
// `npm run dev` running: node src/bases/city-expansion/forge-detail/lab/check.cjs [out dir]
const { chromium } = require('playwright')
const out = process.argv[2]
let bad = 0
const ok = (what, pass, more = '') => {
  if (!pass) bad++
  console.log(pass ? 'PASS' : 'FAIL', what, more)
}
const SIZES = [['phone', 844, 390, true, 'tide'], ['desktop', 1280, 800, false, 'flame'], ['upright', 390, 844, true, 'gale']]
;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  await Promise.all(SIZES.map(async ([name, width, height, touch, faction]) => {
    const page = await (await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: 1 })).newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    await page.goto(`http://127.0.0.1:${process.env.PORT || 47321}/src/bases/city-expansion/forge-detail/lab/?still&faction=${faction}&tier=mix${touch ? '&quality=low' : ''}`)
    await page.waitForFunction('window.lab', null, { timeout: 60000 })
    ok(`${name}: the smith came`, await page.evaluate(() => lab.forge.ready))
    ok(`${name}: no prompt from the street`, await page.evaluate(() => (lab.play(0.1), !lab.info().prompt)))
    await page.evaluate(() => { lab.player.z = -0.4; lab.play(0.3) })
    ok(`${name}: prompt at the anvil`, await page.locator('.ebwk-prompt').isVisible())
    if (touch) await page.locator('.ebwk-prompt').tap()
    else await page.keyboard.press('e')
    ok(`${name}: the panel opens`, await page.locator('.ebfd-root').isVisible())
    ok(`${name}: the prompt goes`, !(await page.locator('.ebwk-prompt').isVisible()))
    await page.evaluate(() => lab.play(0.2))
    if (out) await page.screenshot({ path: `${out}/panel-${name}.png` })
    const small = await page.evaluate(() => {
      const box = document.querySelector('.ebfd-root').getBoundingClientRect()
      const off = []
      for (const b of document.querySelectorAll('.ebfd-root button')) {
        const r = b.getBoundingClientRect()
        if (r.width < 43.5 || r.height < 43.5 || r.right > box.right + 1 || r.left < box.left - 1 || b.scrollWidth > b.clientWidth + 1) off.push(`${b.dataset.key} ${Math.round(r.width)}x${Math.round(r.height)}`)
      }
      const foot = document.querySelector('.ebfd-foot').getBoundingClientRect()
      if (foot.bottom > innerHeight) off.push('foot')
      return off
    })
    ok(`${name}: buttons large enough and on the sheet`, small.length === 0, small.join(', '))
    // raise the hero's weapon: 3 -> 4
    const before = await page.evaluate(() => lab.bench())
    const calls = await page.evaluate(() => lab.info().memory)
    await page.locator('[data-key=forge]').click()
    const after = await page.evaluate(() => (lab.play(0.3), { bench: lab.bench(), info: lab.info(), heard: lab.heard }))
    ok(`${name}: paid and made`, after.bench.resources.gold < before.resources.gold && after.bench.resources.essence < before.resources.essence && after.bench.items[`${faction}-hero-weapon`].tier === 4)
    ok(`${name}: rack and plinth show it, still hot`, after.info.tiers['hero-weapon'] === 4 && after.info.shown.tier === 4 && after.info.shown.heat > 0.8 && after.heard.forged === 1)
    if (out) await page.screenshot({ path: `${out}/forged-${name}.png` })
    await page.locator('[data-key=design-swift], [data-key^=design-]').nth(1).click()
    ok(`${name}: a new design can be reshaped`, await page.locator('[data-key=reshape]').isVisible())
    await page.locator('[data-key=tab-gadgets]').click()
    ok(`${name}: three gadgets`, (await page.locator('.ebfd-piece').count()) === 3)
    for (const id of ['army', 'hero', 'gadgets', 'hero']) for (const b of await page.locator(`[data-key=tab-${id}]`).all()) await b.click()
    const held = await page.evaluate(() => (lab.play(0.1), lab.info().memory))
    ok(`${name}: turning pages keeps nothing`, held.geometries <= calls.geometries + 4 && held.textures === calls.textures, `${calls.geometries} -> ${held.geometries}`)
    await page.keyboard.press('Tab')
    ok(`${name}: the keyboard stays on the sheet`, await page.evaluate(() => !!document.activeElement.closest('.ebfd-root')))
    await page.keyboard.press('Escape')
    ok(`${name}: Escape closes`, !(await page.locator('.ebfd-root').isVisible()) && !(await page.evaluate(() => lab.forge.isOpen)))
    const cost = await page.evaluate(() => {
      const t = performance.now()
      for (let i = 0; i < 200; i++) lab.forge.update(1 / 60, lab.player)
      return { ms: (performance.now() - t) / 200, ...lab.forge.info() }
    })
    ok(`${name}: within its budget`, cost.draws <= 45 && cost.triangles < 130000, `${cost.draws} draws, ${cost.triangles} triangles, ${cost.ms.toFixed(2)} ms a frame`)
    let least = 180
    for (let i = 0; i < 24; i++) least = Math.min(least, ...(await page.evaluate(() => (lab.play(0.63), lab.info().elbows))))
    ok(`${name}: elbows always bent`, least > 25, `${least.toFixed(0)} degrees at least`)
    ok(`${name}: blows, water`, await page.evaluate(() => lab.heard.strikes > 5 && lab.heard.quenches >= 1))
    ok(`${name}: a burst flies`, await page.evaluate(() => lab.burst(3) > 10))
    const left = await page.evaluate(() => {
      lab.forge.dispose()
      lab.forge.dispose()
      lab.forge.update(0.1)
      lab.view([0, 3, 9], [0, 1, 0])
      return { info: lab.info().memory, dom: document.querySelectorAll('.ebfd-root,.ebwk-prompt').length, kids: lab.forge.group.children.length }
    })
    // (the fighter's own shapes and pictures belong to every fighter of its kind and stay)
    ok(`${name}: nothing left behind`, left.dom === 0 && left.kids === 0 && left.info.geometries < 25, JSON.stringify(left.info))
    ok(`${name}: no errors`, errors.length === 0, errors.join(' | ').slice(0, 400))
  }))
  await browser.close()
  console.log(bad ? `${bad} failed` : 'all passed')
  process.exit(bad ? 1 : 0)
})()

// The War Table panel in a real page (npm run dev first): PASS / FAIL, and pictures in OUT. env: PORT=47321
const { chromium } = require('playwright')
const fs = require('fs')
const OUT = process.env.OUT || '/tmp/war-room'
let bad = 0
const ok = (what, yes) => { if (!yes) bad++; console.log(yes ? 'PASS' : 'FAIL', what) }
;(async () => {
  fs.mkdirSync(OUT, { recursive: true })
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  await Promise.all([[844, 390, 'stone'], [390, 844, 'gale'], [1280, 800, 'flame']].map(async ([width, height, faction]) => {
    const at = `${width}x${height}`
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 900 })
    page.setDefaultTimeout(60000)
    page.on('pageerror', (e) => ok(`${at} ${e.message}`, false))
    await page.goto(`http://127.0.0.1:${process.env.PORT || 47321}/src/bases/city-expansion/war-room/lab/?faction=${faction}&low`)
    await page.waitForFunction(() => window.lab)
    await page.evaluate(() => { window.lab.hold(true); window.lab.walker.state.z = 2.9; window.lab.walker.state.x = 0; window.lab.step(3) })
    ok(`${at} the table prompts`, (await page.textContent('body > button')).includes('War Table'))
    await page.evaluate(() => document.querySelector('body > button').click())
    await page.evaluate(() => window.lab.step(2))
    ok(`${at} and opens`, await page.isVisible('.ebwr-root'))
    for (const tab of ['Army and defense', 'Factions', 'Trophies']) {
      await page.click(`.ebwr-tabs button:text-is("${tab}")`)
      if (tab === 'Factions') await page.click('[data-faction=tide]')
      const m = await page.evaluate(() => {
        const b = document.querySelector('.ebwr-body')
        return { wide: document.documentElement.scrollWidth <= innerWidth && b.scrollWidth <= b.clientWidth, more: b.scrollHeight - b.clientHeight,
          small: [...document.querySelectorAll('.ebwr-root button')].filter((x) => { const r = x.getBoundingClientRect(); return r.height < 44 || r.width < 44 || r.right > innerWidth }).length }
      })
      ok(`${at} ${tab}: nothing runs off the side, buttons are 44 px (scrolls ${m.more})`, m.wide && !m.small)
      await page.screenshot({ path: `${OUT}/ui-${at}-${tab.split(' ')[0]}.jpg`, type: 'jpeg', quality: 90 })
    }
    for (let i = 0; i < 9; i++) await page.keyboard.press('Tab')
    ok(`${at} Tab stays inside`, await page.evaluate(() => !!document.activeElement.closest('.ebwr-root')))
    await page.click('.ebwr-tabs button:first-child')
    await page.evaluate(() => window.lab.set({ defense: { walls: 0.1, turretsReady: 0, turretsTotal: 6 } }))
    ok(`${at} it follows the city while open`, (await page.textContent('.ebwr-body')).includes('Base exposed'))
    await page.keyboard.press('Escape')
    ok(`${at} Escape leaves`, !(await page.isVisible('.ebwr-root')))
    ok(`${at} keys go back to the game`, await page.evaluate(() => { let n = 0; const f = () => n++; addEventListener('keydown', f); dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' })); removeEventListener('keydown', f); return n === 1 }))
    await page.evaluate(() => window.lab.room.interact('war-faction-tide'))
    ok(`${at} a showcase opens its faction`, (await page.textContent('.ebwr-body h3')).startsWith('Tide'))
    const left = await page.evaluate(() => { const l = window.lab; l.room.dispose(); l.shoot([0, 5, 9], [0, 0, 0]); return { roots: document.querySelectorAll('.ebwr-root').length, pictures: l.info().pictures, geometries: l.memory().geometries - l.empty.geometries, textures: l.memory().textures - l.empty.textures } })
    ok(`${at} nothing is left behind ${JSON.stringify(left)}`, !left.roots && !left.pictures && left.geometries <= 0 && left.textures <= 1)
  }))
  await browser.close()
  console.log(bad ? `${bad} FAILED` : 'all passed')
  process.exit(bad ? 1 : 0)
})()

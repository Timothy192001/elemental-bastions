// The whole way round in the built game, PASS / FAIL: city, Arena, reward, city, wing, reload; the raid; a siege.
// env: PORT (47321), PART: arena | raid | siege, SIZE (844x390), OUT=<folder> (pictures)
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const { PORT = 47321, PART = 'arena', SIZE = '844x390', OUT } = process.env
const [width, height] = SIZE.split('x').map(Number)
let bad = 0
const say = (line, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', PART, SIZE, line, more) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: width < 1000, hasTouch: width < 1000 })).newPage()
  page.setDefaultTimeout(120000)
  const errors = []
  // (three.js asks after shaders of a city that has been closed: on main too, 25 Dec)
  page.on('pageerror', (e) => { if (!/isReady/.test(e.message)) errors.push(e.message) })
  page.on('console', (m) => { if (/switched off|one-player/.test(m.text())) errors.push(m.text().slice(0, 400)) })
  await page.addInitScript(() => {
    if (localStorage.getItem('eb_tutorial_seen')) return
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'stone', resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('elemental-bases-progress-v1', JSON.stringify({ version: 1, wallet: { gold: 250, essence: 50 }, levels: { 'citadel-vault': 2 }, rosters: { stone: { capacity: 20, troops: { vanguard: { 1: 6 } } } } }))
  })
  const boot = async () => {
    await page.goto(`http://127.0.0.1:${PORT}/`)
    await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
    await page.evaluate(() => document.querySelectorAll('.ebmn-root').forEach((e) => (e.hidden = true)))
  }
  const shot = async (name) => {
    if (!OUT) return
    fs.mkdirSync(OUT, { recursive: true })
    await page.screenshot({ path: path.join(OUT, `${PART}-${name}-${SIZE}.jpg`), type: 'jpeg', quality: 85 })
  }
  const inCity = () => page.waitForFunction(() => window.__bastions.cityInfo()?.ready, null, { polling: 200 })
  const profile = () => page.evaluate(() => { const p = window.__bastions.baseInfo().profile; return { gold: p.wallet.gold, stone: p.stone, housing: p.housing, levels: p.levels, rosters: p.rosters } })
  const click = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel)
  const card = async () => {
    await page.waitForSelector('.ebhr-card')
    return page.evaluate(() => {
      const c = document.querySelector('.ebhr-card')
      const r = c.getBoundingClientRect()
      const hit = [...document.querySelectorAll('.ebct-top button,.ebst-tabs button,.ebgd-hint button')].filter((b) => { const q = b.getBoundingClientRect(); return q.width && getComputedStyle(b).visibility === 'visible' && q.left < r.right && q.right > r.left && q.top < r.bottom && q.bottom > r.top }).map((b) => b.textContent)
      return { text: c.innerText, fits: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, hit }
    })
  }
  const home = async (name) => {
    await inCity()
    const c = await card()
    say('back in the city, with a report clear of the buttons', c.fits && !c.hit.length, JSON.stringify(c))
    await shot(name)
  }

  await boot()
  const first = await profile()
  say('a version 1 save reads on', first.stone === 0 && first.levels['citadel-vault'] === 2)
  await page.evaluate(() => window.__bastions.openCity())
  await inCity()

  if (PART === 'arena') {
    await page.evaluate(() => window.__bastions.openBase('arena'))
    await click('.ebag-root:not([hidden]) .ebag-enter')
    await page.waitForFunction(() => ['intro', 'play'].includes(window.__bastions.state) && document.getElementById('boot').hidden, null, { polling: 200 })
    await page.evaluate(() => { window.__bastions.skipIntro(); window.__bastions.forceEnd('win') })
    await page.waitForFunction(() => window.__bastions.state === 'ended')
    const text = await page.evaluate(() => document.getElementById('ebst-end').textContent)
    const paid = await profile()
    say('the end screen says what it paid, stone too', /gold.*stone/.test(text) && paid.stone > 0 && paid.gold > first.gold, text)
    await shot('end')
    await click('#rechoose')
    await home('home')
    // a wing, out of stone
    await page.evaluate(() => { const k = 'elemental-bases-progress-v1'; const p = JSON.parse(localStorage.getItem(k)); p.stone += 60; localStorage.setItem(k, JSON.stringify(p)); window.__bastions.openBase('base') })
    await page.waitForSelector('.ebhr-stone')
    say('the report does not lie over the base screen', !(await page.$('.ebhr-card')))
    await page.evaluate(() => { [...document.querySelectorAll('.ebst-tabs button')].find((b) => b.textContent === 'Upgrades').click() })
    await page.waitForSelector('.ebhr-wings button:enabled')
    await page.evaluate(() => document.querySelector('.ebhr-wings').scrollIntoView())
    const size = await page.evaluate(() => {
      const bar = document.querySelector('.ebst-root .ebph-bar')
      const cells = [...bar.children].map((c) => c.getBoundingClientRect())
      return { out: cells.filter((r) => r.left < 0 || r.right > innerWidth + 0.5).length, cut: [...bar.querySelectorAll('.ebph-value')].filter((v) => { const t = v.getBoundingClientRect(); const c = v.closest('.ebph-cell').getBoundingClientRect(); return t.right > c.right + 0.5 }).length, small: document.querySelector('.ebhr-wings button').getBoundingClientRect().height }
    })
    say('the bar has room for stone', !size.out && !size.cut && size.small >= 44, JSON.stringify(size))
    await shot('wings')
    await click('.ebhr-wings button')
    await page.waitForTimeout(1300)
    const built = await profile()
    say('a wing is built and the army has more room', built.housing.wings === 1 && built.stone === paid.stone, await page.evaluate(() => document.querySelector('.ebph-army').getAttribute('aria-label')))
    await shot('built')
    await boot()
    const again = await profile()
    say('all of it is there after a reload', JSON.stringify([again.gold, again.stone, again.housing, again.levels]) === JSON.stringify([built.gold, built.stone, built.housing, built.levels]), JSON.stringify(again.housing))
    // damaged on the device: from the second copy
    await page.evaluate(() => { localStorage.setItem('elemental-bases-progress-v1', '{"broken'); Storage.prototype.setItem = () => {} })
    await boot()
    say('and after damage', (await profile()).housing.wings === 1)
  }

  if (PART === 'raid') {
    await page.evaluate(() => window.__bastions.cityDefend(true))
    await page.waitForFunction(() => window.__bastions.cityRaid())
    await page.evaluate(() => { const r = window.__bastions.cityRaid().raid; r.wave = 5; r.phase = 'held' })
    await page.waitForFunction((g) => window.__bastions.baseInfo().profile.wallet.gold > g, first.gold)
    const paid = await profile()
    say('a held city pays into the base', paid.stone > 0 && paid.housing.beds === 1, JSON.stringify(paid))
    await page.waitForTimeout(1500)
    say('no report over the raid\'s own card', !(await page.$('.ebhr-card')))
    await page.evaluate(() => window.__bastions.cityDefend(false))
    await home('home')
    say('paid once', (await profile()).stone === paid.stone)
  }

  if (PART === 'siege') {
    await page.evaluate(() => window.__bastions.openBase('base'))
    await page.evaluate(() => [...document.querySelectorAll('.ebst-place')].find((b) => /War Gate/.test(b.textContent)).click())
    await page.waitForSelector('.ebwg-root:not([hidden]) .ebwg-defend .ebwg-go')
    await click('.ebwg-defend .ebwg-go')
    await page.waitForSelector('.ebqs-ai')
    await click('.ebqs-ai')
    await page.waitForFunction(() => window.__bastions.siegeInfo() && ['intro', 'play'].includes(window.__bastions.state) && document.getElementById('boot').hidden, null, { polling: 300 })
    await page.evaluate(() => { window.__bastions.siegeSkip(); window.__bastions.skipIntro(); window.__bastions.siegeMatch().end('defender', 'troops-lost') })
    await page.waitForFunction(() => window.__bastions.state === 'ended')
    const text = await page.evaluate(() => document.getElementById('ebst-end').textContent)
    const paid = await profile()
    say('the siege pays gold, stone and army cap', /gold.*stone.*army cap/.test(text) && paid.housing.beds === 1, text)
    await shot('end')
    await click('#rechoose')
    await home('home')
  }
  say('no errors', !errors.length, errors.join(' | '))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error('FAIL', PART, SIZE, e.message); process.exit(1) })

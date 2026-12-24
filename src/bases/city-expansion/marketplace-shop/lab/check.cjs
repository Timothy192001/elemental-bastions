// The shop in a real page, PASS / FAIL, on four screens: sizes, every shelf, trades, reload, keys, a device that keeps
// nothing. Start `npm run dev`, then: node src/bases/city-expansion/marketplace-shop/lab/check.cjs [picture folder]
const fs = require('fs')
const { chromium } = require('playwright')
const out = process.argv[2]
const LAB = `http://127.0.0.1:${process.env.PORT || 47321}/src/bases/city-expansion/marketplace-shop/lab/`
const SCREENS = { desktop: [1280, 800, 'tide'], phone: [844, 390, 'flame'], small: [667, 375, 'gale'], upright: [390, 844, 'stone'] }
let bad = 0

async function run(browser, name) {
  const [width, height, faction] = SCREENS[name]
  const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${name}: ${what}`, ok ? '' : more) }
  const ctx = await browser.newContext({ viewport: { width, height }, ...(name === 'desktop' ? {} : { isMobile: true, hasTouch: true }) })
  const page = await ctx.newPage()
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errors.push(m.text()) })
  const load = async (q = '') => { await page.goto(LAB + q); await page.waitForFunction(() => window.marketLab) }
  const press = (key) => page.click(`[data-key="${key}"]`)
  const line = () => page.textContent('.ebmk-say')
  const purse = () => page.$$eval('.ebmk-purse b', (b) => b.map((x) => Number(x.textContent.replace(/,/g, ''))))
  const card = (key) => page.$eval(`[data-key="${key}"]`, (b) => b.closest('.ebmk-card').innerText)
  const shot = async (n) => { if (out) fs.mkdirSync(out, { recursive: true }), await page.screenshot({ path: `${out}/${name}-${n}.jpg`, type: 'jpeg', quality: 88 }) }

  await load(`?faction=${faction}&gold=800&essence=150&shards=30`)
  for (const tab of ['buildings', 'ammo', 'looks', 'materials', 'sell']) {
    await press(`tab:${tab}`)
    const r = await page.evaluate(() => {
      const wrong = []
      const main = document.querySelector('.ebmk-main')
      if (main.scrollWidth > main.clientWidth) wrong.push('scrolls sideways')
      if (main.clientHeight < innerHeight * 0.45) wrong.push(`shelf only ${main.clientHeight} high`)
      for (const b of document.querySelectorAll('.ebmk-root button')) {
        b.scrollIntoView({ block: 'nearest' })
        const q = b.getBoundingClientRect()
        if (q.height < 43.5 || q.width < 43.5) wrong.push(`${b.textContent} is ${q.width}x${q.height}`)
        if (b.scrollWidth > b.clientWidth + 1) wrong.push(`${b.textContent} is cut`)
        if (!b.contains(document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2))) wrong.push(`${b.textContent} is covered`)
      }
      for (const e of document.querySelectorAll('.ebmk-card *, .ebmk-purse span')) if (e.getBoundingClientRect().right > innerWidth) wrong.push(`${e.textContent} runs off`)
      main.scrollTop = 0
      return wrong
    })
    say(`${tab} fits`, !r.length, r.join('; '))
    await shot(tab)
  }

  await press('tab:materials')
  await press('many:5')
  await press('buy:stone')
  say('five stone bought', (await purse())[0] === 650 && /Bought 5 Dressed Stone for 150 gold/.test(await line()), await line())
  await press('tab:buildings')
  say('materials go into an upgrade', /and 2 stone/.test(await card('upgrade:outer-walls')), await card('upgrade:outer-walls'))
  await press('upgrade:outer-walls')
  say('upgraded', (await purse())[0] === 560 && /level 2/.test(await line()), await line())
  const blocked = await card('upgrade:outer-walls')
  await page.click('[data-key="upgrade:outer-walls"]', { force: true })
  say('what is refused says why and does nothing', /Needs Citadel Vault level 2/.test(blocked) && (await purse())[0] === 560, blocked)
  await press('tab:ammo')
  await press('many:max')
  await page.click('.ebmk-card .ebmk-do >> nth=0')
  say('as much ammunition as goes', /Bought 46 /.test(await line()), await line())
  await press('tab:looks')
  await page.click('.ebmk-card .ebmk-do >> nth=0')
  say('a look bought and put on', (await purse())[2] === 16 && /is yours, and on/.test(await line()), await line())
  await press('tab:sell')
  await press('many:1')
  const [gold] = await purse()
  await press('sell:stone')
  say('a stone sold back', (await purse())[0] === gold + 15, await line())

  const was = await purse()
  await load('?tab=sell')
  say('all of it is there after a reload', JSON.stringify(await purse()) === JSON.stringify(was) && /2 in store/.test(await card('sell:stone')), JSON.stringify(await purse()))
  await press('many:max')
  await press('sell:stone')
  say('the last one sold: the focus stays on the screen', await page.evaluate(() => document.activeElement.dataset.key === 'tab:sell'))

  await page.keyboard.press('ArrowRight')
  say('arrow keys walk the shelves', await page.evaluate(() => window.marketLab.isOpen && document.activeElement.dataset.key === 'tab:buildings'))
  for (let i = 0; i < 9; i++) await page.keyboard.press('Tab')
  say('Tab stays on the screen', await page.evaluate(() => !!document.activeElement.closest('.ebmk-root')))
  await page.keyboard.press('Escape')
  say('Escape closes it', await page.evaluate(() => !window.marketLab.isOpen && !document.querySelector('.ebmk-root').getClientRects().length))

  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('full') }; window.marketLab.open('materials') })
  await press('many:1')
  const [before] = await purse()
  await press('buy:timber')
  say('a device that keeps nothing: told, and not charged', /does not keep saves/.test(await line()) && (await purse())[0] === before, await line())
  say('no errors', !errors.length, errors.join('\n'))
  await ctx.close()
}

;(async () => {
  const browser = await chromium.launch()
  await Promise.all(Object.keys(SCREENS).map((n) => run(browser, n)))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

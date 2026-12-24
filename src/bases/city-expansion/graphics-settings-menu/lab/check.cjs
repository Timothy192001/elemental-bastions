// The drawer in a real page, PASS / FAIL, on four screens. Start `npm run dev`, then:
// node src/bases/city-expansion/graphics-settings-menu/lab/check.cjs [picture folder]
const fs = require('fs')
const { chromium } = require('playwright')
const out = process.argv[2]
const LAB = `http://127.0.0.1:${process.env.PORT || 47321}/src/bases/city-expansion/graphics-settings-menu/lab/`
const SCREENS = { desktop: [1280, 800], phone: [844, 390], small: [667, 375], upright: [390, 844] }
let bad = 0

async function run(browser, name) {
  const [width, height] = SCREENS[name]
  const touch = name !== 'desktop'
  const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${name}: ${what}`, ok ? '' : more) }
  const ctx = await browser.newContext({ viewport: { width, height }, ...(touch ? { isMobile: true, hasTouch: true } : {}) })
  const page = await ctx.newPage()
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const load = async (q = '') => { await page.goto(LAB + q); await page.waitForFunction(() => window.settingsLab); await page.waitForTimeout(300) }
  const get = () => page.evaluate(() => window.settingsLab.store.get())
  const lab = (k) => page.evaluate((k) => window.settingsLab[k], k)
  const press = (s) => (touch ? page.tap(s) : page.click(s))
  const slide = (key, v) => page.$eval(`[data-key="${key}"]`, (e, v) => { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })) }, v)
  if (out) fs.mkdirSync(out, { recursive: true })

  await load('?more=1')
  for (const tab of ['graphics', 'sound', 'controls']) {
    await press(`[data-tab="${tab}"]`)
    const wrong = await page.evaluate(() => {
      const wrong = []
      const body = document.querySelector('.ebgq-body')
      if (body.scrollWidth > body.clientWidth) wrong.push('scrolls sideways')
      for (const b of document.querySelectorAll('.ebgq-root :is(button,input)')) {
        if (!b.getClientRects().length) continue
        b.scrollIntoView({ block: 'nearest' })
        const r = (b.type === 'checkbox' ? b.closest('label') : b).getBoundingClientRect()
        const what = b.textContent || b.dataset.key
        if (r.height < 43.5 || r.width < 43.5) wrong.push(`${what} is ${r.width}x${r.height}`)
        if (r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight + 0.5) wrong.push(`${what} is off the screen`)
        if (b.tagName === 'BUTTON' && b.scrollWidth > b.clientWidth + 1) wrong.push(`${what} is cut`)
        const q = b.getBoundingClientRect()
        if (!b.contains(document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2))) wrong.push(`${what} is covered`)
      }
      body.scrollTop = 0
      return wrong
    })
    say(`${tab} fits`, !wrong.length, wrong.join('; '))
    if (out) await page.screenshot({ path: `${out}/${name}-${tab}.jpg`, type: 'jpeg', quality: 88 })
  }
  say('the reference is for this device', new RegExp(touch ? 'Left thumb' : 'W A S D').test(await page.textContent('.ebgq-keys')))
  await press('[data-value="match"]')
  say('and for a match', /Punch/.test(await page.textContent('.ebgq-keys')))
  await slide('sensitivity', 1.6)
  await press('[data-tab="sound"]')
  await slide('master', 0)
  say('volume at nothing reads Off', (await page.textContent('[data-out="master"]')) === 'Off')
  await press('[data-tab="graphics"]')
  await press('[data-value="few"]')
  await press('[data-key="shadows"]')
  await press('[data-value="mobile"]')
  say('Mobile has no shadow switch', await page.$eval('[data-key="shadows"]', (e) => e.disabled))
  await press('[data-key="reduceMotion"]')
  let s = await get()
  say('every touch is in the store', s.quality === 'mobile' && s.particles === 'few' && !s.shadows && s.reduceMotion && s.master === 0 && s.sensitivity === 1.6, JSON.stringify(s))
  say('listeners heard each once', JSON.stringify(await lab('changes')) === '[["sensitivity"],["master"],["particles"],["shadows"],["quality"],["reduceMotion"]]', JSON.stringify(await lab('changes')))
  await page.evaluate(() => window.settingsLab.store.set({ quality: 'high' }))
  say('a change from elsewhere shows', (await page.getAttribute('[data-value="high"]', 'aria-pressed')) === 'true')
  await press('.ebgq-done')
  say('Done closes', !(await page.$('.ebgq-root')) && (await lab('closed')) === 1)
  await load()
  s = await get()
  say('kept over a reload', s.quality === 'high' && s.particles === 'few' && !s.shadows && s.master === 0 && s.sensitivity === 1.6, JSON.stringify(s))
  await press('[data-do="reset"]')
  s = await get()
  say('reset', s.quality === 'auto' && s.shadows && s.particles === 'full' && s.master === 1 && !s.reduceMotion, JSON.stringify(s))

  if (!touch) {
    await page.click('[data-tab="sound"]')
    await page.focus('[data-key="music"]')
    await page.keyboard.press('ArrowRight')
    say('arrows move a slider', (await get()).music === 0.75, String((await get()).music))
    await page.focus('.ebgq-done')
    await page.keyboard.press('Tab')
    say('Tab stays inside', await page.evaluate(() => document.activeElement.dataset.do === 'close' && !!document.activeElement.closest('.ebgq-head')))
    await page.keyboard.press('Shift+Tab')
    say('and backwards', await page.evaluate(() => document.activeElement.classList.contains('ebgq-done')))
    await page.keyboard.press('KeyP')
    await page.mouse.wheel(0, 50)
    say('nothing reaches the game', (await lab('leaked')) === 0, String(await lab('leaked')))
    await page.keyboard.press('Escape')
    say('Escape closes, focus goes back', await page.evaluate(() => !document.querySelector('.ebgq-root') && document.activeElement.id === 'opener'))
    await page.keyboard.press('Enter')
    say('opens again on the last tab', (await page.getAttribute('[data-tab="sound"]', 'aria-selected')) === 'true')
    await page.mouse.click(100, 400)
    say('a click beside it closes', !(await page.$('.ebgq-root')))
    await load('?more=1&note=Hello')
    say('the note shows', (await page.textContent('.ebgq-note')) === 'Hello')
    await page.click('[data-do="more"]')
    say('All settings takes over', (await lab('more')) === 1 && (await lab('closed')) === 0)
    await page.addInitScript(() => { Storage.prototype.setItem = () => { throw new Error('full') } })
    await load()
    await page.click('[data-value="few"]')
    say('says when nothing can be kept', /not saving/.test(await page.textContent('.ebgq-note')) && (await get()).particles === 'few')
  }
  say('no errors', !errors.length, errors.join('; '))
  await ctx.close()
}

;(async () => {
  const browser = await chromium.launch()
  await Promise.all(Object.keys(SCREENS).map((n) => run(browser, n).catch((e) => { bad++; console.log('FAIL', n, e.message) })))
  await browser.close()
  console.log(bad ? `${bad} FAILED` : 'all passed')
  process.exit(bad ? 1 : 0)
})()

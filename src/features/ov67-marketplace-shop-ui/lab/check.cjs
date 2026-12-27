// The Marketplace from the Build panel and from the base's Upgrades, in the built game on one phone size.
// `npm run build` and `npm run preview` first. env: PORT (47321), SIZE (844x390 or 390x844), OUT=<folder> (pictures). PASS / FAIL.
const { chromium } = require('playwright')
const fs = require('fs')
const env = process.env
const size = env.SIZE || '844x390'
const [width, height] = size.split('x').map(Number)
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${size}: ${what}`, more) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', reducedMotion: 'reduce', isMobile: true, hasTouch: true })
  const page = await context.newPage()
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (/switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'tide', resources: { gold: 900, essence: 100 } }))
    localStorage.setItem('elemental-bases-onboarding-v1', '{"over":true,"done":[]}')
  })
  const purse = () => page.evaluate(() => { const { gold, essence } = window.__bastions.baseInfo().profile.wallet; return `${gold}/${essence}` })
  const tap = (sel) => page.evaluate((s) => { const b = document.querySelector(s); if (!b) throw new Error(`no ${s}`); b.click() }, sel)
  const shop = () => page.evaluate(() => !!document.querySelector('.ebms-root:not([hidden])'))
  /** Boxes of what `sel` finds inside `box`: on the page, inside it, 44 px for buttons, none over another. */
  const clean = async (state, box, sel) => {
    const out = await page.evaluate(([box, sel]) => {
      const q = document.querySelector(box).getBoundingClientRect()
      const out = q.x < 0 || q.y < 0 || q.right > innerWidth + 0.5 || q.bottom > innerHeight + 0.5 ? [`${box} off the page`] : []
      const all = [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length).map((e) => [e.textContent.trim().slice(0, 30) || e.tagName, e.getBoundingClientRect(), e])
      if (!all.length) out.push('nothing to measure')
      all.forEach(([n, r, e], i) => {
        if (r.x < q.x - 0.5 || r.right > q.right + 0.5) out.push(`${n} sticks out`)
        if (e.matches('.ebow-door,.ebms-root button') && (r.width < 43.5 || r.height < 43.5)) out.push(`${n} is small`)
        for (const [m, p] of all.slice(i + 1)) if (r.x < p.right - 0.5 && p.x < r.right - 0.5 && r.y < p.bottom - 0.5 && p.y < r.bottom - 0.5) out.push(`${n} x ${m}`)
      })
      return out
    }, [box, sel])
    say(`${state}: nothing overlaps, sticks out or is too small`, !out.length, out.join('; '))
    if (env.OUT) { fs.mkdirSync(env.OUT, { recursive: true }); await page.screenshot({ path: `${env.OUT}/${size}-${state.replace(/\W+/g, '-')}.jpg`, type: 'jpeg', quality: 85 }) }
  }

  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot')?.hidden, null, { polling: 200 })

  // ---- the base's Upgrades ----
  await page.evaluate(() => window.__bastions.openBase('base'))
  await page.evaluate(() => [...document.querySelectorAll('.ebst-tabs [role=tab]')].find((t) => t.textContent === 'Upgrades').click())
  await page.waitForSelector('.ebow-offer .ebow-door')
  await clean('upgrades', '.ebst-root', '.ebst-main .ebst-card')
  await tap('.ebow-offer .ebow-door')
  say('opens from the Upgrades, on the Materials', await shop() && await page.evaluate(() => document.querySelector('#ebms-tab-materials').getAttribute('aria-selected') === 'true'))
  await clean('shop', '.ebms-root', '.ebms-root :is(h2,.ebms-purse,button)')
  await tap('[data-key="many:5"]')
  await page.waitForFunction(() => document.querySelector('.ebow-essence button')?.textContent === 'Buy 5')
  const first = await purse()
  await page.evaluate(() => { for (let i = 0; i < 2; i++) document.querySelector('.ebow-essence button').click() })
  say('a double tap buys essence once', await purse() === '860/105', `${first} -> ${await purse()}`)
  say('says so, and the shelf shows it', await page.evaluate(() => /Bought 5 Elemental Essence for 40 gold/.test(document.querySelector('.ebms-say').textContent) && /105/.test(document.querySelector('.ebow-essence .ebms-have').textContent) && /860/.test(document.querySelector('.ebms-purse').textContent)))
  await page.evaluate(() => { for (let i = 0; i < 2; i++) document.querySelector('[data-key="buy:stone"]').click() })
  say('and stone once', await purse() === '710/105', await purse())
  await page.waitForTimeout(500)
  await tap('#ebms-tab-sell')
  await tap('[data-key="sell:stone"]')
  say('sells it again at half price', await purse() === '785/105', await purse())
  await tap('#ebms-tab-buildings')
  say('no essence card on another shelf', await page.evaluate(() => !document.querySelector('.ebow-essence')))
  await tap('[data-key="upgrade:outer-walls"]')
  say('buys the walls for a siege', await page.evaluate(() => window.__bastions.baseInfo().profile.levels['outer-walls']) === 2, await purse())
  await page.keyboard.press('Escape')
  say('Escape closes the shop and not the base', !await shop() && await page.evaluate(() => window.__bastions.baseInfo().open))
  await page.waitForFunction(() => /Outer Walls, level 2/.test(document.querySelector('.ebst-main').textContent) && document.querySelectorAll('.ebow-offer').length === 1)
  say('the base shows the new level, with the one card still there', true)
  await page.evaluate(() => window.__bastions.closeBase())

  // ---- the Build panel ----
  await page.evaluate(() => window.__bastions.openCity(undefined, { quality: 'low' }))
  await page.waitForFunction(() => window.__bastions.cityInfo()?.ready && document.querySelector('.ebow-row'), null, { polling: 200 })
  await page.waitForFunction(() => !document.querySelector('.ebct-veil'), null, { polling: 200 })
  say('nothing on the HUD', await page.evaluate(() => ![...document.querySelectorAll('[class*=ebow-]')].some((e) => e.getClientRects().length)))
  await tap('.ebct-top [data-do=build]')
  await clean('build', '.ebct-builder', '.ebct-builder :is(strong,button,select,small)')
  say('the panel is clear of the bar', await page.evaluate(() => {
    const top = document.querySelector('.ebct-builder').getBoundingClientRect().top
    return [...document.querySelectorAll('.ebct-top button')].filter((b) => b.getClientRects().length).every((b) => b.getBoundingClientRect().bottom <= top)
  }))
  await tap('.ebow-row .ebow-door')
  say('opens from Build', await shop())
  await clean('shop-from-build', '.ebms-root', '.ebms-root :is(h2,.ebms-purse,button)')
  await page.keyboard.press('Escape')
  say('Escape goes back to building', !await shop() && await page.evaluate(() => !document.querySelector('.ebct-builder').hidden && !!window.__bastions.cityInfo()))
  await page.keyboard.press('Escape')
  // ---- the same shop from the city's Stations ----
  await tap('.ebcs-open')
  await page.waitForFunction(() => [...document.querySelectorAll('[class*=ebcs-] button')].some((b) => /^Marketplace/.test(b.textContent.trim())), null, { polling: 100 })
  await page.evaluate(() => [...document.querySelectorAll('[class*=ebcs-] button')].find((b) => /^Marketplace/.test(b.textContent.trim())).click())
  await page.waitForSelector('.ebms-root:not([hidden])')
  await tap('#ebms-tab-materials')
  await page.waitForSelector('.ebow-essence button')
  const before = await purse()
  await page.evaluate(() => { for (let i = 0; i < 2; i++) document.querySelector('.ebow-essence button').click() })
  say('the Stations\' shop sells essence too, once a double tap', await purse() === '627/86', `${before} -> ${await purse()}`)
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('.ebms-root:not([hidden])'))
  await page.keyboard.press('Escape')
  say('and then leaves as before', await page.evaluate(() => !window.__bastions.cityInfo()))
  say('no errors', !errors.length, errors.join(' | '))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

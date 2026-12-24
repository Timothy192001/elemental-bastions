// Tempering in the running game (`npm run dev` first, freshly started): the button on the Blacksmith's screen, a whole run
// played on time, what is kept and what a fight gets, keys and closing, on a phone held both ways. PASS / FAIL.
// env: PORT (47321), FACTION (stone), VIEW=844x390 | 390x844 | 1280x800, CITY=1 (by the city's door too), OUT=<folder>
const { chromium } = require('playwright')
const fs = require('fs')
const env = process.env
const faction = env.FACTION || 'stone'
const [width, height] = (env.VIEW || '844x390').split('x').map(Number)
let bad = 0
const errors = []
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${width}x${height} ${faction}: ${what}`, ok ? '' : JSON.stringify(more)) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const phone = width < 1000 ? { isMobile: true, hasTouch: true } : {}
  const page = await (await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', deviceScaleFactor: env.OUT ? 2 : 1, ...phone })).newPage()
  page.setDefaultTimeout(120000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 400)) })
  await page.addInitScript((f) => {
    if (localStorage.getItem('elemental-bases-save-v1')) return
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('elemental-bases-progress-v1', JSON.stringify({ version: 1, items: { [`${f}-hero-weapon`]: { tier: 3, design: 'even' } }, loadouts: { [f]: { weapon: `${f}-hero-weapon` } } }))
  }, faction)
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(async () => { window.forge = (await import('/src/features/blacksmith-forging/register.ts')).default })

  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: `${env.OUT}/${width}-${n}.png` })
  }
  /** Boxes that lie over each other, stick out, are cut off or are too small for a finger. */
  const faults = (root) => page.evaluate((root) => {
    const out = []
    const leaf = [...document.querySelectorAll(`${root} :is(button,h2,h3,p,small,canvas,.ebfo-marks,.ebbs-purse,.ebfo-stats>span)`)].filter((e) => e.getClientRects().length && !e.parentElement.closest('button') && !e.closest('.ebbs-body'))
    const name = (e) => (e.textContent || e.className || e.tagName).slice(0, 24)
    for (const [i, a] of leaf.entries()) {
      const r = a.getBoundingClientRect()
      if (r.left < -0.5 || r.top < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) out.push(`out: ${name(a)}`)
      if (a.tagName === 'BUTTON' && r.height < 44) out.push(`small: ${name(a)}`)
      if (a.scrollWidth > a.clientWidth + 1 && a.clientWidth) out.push(`cut: ${name(a)}`)
      for (const b of leaf.slice(i + 1)) {
        const s = b.getBoundingClientRect()
        if (!a.contains(b) && Math.min(r.right, s.right) - Math.max(r.left, s.left) > 1 && Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top) > 1) out.push(`${name(a)} over ${name(b)}`)
      }
    }
    for (const e of document.querySelectorAll(`${root} :is(.ebfo-pick,.ebfo-end)`)) if (e.scrollHeight > e.clientHeight + 1) out.push('scrolls')
    return out
  }, root)
  /** Plays the run that is on: `on` times taps as a good player does, else lets every moment slip but taps wildly. */
  const play = (on) => page.evaluate((on) => new Promise((done) => {
    const costs = []
    const go = () => {
      const { run } = window.forge.panel
      if (!run) return done({ most: Math.max(...costs), mean: costs.reduce((a, b) => a + b, 0) / costs.length, frames: costs.length })
      const off = Math.abs(run.value - run.band.at) / run.band.half
      if (run.rest <= 0 && (on ? off < 0.3 : off > 3)) document.querySelector('.ebfo-view').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, isPrimary: true, button: 0 }))
      const t = performance.now()
      window.forge.panel.frame()
      costs.push(performance.now() - t)
      setTimeout(go, 4)
    }
    go()
  }), on)
  const kept = () => page.evaluate((f) => {
    const s = JSON.parse(localStorage.getItem('elemental-bases-city-slots-v1') || 'null')
    return s && s.bases.find((b) => b.id === s.active).extras['blacksmith-forging']?.[`${f}-hero-weapon`]
  }, faction)

  if (env.CITY) {
    await page.evaluate((f) => window.__bastions.openCity(f), faction)
    await page.waitForFunction(() => window.__bastions.cityInfo()?.ready, null, { polling: 200 })
  }
  say('the Blacksmith opens', await page.evaluate(() => window.__bastions.openBase('blacksmith')))
  await page.waitForSelector('.ebfo-door')
  await shot('smith')
  say('the button has its place', !(await faults('.ebbs-root')).length, await faults('.ebbs-root'))
  await page.locator('.ebfo-door').click()
  await shot('pick')
  say('the choice fits', !(await faults('.ebfo-root')).length, await faults('.ebfo-root'))
  await page.locator('[data-kind="gauntlets"]').click()
  say('gauntlets that are not made cannot be worked', await page.locator('.ebfo-pick .ebfo-go').isDisabled())
  say('the choice fits for gauntlets', !(await faults('.ebfo-root')).length, await faults('.ebfo-root'))
  await page.locator('[data-kind="weapon"]').click()
  await page.locator('.ebfo-pick .ebfo-go').click()
  say('the work fits', !(await faults('.ebfo-root')).length, await faults('.ebfo-root'))
  if (env.OUT) for (const [phase, n] of [['heat', 0], ['strike', 3], ['quench', 6]]) {
    await page.evaluate(([phase, n]) => new Promise((done) => {
      const go = () => {
        const p = window.forge.panel
        const r = p.run
        if (r.phase === phase && r.marks.length === n && Math.abs(r.value - r.band.at) < r.band.half * 0.3) return done()
        if (r.rest <= 0 && r.phase !== phase | r.marks.length !== n && Math.abs(r.value - r.band.at) < r.band.half * 0.3) p.tap()
        p.frame()
        setTimeout(go, 4)
      }
      go()
    }), [phase, n])
    // (the picture is taken later than it is asked for: the run waits)
    await page.evaluate(() => { const r = window.forge.panel.run; r.step = () => null })
    await shot(phase)
    say(`the work fits (${phase})`, !(await faults('.ebfo-root')).length, await faults('.ebfo-root'))
    await page.evaluate(() => { delete window.forge.panel.run.step })
  }
  const cost = await play(true)
  await shot('end')
  say('the end fits', !(await faults('.ebfo-root')).length, await faults('.ebfo-root'))
  const one = await kept()
  say('a run on time is kept in the save slot', one?.level >= 1, one)
  say(`a frame costs little (${cost.mean.toFixed(2)} ms, software drawing)`, cost.mean < 6, cost)

  await page.locator('.ebfo-end .ebfo-go').click()
  await play(false)
  say('a spoiled run takes nothing', JSON.stringify(await kept()) === JSON.stringify(one), await kept())
  await page.locator('.ebfo-end .ebfo-go').click()
  await page.keyboard.press('Space')
  say('a key is a tap', await page.evaluate(() => window.forge.panel.run?.marks.length === 1))
  await page.keyboard.press('Escape')
  say('Escape stops the run', await page.evaluate(() => window.forge.panel.isOpen && !window.forge.panel.run))
  await page.keyboard.press('Escape')
  say('and then goes back to the Blacksmith', await page.evaluate(() => !window.forge.panel.isOpen && window.__bastions.baseInfo().building === 'blacksmith' && document.activeElement.className === 'ebfo-door'))
  await page.keyboard.press('Escape')
  say('whose own Escape still works', await page.evaluate(() => window.__bastions.baseInfo().building === null))
  say('no errors', !errors.length, errors)

  if (!env.CITY) {
    // the base's own duel: what the hero brings, against what its gear alone would give
    const both = await page.evaluate(async () => {
      const { stage2 } = await import('/src/bases/integration/stage2/index.ts')
      return { none: stage2.edge }
    })
    say('no fight, no temper', both.none === null, both)
    await page.evaluate(() => window.__bastions.openBase('arena'))
    await page.waitForTimeout(400)
    await shot('arena')
    await page.evaluate(() => {
      const b = [...document.querySelectorAll('.ebag-root button')].filter((e) => e.offsetParent)
      ;(b.find((e) => /enter|start|fight|begin/i.test(e.textContent)) ?? b.at(-1)).click()
    })
    await page.waitForFunction(() => window.__bastions.baseInfo().fight?.state === 'running', null, { polling: 100, timeout: 60000 }).catch(() => undefined)
    const f = await page.evaluate(async () => {
      const { stage2 } = await import('/src/bases/integration/stage2/index.ts')
      return { own: window.__bastions.baseInfo().fight?.edge.dealt, now: stage2.edge?.dealt }
    })
    say('a fight from the base has it', Math.abs(f.now - f.own - one.level / 100) < 1e-6, { ...f, one })
    say('no errors in the match', !errors.length, errors)
  }
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e, errors); process.exit(1) })

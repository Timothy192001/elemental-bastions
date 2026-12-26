// The Dojo Trials in the running game (`npm run dev` first): PASS / FAIL for the prompt at the Training Yard, each trial
// played to its end, medals and coins, leaving, and every button's place. Trials are stepped on their own clock.
// env: PORT (47321), FACTION (tide), PHONE=1 (844x390 touch; PORTRAIT=1 upright), OUT=<folder> (pictures), ONLY=parry,flow,flip
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const env = process.env
const phone = !!env.PHONE
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const size = phone ? (env.PORTRAIT ? { width: 390, height: 844 } : { width: 844, height: 390 }) : { width: 1280, height: 800 }
  const page = await (await browser.newContext({ viewport: size, serviceWorkers: 'block', ...(phone ? { isMobile: true, hasTouch: true } : {}) })).newPage()
  page.setDefaultTimeout(120000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 900, essence: 200 } }))
  }, env.FACTION || 'tide')
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${n}${phone ? (env.PORTRAIT ? '-upright' : '-phone') : ''}.jpg`), type: 'jpeg', quality: 85 })
  }
  await page.evaluate(async () => { window.plug = (await import('/src/features/training-combos-dojo/register.ts')).default })
  await page.evaluate(() => window.__bastions.openCity(undefined, { quality: 'low' }))
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })

  /** Buttons that are off the page, too small, or under something. */
  const wrong = (sel) => page.evaluate((s) => [...document.querySelectorAll(s)].filter((b) => b.getClientRects().length).filter((b) => {
    const r = b.getBoundingClientRect()
    const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
    const under = b.closest('.ebct-root') && [...document.querySelectorAll('.ebcs-near button,.ebcs-open,.ebwk-prompt,.ebnv-hud,.ebct-top>*')].filter((e) => e.getClientRects().length).some((e) => {
      const q = e.getBoundingClientRect()
      return q.x < r.right && q.right > r.x && q.y < r.bottom && q.bottom > r.y
    })
    return under || r.x < 0 || r.right > innerWidth || r.y < 0 || r.bottom > innerHeight || r.height < 43.5 || r.width < 43.5 || !b.contains(at)
  }).map((b) => b.textContent).join('; '), sel)

  const [, x, z] = (await page.evaluate(() => window.__bastions.cityPoints())).find(([l]) => l === 'Train Army')
  say('no prompt away from the yard', await page.locator('.ebdt-near:visible').count() === 0)
  await page.evaluate(([x, z]) => window.__bastions.cityWarp(x, z, 0), [x, z])
  // (`city-hud-clean` shows one offer at a time and keeps the others in its list: there, but not always on the page)
  await page.waitForFunction(() => document.querySelector('.ebdt-near')?.hidden === false)
  await page.waitForTimeout(300)
  let w = await wrong('.ebdt-near')
  say('the prompt at the yard', !w, w)
  await shot('prompt')
  if (phone) await page.evaluate(() => document.querySelector('.ebdt-near').click())
  else await page.keyboard.press('g')
  await page.waitForSelector('.ebdt-card:not(:disabled)')
  w = await wrong('.ebdt-panel button')
  say('the three trials', !w && await page.locator('.ebdt-card').count() === 3, w)
  await shot('picker')

  // from here on the check steps the trials itself: a software renderer takes a second a frame
  await page.evaluate(() => {
    const d = window.plug.dojo
    window.step = d.update.bind(d)
    d.update = () => {}
    /** Plays on until `until(info)`; presses what the beats ask for, `off` s late. */
    window.play = (until, off = 0) => {
      const { stage } = d
      const { draw } = stage
      stage.draw = () => {}
      for (let n = 0; n < 6000; n++) {
        const i = d.info()
        if (!i.trial || until(i)) break
        if (off !== null && i.next && i.t >= i.next.at + off) { d.seen = 0; d.press(i.next.act) } else window.step(1 / 120)
      }
      stage.draw = draw
      stage.draw()
      return d.info()
    }
  })
  const coins = () => page.evaluate(() => JSON.parse(localStorage.getItem('eb_progression_v1') || '{"coins":0}').coins)
  const ids = ['parry', 'flow', 'flip'].filter((t) => !env.ONLY || env.ONLY.split(',').includes(t))
  for (const id of ids) {
    const had = await coins()
    await page.evaluate((t) => document.querySelector(`[data-trial="${t}"]`).click(), id)
    // nobody plays: hit by the partner where there are attacks, no medal
    const idle = await page.evaluate(() => { const a = window.plug.dojo.stage.info().me.hits; const i = window.play(() => false, null); return i.stage.me.hits - a })
    say(`${id}: left alone`, idle === { parry: 8, flow: 0, flip: 4 }[id] && await page.locator('.ebdt-big').textContent() === 'No medal' && await coins() === had, `hit ${idle} times`)
    await (phone ? page.tap('.ebdt-row .main') : page.click('.ebdt-row .main'))
    say(`${id}: keys are named, but not to a thumb`, await page.locator('.ebdt-key kbd:visible').count() === (phone ? 0 : id === 'flip' ? 2 : 1))
    w = await wrong('.ebdt-root button')
    say(`${id}: its buttons`, !w && await page.locator('.ebdt-key').count() === (id === 'flip' ? 2 : 1), w)
    const looks = {
      parry: [['wind', (i) => i.next && i.next.group === 1 && i.next.at - i.t < 0.25], ['parry', (i) => i.stage.foe.staggers > window.was.foe.staggers + 1]],
      flow: [['blow', (i) => i.next && i.next.step === 3], ['finish', (i) => i.stage.foe.staggers > window.was.foe.staggers]],
      flip: [['sweep', (i) => i.stage.me.y > 0.5], ['over', (i) => i.stage.me.y > 3.4], ['counter', (i) => i.stage.foe.staggers > window.was.foe.staggers]],
    }[id]
    await page.evaluate(() => { window.was = window.plug.dojo.info().stage })
    let ok = true
    for (const [name, until] of looks) {
      const i = await page.evaluate((u) => window.play(eval(u)), `(${until})`)
      ok &&= !!i.trial
      // (a moment on, for the bodies to follow)
      if (/parry|finish|counter|blow/.test(name)) await page.evaluate(() => { for (let n = 0; n < 7; n++) window.step(1 / 120) })
      await shot(`${id}-${name}`)
    }
    const before = await page.evaluate(() => window.was)
    const after = await page.evaluate(() => window.play(() => false).stage)
    const made = { parry: after.me.parries - before.me.parries, flow: after.foe.guardHits - before.foe.guardHits, flip: after.foe.staggers - before.foe.staggers }[id]
    say(`${id}: played`, ok && made === { parry: 8, flow: 12, flip: 4 }[id] && after.me.hits === before.me.hits, `${made} landed, ${after.calls} calls, ${after.triangles} triangles`)
    say(`${id}: gold and its coins`, await page.locator('.ebdt-big').textContent() === 'Gold' && await coins() === had + 50, await page.locator('.ebdt-gain').textContent())
    w = await wrong('.ebdt-panel button')
    say(`${id}: the result`, !w, w)
    await shot(`${id}-result`)
    await page.click('.ebdt-row .ebdt-btn:nth-child(2)')
  }
  await shot('picker-won')

  // Escape: out of a trial, then out of the trials, never out of the city
  await page.evaluate(() => document.querySelector('.ebdt-card').click())
  await page.keyboard.press('Escape')
  say('Escape stops a trial', await page.locator('.ebdt-card').count() === 3)
  await page.keyboard.press('Escape')
  say('Escape again leaves for the city', await page.evaluate(() => !document.querySelector('.ebdt-root') && !!window.__bastions.cityInfo()))
  await page.waitForFunction(() => document.querySelector('.ebdt-near')?.hidden === false)
  const was = await page.evaluate(() => window.__bastions.cityInfo().at)
  await page.keyboard.down('w')
  await page.waitForFunction((a) => { const b = window.__bastions.cityInfo().at; return Math.hypot(a.x - b.x, a.z - b.z) > 0.2 }, was, { timeout: 40000 }).then(() => say('and the walk goes on', true), () => say('and the walk goes on', false))
  await page.keyboard.up('w')
  await page.evaluate(() => window.plug.dojo)
  say('no errors', !errors.length, errors.join(' | '))
  await browser.close()
  console.log(bad ? `${bad} failed` : 'all passed')
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

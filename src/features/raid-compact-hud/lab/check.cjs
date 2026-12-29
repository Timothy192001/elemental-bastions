// The raid's HUD in the built game (`npm run build` first), on five phones, one page turned from one to the next: PASS / FAIL.
// env: EL (stone), ROOT (dist), OUT=<folder> for pictures, DPR (0.5; 1.5 to look at)
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const { serve } = require('../../../../tools/shots/phone-common.cjs')
const env = process.env
const PHONES = [[844, 390], [390, 844], [667, 375], [568, 320], [360, 740]]
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  const server = await serve(0, env.ROOT || 'dist')
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, serviceWorkers: 'block', isMobile: true, hasTouch: true, deviceScaleFactor: Number(env.DPR || 0.5) })
  const page = await ctx.newPage()
  page.setDefaultTimeout(120000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((faction) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction, resources: { gold: 250, essence: 50 } }))
  }, env.EL || 'stone')
  const B = (f, a) => page.evaluate(f, a)
  const run = (s) => B((n) => window.__bastions.cityRun(n), s)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(() => void window.__bastions.openCity())
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  await B(() => void window.__bastions.cityDefend(true))
  // (the scouts' report comes when it comes, and is sent away each time)
  await page.waitForFunction(() => {
    const b = [...document.querySelectorAll('button')].find((x) => /To the walls/.test(x.textContent))
    if (b) return void b.click()
    return !!document.querySelector('.ebod-raid .ebod-open')?.checkVisibility({ visibilityProperty: true })
  }, null, { polling: 100 })
  await B(() => window.__bastions.cityHold(true))
  await run(12)

  /** What is wrong with where things lie. The hero stands in the middle: nothing of the raid's may be there. */
  const look = () => B(() => {
    const seen = (e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && e.getBoundingClientRect().width > 1
    const name = (e) => e.dataset.act || (e.matches('.ebus-gauge') ? 'surge' : '') || (e.className.match(/eb\w+-\w+/g) || []).filter((c) => !/plate|tap/.test(c)).pop() || e.innerText.trim()
    const all = [...document.querySelectorAll('.ebct-top>button,.ebod-open,.ebwd-throw,.ebsx-row button,.ebut>*,.ebus-gauge,.ebwd-gun button,.ebwd-name,.ebcw-state')].filter(seen).map((e) => ({ e, r: e.getBoundingClientRect(), n: name(e), press: e.tagName === 'BUTTON', round: getComputedStyle(e).borderRadius === '50%' }))
    const wrong = []
    const tall = innerHeight > innerWidth
    const hero = tall ? [innerWidth * 0.37, innerHeight * 0.45, innerWidth * 0.63, innerHeight * 0.64] : [innerWidth * 0.44, innerHeight * 0.42, innerWidth * 0.56, innerHeight * 0.66]
    all.forEach((a, i) => {
      const { r } = a
      if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) wrong.push(`${a.n} off the page`)
      if (Math.min(r.right, hero[2]) - Math.max(r.left, hero[0]) > 1 && Math.min(r.bottom, hero[3]) - Math.max(r.top, hero[1]) > 1) wrong.push(`${a.n} over the hero`)
      if (a.press && a.n !== 'surge') {
        if (Math.min(r.width, r.height) < 43.9) wrong.push(`${a.n} ${Math.round(r.width)}x${Math.round(r.height)}`)
        const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
        if (!a.e.contains(top)) wrong.push(`a finger on ${a.n} meets ${top?.className}`)
        for (const s of a.e.querySelectorAll('span')) if (s.textContent.trim() && s.getBoundingClientRect().width > r.width - 4) wrong.push(`"${s.textContent}" is wider than its button`)
      }
      for (const b of all.slice(i + 1)) {
        const q = b.r
        if (Math.min(r.right, q.right) - Math.max(r.left, q.left) <= 0.5 || Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) <= 0.5) continue
        if (a.round && b.round && Math.hypot((r.left + r.right - q.left - q.right) / 2, (r.top + r.bottom - q.top - q.bottom) / 2) >= (r.width + q.width) / 2) continue
        wrong.push(`${a.n} over ${b.n}`)
      }
    })
    const p = all.filter((a) => a.press)
    return { wrong, n: p.length, area: Math.round(all.filter((a) => a.n !== 'ebcw-state').reduce((s, a) => s + a.r.width * a.r.height, 0) / (innerWidth * innerHeight) * 1000) / 10 }
  })
  const everywhere = async (state) => {
    for (const [width, height] of PHONES) {
      await page.setViewportSize({ width, height })
      await page.waitForTimeout(60)
      const v = await look()
      say(`${state}, ${width}x${height}: ${v.n} buttons, ${v.area}% of the page`, !v.wrong.length, v.wrong.join('; '))
      if (env.OUT && width + height === 1234) {
        fs.mkdirSync(env.OUT, { recursive: true })
        await B(() => window.__bastions.cityRun(0.02, true))
        await page.screenshot({ path: path.join(env.OUT, `${env.EL || 'stone'}-${width}x${height}-${state.replace(/\W+/g, '-')}.jpg`), type: 'jpeg', quality: 88 })
      }
    }
    await page.setViewportSize({ width: 844, height: 390 })
  }
  const tap = async (q) => { const [x, y] = await B((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] }, q); await page.touchscreen.tap(x, y) }

  await everywhere('on the wall')
  // everything the wall can say at once, and the surge's ring full
  await B(() => {
    window.__was = [...document.querySelectorAll('.ebut>[hidden]')]
    for (const e of window.__was) e.hidden = false
    document.querySelector('.ebut-aim').textContent = '35 m · 12 in the blast'
    document.querySelector('.ebut-warn span').textContent = 'On the wall'
    document.querySelector('.ebus-gauge').classList.add('ebus-full')
  })
  await everywhere('all at once')
  await B(() => { for (const e of window.__was) e.hidden = true; document.querySelector('.ebus-gauge').classList.remove('ebus-full') })

  // the Orders drawer lies over the corner on a phone held sideways
  await tap('.ebod-raid .ebod-open')
  for (const [width, height] of PHONES) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(60)
    const out = await B(() => {
      const d = document.querySelector('.ebod-raid .ebod-drawer').getBoundingClientRect()
      const seen = [...document.querySelectorAll('.ebwd-throw,.ebsx-row button,.ebut-leap,.ebut-aim,.ebus-gauge')].filter((e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
      return { open: d.height > 60, on: seen.filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > d.left && r.left < d.right && r.bottom > d.top && r.top < d.bottom }).map((e) => e.className) }
    })
    say(`Orders open, ${width}x${height}: nothing sticks out from under it`, out.open && !out.on.length, JSON.stringify(out))
  }
  await page.setViewportSize({ width: 844, height: 390 })
  await tap('.ebod-raid .ebod-open')
  await run(0.1)

  const spent = () => B(() => [...window.__bastions.cityRaid().walls.caster.ready])
  await tap('.ebwd-throw:first-child')
  await run(0.4)
  say('a tap on the first throw throws it', (await spent())[0] > 0, JSON.stringify(await spent()))
  await tap('.ebwd-throw:nth-child(2)')
  await run(0.4)
  say('and on the second', (await spent())[1] > 0, JSON.stringify(await spent()))

  await B(() => { const d = window.__bastions.cityRaid(), c = d.walls.cannons.list.find((g) => g.id === 'cannon-front-2'); window.__near = d.walls.cannons.near; d.walls.cannons.near = () => (d.walls.cannons.mine ? null : c) })
  await run(1.5)
  await everywhere('beside a cannon')
  await tap('.ebwd-take')
  await run(0.5)
  say('a tap on Fire cannon takes it', await B(() => !!window.__bastions.cityRaid().walls.manning))
  await everywhere('at a cannon')
  await tap('.ebwd-leave')
  await B(() => { window.__bastions.cityRaid().walls.cannons.near = window.__near; window.__bastions.cityWarp(2, 56, 0) })
  await run(0.5)
  await everywhere('on the road')
  say('no errors', !errors.length, errors.join(' | '))
  console.log(bad ? `${bad} FAILED` : 'all passed')
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 400)); process.exit(1) })

// "Inspect Hero" in the running game: its button, the three shots, drag and pinch, the light, and everything as it was
// afterwards; PASS / FAIL. Start `npm run dev` freshly (an edit while it runs leaves the page with two copies of a plugin).
// env: PLACE=city | wardrobe, SIZE=wide (844x390 touch) | up (390x844 touch) | desk (1000x640), FACTION (flame),
// TIME (goldenHour), PORT (47321), OUT=<folder> (pictures), GLIDE=1 (with the camera's glides; else Reduce motion)
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const env = process.env
const place = env.PLACE || 'city'
const size = env.SIZE || 'wide'
const faction = env.FACTION || 'flame'
const [width, height] = { wide: [844, 390], up: [390, 844], desk: [1000, 640] }[size]
const touch = size !== 'desk'
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${place} ${size} ${faction}: ${what}`, ok ? '' : typeof more === 'string' ? more : JSON.stringify(more)) }

/** What is wrong with these buttons: over another, under 44 px, out of the page, cut off. */
const faults = (sel) => {
  const all = [...document.querySelectorAll('button,.ebgd-hint,.ebct-hint:not(.gone),.ebcx-disc,.ebwo-root')].filter((e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && e.getClientRects().length)
  const out = []
  for (const b of document.querySelectorAll(sel)) {
    const r = b.getBoundingClientRect()
    const name = b.textContent.trim()
    if (!all.includes(b)) { out.push(`${name} is not seen`); continue }
    if (r.height < 43.5 || r.width < 43.5) out.push(`${name} is small: ${r.width}x${r.height}`)
    if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) out.push(`${name} sticks out`)
    if (b.scrollWidth > b.clientWidth + 1) out.push(`${name} is cut off`)
    for (const o of all) {
      if (o === b || o.contains(b) || b.contains(o)) continue
      // (what lies under the city's page or another room is covered by it)
      const q = o.getBoundingClientRect()
      const x = (Math.max(r.left, q.left) + Math.min(r.right, q.right)) / 2
      const y = (Math.max(r.top, q.top) + Math.min(r.bottom, q.bottom)) / 2
      if (Math.min(r.right, q.right) - Math.max(r.left, q.left) > 0.5 && Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 0.5) {
        const top = document.elementFromPoint(x, y)
        const root = b.closest('.ebcs-studio,.ebct-root')
        if (top && (root.contains(o) || o.contains(top))) out.push(`${name} lies on ${o.textContent.trim().slice(0, 30) || o.className}`)
      }
    }
  }
  return out
}

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', ...(touch ? { isMobile: true, hasTouch: true } : {}) })).newPage()
  page.setDefaultTimeout(120000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) errors.push(m.text().slice(0, 400)) })
  await page.addInitScript(([f, calm]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: calm }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, [faction, !env.GLIDE])
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(async () => { window.ic = (await import('/src/features/hero-portrait-closeup-cam/register.ts')).default })
  const frames = (n) => page.evaluate((k) => new Promise((go) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : go()); f() }), n)
  const info = () => page.evaluate(() => window.ic.session?.info() ?? null)
  /** The camera has arrived. (A software renderer draws a few frames a second, and a frame is never told of over 0.1 s.) */
  const still = async () => { await frames(2); await page.waitForFunction(() => window.ic.session?.info().still, null, { polling: 50 }); await frames(1) }
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${place}-${size}-${faction}-${n}.jpg`), type: 'jpeg', quality: 90 })
  }
  const press = (text) => page.evaluate((t) => [...document.querySelectorAll('.ebic-bar button')].find((b) => b.textContent === t).click(), text)
  const seen = () => page.evaluate(() => [...document.querySelectorAll('button')].filter((e) => e.checkVisibility({ visibilityProperty: true })).map((e) => e.className || e.textContent.trim()).join('|'))

  await page.evaluate(([f, t]) => window.__bastions.openCity(f, { quality: 'low', time: t }), [faction, env.TIME || 'goldenHour'])
  await page.waitForFunction(() => window.__bastions.cityInfo()?.ready, null, { polling: 200 })
  await page.waitForSelector('.ebic-open', { state: 'visible' })
  await page.waitForTimeout(1200)
  if (place === 'city') {
    let wrong = await page.evaluate(faults, '.ebic-open')
    say('the button is clear of the city, the first hint up', !wrong.length, wrong)
    await shot('0-first')
    await page.evaluate(() => document.querySelector('.ebgd-root .ebgd-hint button:last-of-type')?.click())
    await page.waitForTimeout(1200)
    wrong = await page.evaluate(faults, '.ebic-open')
    say('and without it', !wrong.length, wrong)
    // at a door, with the city's prompt and a station's
    const at = await page.evaluate(() => { const i = window.__bastions.cityInfo().at; const p = window.__bastions.cityPoints().find(([l]) => /smith|forge/i.test(l)); window.__bastions.cityWarp(p[1], p[2], 0); return i })
    await page.waitForTimeout(1500)
    wrong = await page.evaluate(faults, '.ebic-open')
    say('and at the Blacksmith\'s door', !wrong.length, wrong)
    await shot('0-door')
    await page.evaluate((a) => window.__bastions.cityWarp(a.x, a.z, a.yaw), at)
    await page.waitForTimeout(600)
  } else {
    await page.evaluate(() => document.querySelector('.ebcs-open').click())
    await page.waitForSelector('.ebcs-list button', { state: 'visible' })
    await page.evaluate(() => [...document.querySelectorAll('.ebcs-list button')].find((b) => /^Wardrobe/.test(b.textContent.trim())).click())
    await page.waitForSelector('.ebwo-root:not([hidden])')
    await page.waitForSelector('.ebcs-studio>.ebic-open', { state: 'visible' })
    await page.waitForTimeout(1200)
    const wrong = await page.evaluate(faults, '.ebic-open')
    say('the button is clear of the panel', !wrong.length, wrong)
    await shot('0-first')
  }

  const was = { seen: await seen(), at: await page.evaluate(() => window.__bastions.cityInfo().at) }
  await page.evaluate(() => document.querySelector('.ebic-open').click())
  await page.waitForSelector('.ebic-bar')
  if (env.GLIDE) for (let i = 0; i < 4; i++) { await shot(`1-glide-${i}`); await page.waitForTimeout(250) }
  await page.waitForFunction(() => window.ic.session?.info().light > 0.95, null, { polling: 100 })
  await still()
  let i = await info()
  say('it opens on the face, near the eyes\' height', i.shot === 'face' && i.at[1] > 1.4 && i.at[1] < 2 && i.tall < 1.2, i)
  await shot('1-face')
  let wrong = await page.evaluate(faults, '.ebic-bar button')
  say('its four buttons fit', !wrong.length, wrong)
  const others = await page.evaluate(() => [...document.querySelectorAll('button')].filter((e) => !e.closest('.ebic-layer') && e.checkVisibility({ visibilityProperty: true }) && e.closest('.ebct-root,.ebcs-studio,.ebwo-root')).filter((e) => { const r = e.getBoundingClientRect(); const t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return t && e.contains(t) }).map((e) => e.className || e.textContent))
  say('nothing else can be pressed', !others.length, others)

  const [cx, cy] = [width / 2, height * 0.4]
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  await page.mouse.move(cx + 120, cy, { steps: 4 })
  await page.mouse.up()
  await still()
  const j = await info()
  say('a drag turns round them', Math.abs(j.yaw - i.yaw + 0.9) < 0.12, [i.yaw, j.yaw])
  await shot('2-turned')
  await page.mouse.wheel(0, -240)
  await still()
  say('the wheel goes nearer', (await info()).tall < j.tall * 0.95, [j.tall, (await info()).tall])
  if (touch) {
    const cdp = await page.context().newCDPSession(page)
    const t = (type, d) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: cx - d, y: cy, id: 1 }, { x: cx + d, y: cy, id: 2 }] })
    const k = await info()
    await t('touchStart', 60)
    for (const d of [50, 40, 34]) await t('touchMove', d)
    await t('touchEnd')
    await still()
    const l = await info()
    say('a pinch goes further off and does not turn much', l.tall > k.tall * 1.2 && Math.abs(l.yaw - k.yaw) < 0.25, [k, l])
  }

  await press('Hands')
  await still()
  i = await info()
  say('a hand', i.shot === 'hands' && i.at[1] > 0.6 && i.at[1] < 1.2, i)
  await shot('3-hand')
  await press('Hands')
  await still()
  const other = await info()
  say('and the other', other.side !== i.side && Math.hypot(other.at[0] - i.at[0], other.at[2] - i.at[2]) > 0.25, other)
  await shot('4-other-hand')
  await press('Full Body')
  await still()
  i = await info()
  say('the whole figure', i.shot === 'body' && i.tall > 2.1, i)
  await shot('5-body')

  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !window.ic.session, null, { polling: 50 })
  await page.waitForTimeout(700)
  await frames(2)
  say('Escape only closes this', await page.evaluate((p) => window.__bastions.cityInfo() !== null && !document.querySelector('.ebic-layer') && (p === 'city' || !!document.querySelector('.ebwo-root:not([hidden])')), place))
  const now = { seen: await seen(), at: await page.evaluate(() => window.__bastions.cityInfo().at) }
  say('every button is back', now.seen === was.seen, [was.seen, now.seen])
  say('the hero stands where they stood', Math.hypot(now.at.x - was.at.x, now.at.z - was.at.z) < 0.02, [was.at, now.at])
  await shot('6-after')
  if (place === 'city') {
    await page.keyboard.down('w')
    await page.waitForFunction((a) => { const b = window.__bastions.cityInfo().at; return Math.hypot(b.x - a.x, b.z - a.z) > 0.3 }, was.at, { polling: 50, timeout: 20000 }).then(() => say('and walks again', true), () => say('and walks again', false))
    await page.keyboard.up('w')
  } else {
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => !document.querySelector('.ebcs-studio'), null, { polling: 50, timeout: 20000 }).then(() => say('the Wardrobe closes as ever', true), () => say('the Wardrobe closes as ever', false))
  }
  say('no errors', !errors.length, [...new Set(errors)].join('\n'))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

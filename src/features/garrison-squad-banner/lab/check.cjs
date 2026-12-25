// The squads in the running game (`npm run dev` first, freshly started): the button and the panel fit, a victory opens
// things, choices are seen in the outpost, the Giant City and Defend, kept over a reload, each base with its own. PASS / FAIL.
// env: PORT (47321), FACTION (stone), PHONE=1 (844x390 touch) or PHONE=up (390x844), QUALITY (low), OUT=<folder> (pictures)
const { chromium } = require('playwright')
const fs = require('fs')
const env = process.env
const faction = env.FACTION || 'stone'
const ID = 'garrison-squad-banner'
let bad = 0
const errors = []
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${faction}: ${what}`, ok ? '' : more) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const phone = env.PHONE ? { isMobile: true, hasTouch: true } : {}
  const viewport = env.PHONE === 'up' ? { width: 390, height: 844 } : env.PHONE ? { width: 844, height: 390 } : { width: 960, height: 600 }
  const page = await (await browser.newContext({ viewport, serviceWorkers: 'block', ...phone })).newPage()
  page.setDefaultTimeout(90000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /THREE\.WebGLProgram|squad/i.test(m.text())) errors.push(m.text().slice(0, 500)) })
  await page.addInitScript(([f, q]) => {
    addEventListener('webglcontextlost', () => console.error('squad check: the graphics context was lost'), true)
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q, reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, [faction, env.QUALITY || 'low'])

  const enter = async () => {
    await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
    await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
    await page.evaluate(async ([f, id]) => {
      window.squads = (await import(`/src/features/${id}/register.ts`)).squadInfo
      window.__bastions.openCity(f)
    }, [faction, ID])
    await page.waitForFunction(() => window.__bastions.cityInfo()?.ready && window.squads(), null, { polling: 200 })
    await page.evaluate(() => window.__bastions.cityHold(true))
  }
  const run = (s, draw = false) => page.evaluate(([s, d]) => window.__bastions.cityRun(s, d), [s, draw])
  const info = () => page.evaluate(() => window.squads())
  const press = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel)
  const shot = async (n, from, to) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    if (from) await page.evaluate(([a, b]) => window.__bastions.cityView(a, b), [from, to])
    await run(0.05, true)
    await page.screenshot({ path: `${env.OUT}/${faction}-${n}.jpg`, type: 'jpeg', quality: 86 })
    if (from) await page.evaluate(() => window.__bastions.cityView(null))
  }
  /** The first bearer of each squad, from in front and from behind. */
  const near = async (n) => {
    if (!env.OUT) return
    for (const [i, b] of (await info()).drawn.bearers.slice(0, 3).entries()) {
      const k = Math.hypot(b[0], b[2])
      const [fx, fz, x, y, z] = [b[0] / k, b[2] / k, b[4], b[5], b[6]]
      await shot(`${n}-${i}-front`, [x + fx * 3.4 + fz, y + 0.7, z + fz * 3.4 - fx], [x, y + 0.35, z])
      await shot(`${n}-${i}-back`, [x - fx * 3.4 + fz * 1.4, y + 0.9, z - fz * 3.4 - fx * 1.4], [x, y + 0.35, z])
    }
  }
  /** What of the page lies over the button, of all that is shown and can be pressed or read. */
  const over = () => page.evaluate(() => {
    const me = document.querySelector('.ebqb-open')
    const r = me.getBoundingClientRect()
    const hits = []
    for (const e of document.querySelectorAll('.ebct-root *')) {
      if (e === me || me.contains(e) || e.closest('.ebqb-layer') || e.tagName === 'CANVAS' || !e.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true })) continue
      const own = e.matches('button,a,input,select,svg') || [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
      const b = e.getBoundingClientRect()
      if (own && b.width && b.right > r.left && b.left < r.right && b.bottom > r.top && b.top < r.bottom) hits.push(e.className?.baseVal ?? (e.className || e.tagName))
    }
    // (and the column it stands in)
    const column = ['.ebcs-open', '.ebcu-open', '.ebgd-hint'].map((q) => document.querySelector(q)).filter((e) => e?.checkVisibility({ checkVisibilityCSS: true })).map((e) => [e.className, e.getBoundingClientRect()])
    column.forEach(([a, p], i) => column.slice(i + 1).forEach(([b, q]) => { if (p.right > q.left && p.left < q.right && p.bottom > q.top && p.top < q.bottom) hits.push(`${a} on ${b}`) }))
    return { hits, top: document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === me, h: r.height, in: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight }
  })

  await enter()
  await run(0.1, true)
  const fresh = await info()
  say('a new base has its faction\'s own look and no victories', fresh.wins === 0 && fresh.drawn.standards >= 7 && fresh.drawn.dyed > 0, JSON.stringify(fresh))
  const lies = await over()
  say('the button is free and can be pressed', lies.top && lies.h >= 44 && lies.in && !lies.hits.length, JSON.stringify(lies))
  await shot('button')
  await page.evaluate(() => [...document.querySelectorAll('.ebgd-hint button')].find((b) => /Skip/.test(b.textContent))?.click())
  await run(0.1, true)
  const alone = await over()
  say('and without the guide for new players', alone.top && alone.in && !alone.hits.length && !(await page.locator('.ebgd-hint').isVisible()), JSON.stringify(alone))
  await shot('button-later')
  // a victory in a real match, on this base
  await page.evaluate(() => { window.__bastions.closeCity() })
  await page.waitForFunction(() => window.squads() === null)
  await page.evaluate(async () => {
    const m = await import('/src/features/garrison-squad-banner/store.ts')
    const r = await import('/src/features/garrison-squad-banner/rules.ts')
    m.changeSquads((s) => r.addWin(r.addWin(s)))
    window.__bastions.openCity()
  })
  await page.waitForFunction(() => window.__bastions.cityInfo()?.ready && window.squads(), null, { polling: 200 })
  await page.evaluate(() => window.__bastions.cityHold(true))
  await run(0.1, true)
  say('two victories, and the button says what is new', (await info()).wins === 2 && await page.locator('.ebqb-open b').isVisible())
  const lies2 = await over()
  say('it is still free', lies2.top && !lies2.hits.length, JSON.stringify(lies2))
  await page.locator('.ebqb-open').click()
  const fits = async (what) => {
    const f = await page.evaluate(() => {
      const p = document.querySelector('.ebqb-panel')
      const r = p.getBoundingClientRect()
      const low = [...p.querySelectorAll('button')].filter((b) => b.offsetParent && (b.offsetHeight < 44 || b.offsetWidth < 44 || (!b.closest('.ebqb-grid') && b.scrollWidth > b.clientWidth + 1))).map((b) => b.title || b.textContent)
      const others = [...document.querySelectorAll('.ebct-root button,.ebct-root a')].filter((e) => !e.closest('.ebqb-layer') && e.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true })).map((e) => e.className)
      return { in: r.top >= 0 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, scroll: p.scrollHeight - p.clientHeight, list: document.querySelector('.ebqb-list').clientHeight, low, others }
    })
    say(`the panel fits: ${what}`, f.in && f.scroll <= 1 && f.list >= 96 && !f.low.length && !f.others.length, JSON.stringify(f))
  }
  await fits('banner')
  await shot('panel-banner')
  const before = (await info()).liveries[0]
  const locked = await page.evaluate(() => { const b = document.querySelector('.ebqb-grid [aria-disabled=true]'); b.click(); return document.querySelector('.ebqb-foot p').textContent })
  say('what is locked says so and changes nothing', /opens at \d+ victor/.test(locked) && JSON.stringify((await info()).liveries[0]) === JSON.stringify(before), locked)
  /** The last open choice of a part: one that was won, where there is one. */
  const choose = (part) => page.evaluate((p) => {
    const all = [...document.querySelectorAll(`[data-pick^="${p}:"]:not([aria-disabled])`)]
    all.at(-1).click()
    return all.at(-1).dataset.pick.split(':')[1]
  }, part)
  const want = {}
  for (const [i, squad] of ['gate', 'wall', 'yard'].entries()) {
    await press(`[data-squad="${squad}"]`)
    for (const [tab, parts] of [['banner', ['motif', 'field']], ['shield', ['shape', 'face']], ['trim', ['trim', 'cape']]]) {
      await press(`[data-page="${tab}"]`)
      if (!i) for (const p of parts) want[p] = await choose(p)
      if (!i && tab !== 'banner') await fits(tab)
      if (tab === 'trim' && i === 1) await choose('trim')
    }
    if (env.OUT) await shot(`panel-${squad}`)
  }
  const got = (await info()).liveries[0]
  say('the gate squad wears what was chosen', Object.entries(want).every(([k, v]) => got[k] === v), JSON.stringify([want, got]))
  await page.keyboard.press('Escape')
  say('Escape closes the panel, not the city', !(await info()).open && await page.evaluate(() => !!window.__bastions.cityInfo()))
  await near('outpost')
  await shot('gate', [0, 3.4, 16], [-3, 1.6, 27])
  await shot('plaza', [0, 2.6, 24], [0, 2, 0])
  const calls = () => page.evaluate(() => { const i = window.__bastions.cityInfo(); return [i.calls, i.triangles, i.programs] })

  for (const view of ['city', 'defend']) {
    if (view === 'city') await press('.ebct-views [data-do="city"]')
    else await page.evaluate(() => window.__bastions.cityDefend(true))
    await page.waitForFunction((v) => window.__bastions.cityInfo().view === v && !document.querySelector('.ebct-manning'), view, { polling: 200 })
    await run(0.1, true)
    const { drawn } = await info()
    say(`dressed in ${view}`, view === 'city' ? drawn.standards > 6 && drawn.shields > 6 && drawn.draws === 2 : drawn.trims === 20 && drawn.standards === 9 && drawn.draws === 3, JSON.stringify(drawn))
    console.log('    calls, triangles, programs:', (await calls()).join(' '))
    if (view === 'defend') {
      say('no button while the raid is on', !(await page.locator('.ebqb-open').isVisible()))
      await shot('defend-hero')
      await page.evaluate(() => document.querySelector('.ebwp-go')?.click())
      await near('defend')
      // the raid held: a victory, once
      const wins = (await info()).wins
      await page.evaluate(() => { const r = window.__bastions.cityRaid().raid; Object.defineProperty(r, 'over', { get: () => true }); Object.defineProperty(r, 'phase', { get: () => 'held' }) })
      await page.waitForFunction((n) => window.squads().wins === n, wins + 1, { polling: 100 })
      await page.waitForTimeout(400)
      say('a raid held is one victory', (await info()).wins === wins + 1)
    } else {
      const lies = await over()
      say('the button is free in the Giant City', lies.top && !lies.hits.length, JSON.stringify(lies))
      await shot('city', [0, 3.4, 16], [-3, 1.6, 27])
    }
  }
  await page.evaluate(() => window.__bastions.cityDefend(false))

  await enter()
  await run(0.1, true)
  say('kept over a reload', JSON.stringify((await info()).liveries[0]) === JSON.stringify(got) && (await info()).wins === 3)
  // another base in use: seen as the city moves on after its screen
  const swap = (first) => page.evaluate(async (w) => {
    const m = await import('/src/bases/city-expansion/base-save-slots/index.ts')
    if (!w) m.changeBaseSlots((s) => m.createBase(s, 'gale'))
    m.changeBaseSlots((s) => m.useBase(s, s.bases[w ? 0 : 1].id))
  }, first)
  await swap(false)
  await page.waitForTimeout(600)
  await run(0.05, true)
  await page.waitForTimeout(200)
  say('another base has its own', (await info()).wins === 0 && JSON.stringify((await info()).liveries[0]) !== JSON.stringify(got), JSON.stringify(await info()))
  await swap(true)
  await page.waitForTimeout(600)
  await run(0.05, true)
  await page.waitForTimeout(200)
  say('and the first one what it had', (await info()).wins === 3 && JSON.stringify((await info()).liveries[0]) === JSON.stringify(got))
  await page.evaluate(() => window.__bastions.closeCity())
  await page.waitForFunction(() => window.squads() === null)
  say('gone with the city', true)
  say('no errors', !errors.length, errors.join('\n'))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e, errors); process.exit(1) })

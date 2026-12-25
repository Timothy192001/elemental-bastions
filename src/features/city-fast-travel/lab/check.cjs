// Fast travel in the running game (`npm run dev` first, freshly started: an edit while it runs leaves the page with two
// copies of the plugin): every way there is, up on the wall and down, nothing on anything else of the page. PASS / FAIL.
// env: PORT (47321), FACTION (stone), SIZE=844x390 (or 390x844, 1280x800), QUALITY (low), OUT=<folder> (pictures),
// PART=go / wall / views (all): one part of one size takes about a minute, and a few can run side by side
const { chromium } = require('playwright')
const fs = require('fs')
const env = process.env
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
const phone = Math.min(width, height) < 500
const faction = env.FACTION || 'stone'
const name = `${faction}-${width}x${height}`
const part = (p) => !env.PART || env.PART === p
// (.ebcu-open, Decorate, is left out: on an upright phone it lies on Stations, with or without fast travel)
const PARTS = '.ebft-open,.ebem-open,.ebct-top button,.ebcs-open,.ebcs-near,.ebcx-strip,.ebcx-whole,.ebcx-disc,.ebnv-goal,.ebgd-hint,.ebwk-prompt,.ebct-hint:not(.gone),.ebtt-card,.ebcs-say'
const STOPS = ['war-gate', 'blacksmith', 'marketplace', 'training', 'ramparts']
let bad = 0
const errors = []
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${name}: ${what}`, ok ? '' : JSON.stringify(more)) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', ...(phone ? { isMobile: true, hasTouch: true } : {}) })).newPage()
  page.setDefaultTimeout(60000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /THREE\.WebGLProgram|switched off/i.test(m.text())) errors.push(m.text().slice(0, 400)) })
  await page.addInitScript(([f, q]) => {
    performance.setResourceTimingBufferSize(5000)
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 900, essence: 200 } }))
    localStorage.setItem('elemental-bases-onboarding-v1', '{"over":true,"done":[]}')
  }, [faction, env.QUALITY || 'low'])
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(async (f) => {
    // (the very module the game runs: the dev server gives an edited one another address)
    const run = async (id) => (await import(performance.getEntriesByType('resource').map((r) => r.name).find((n) => n.includes(`/${id}/register.ts`)))).default
    window.ft = await run('city-fast-travel')
    window.cx = await run('city-minimap-compass')
    window.__bastions.openCity(f)
  }, faction)
  await page.waitForFunction(() => window.__bastions.cityInfo()?.ready && window.cx.hud?.info().signs.length && document.querySelector('.ebft-open')?.offsetParent, null, { polling: 200 })
  await page.waitForTimeout(700)

  const info = () => page.evaluate(() => { const t = window.ft.travel; return { ...t.info(), at: { x: t.walker.state.x, z: t.walker.state.z }, ground: t.walker.groundY, prompt: t.walker.prompt?.label, waypoint: t.nav.waypoint?.name ?? null } })
  const press = (sel) => (phone ? page.tap(sel) : page.click(sel))
  const tap = (x, y) => (phone ? page.touchscreen.tap(x, y) : page.mouse.click(x, y))
  /** Waits until the fade is over (it is stepped by the game's own frames). */
  const arrived = () => page.waitForFunction(() => window.ft.travel.info().fading === null && !document.querySelector('.ebft-veil'), null, { polling: 50 })
  const shot = async (what) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: `${env.OUT}/${name}-${what.replace(/\W+/g, '-')}.jpg`, type: 'jpeg', quality: 84 })
  }
  const at = async (id) => {
    const i = await info()
    const s = i.stops.find((q) => q.id === id)
    return { ok: Math.hypot(i.at.x - s.x, i.at.z - s.z) < 1.5 && (i.up !== null) === (id === 'ramparts'), i }
  }
  const clean = async (state) => {
    await page.waitForTimeout(400)
    const out = await page.evaluate((q) => {
      const box = (e) => e.getBoundingClientRect()
      const label = (e) => `${e.className || e.dataset.do || e.tagName} ${['x', 'y', 'right', 'bottom'].map((k) => Math.round(box(e)[k]))}`
      const all = [...document.querySelectorAll(q)].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && !e.closest('.ebct-veil'))
      const off = all.filter((e) => box(e).x < 0 || box(e).y < 0 || box(e).right > innerWidth + 0.5 || box(e).bottom > innerHeight + 0.5).map((e) => `off the page: ${label(e)}`)
      all.forEach((a, i) => all.slice(i + 1).forEach((b) => {
        const [p, r] = [box(a), box(b)]
        if (p.x < r.right - 0.5 && r.x < p.right - 0.5 && p.y < r.bottom - 0.5 && r.y < p.bottom - 0.5) off.push(`${label(a)} x ${label(b)}`)
      }))
      const own = document.querySelector('.ebft-open')
      const p = own && box(own)
      const decorate = document.querySelector('.ebcu-open')?.getBoundingClientRect()
      if (p && decorate?.width && p.x < decorate.right && decorate.x < p.right && p.y < decorate.bottom && decorate.y < p.bottom) off.push('on Decorate')
      if (!p?.width) off.push('no button')
      else if (p.width < 43.5 || p.height < 43.5 || !own.contains(document.elementFromPoint(p.x + p.width / 2, p.y + p.height / 2))) off.push(`small or covered: ${label(own)}`)
      return off
    }, PARTS)
    say(`${state}: no overlap`, !out.length, out)
    await shot(state)
  }
  const sheet = async (what) => {
    const out = await page.evaluate(() => {
      const s = document.querySelector('.ebft-sheet')
      if (!s) return ['no list']
      const b = s.getBoundingClientRect()
      const off = b.x < 0 || b.y < 0 || b.right > innerWidth || b.bottom > innerHeight || s.scrollHeight > s.clientHeight + 1 ? [`does not fit ${s.scrollHeight}/${s.clientHeight}`] : []
      for (const e of s.querySelectorAll('button')) {
        const r = e.getBoundingClientRect()
        if (r.width < 43.5 || r.height < 43.5 || e.scrollWidth > e.clientWidth || !e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) off.push(e.textContent)
      }
      return off
    })
    say(`${what}: the list fits, every button within reach`, !out.length, out)
  }

  if (part('go')) {
    await clean('walk')
    for (const id of STOPS) {
      await press('.ebft-open')
      if (id === 'war-gate') {
        await sheet('from the button')
        await shot('list')
      }
      await press(`.ebft-stops [data-stop="${id}"]`)
      if (id === 'blacksmith') {
        await page.waitForFunction(() => window.ft.travel.info().fading === 'black', null, { polling: 'raf' })
        say('dark, with the place named', await page.evaluate(() => { const v = document.querySelector('.ebft-veil'); return getComputedStyle(v).opacity > 0.95 && v.textContent === 'Blacksmith' }))
      }
      await arrived()
      const { ok, i } = await at(id)
      say(`the list goes to ${id}`, ok, i)
      await clean(`at ${id}`)
    }
    // one tap on each sign of the minimap
    for (const [mark, id] of [['war-gate', 'war-gate'], ['training', 'training'], ['blacksmith', 'blacksmith'], ['marketplace', 'marketplace']]) {
      // (after a move the map has to turn to the new place first)
      await page.waitForTimeout(400)
      const [box, spot] = [await page.locator('.ebcx-disc').boundingBox(), await page.evaluate((m) => { const { signs, marks } = window.cx.hud.info(); return signs[marks.findIndex((q) => q.id === m)] }, mark)]
      await tap(box.x + box.width / 2 + spot.x, box.y + box.height / 2 + spot.y)
      await arrived()
      const { ok, i } = await at(id)
      say(`one tap on the map goes to ${id}`, ok && !i.waypoint, i)
    }
    await page.waitForTimeout(400)
    const [box, { pin }] = [await page.locator('.ebcx-disc').boundingBox(), await info()]
    await tap(box.x + box.width / 2 + pin.x, box.y + box.height / 2 + pin.y)
    await arrived()
    say('and to the Ramparts', (await at('ramparts')).ok, await info())
    // bare ground is still a waypoint: straight below the middle, away from every sign
    await press('.ebcx-strip [data-mark="training"]')
    say('the strip still sets a waypoint', !!(await info()).waypoint && (await info()).up !== null, await info())
  }

  if (part('wall')) {
    await page.evaluate(() => { const p = window.ft.travel.nav.navigator.posts[0]; window.__bastions.cityWarp(p.x, p.z - 1, 0) })
    await page.waitForFunction(() => window.ft.travel.walker.prompt?.label === 'Quick Travel', null, { polling: 100 })
    await clean('at a signpost')
    if (phone) await press('.ebwk-prompt')
    else await page.keyboard.press('KeyE')
    await sheet('at a signpost')
    await page.keyboard.press('Escape')
    say('Escape closes the list and nothing else', await page.evaluate(() => !document.querySelector('.ebft-layer') && !!window.__bastions.cityInfo()?.ready))
    await press('.ebft-open')
    await page.keyboard.press('Digit5')
    await arrived()
    const { ok, i } = await at('ramparts')
    say('5 goes up on the Ramparts', ok && i.ground > 4, i)
    await clean('on the wall')
    // everywhere along it, on the game's own clock
    const walked = await page.evaluate(async () => {
      const b = window.__bastions
      const w = window.ft.travel.walker
      const seen = []
      b.cityHold(true)
      for (const [code, s] of [['KeyW', 1.5], ['KeyA', 6], ['KeyS', 1.5], ['KeyD', 6]]) {
        dispatchEvent(new KeyboardEvent('keydown', { code, key: code[3].toLowerCase(), bubbles: true }))
        document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { code, key: code[3].toLowerCase(), bubbles: true }))
        b.cityRun(s, false)
        dispatchEvent(new KeyboardEvent('keyup', { code, key: code[3].toLowerCase(), bubbles: true }))
        document.activeElement.dispatchEvent(new KeyboardEvent('keyup', { code, key: code[3].toLowerCase(), bubbles: true }))
        seen.push([w.state.x, w.state.z, w.groundY].map((v) => +v.toFixed(2)))
      }
      b.cityHold(false)
      return seen
    })
    say('nobody walks off the wall', walked.every(([x, z, y]) => x > 10.8 && x < 34.5 && z > 40.6 && z < 42.1 && y > 4) && new Set(walked.map(([x]) => Math.round(x))).size > 1, walked)
    await page.waitForTimeout(500)
    await shot('along the wall')
    // the post up there is the way down
    await page.evaluate(() => { Object.assign(window.ft.travel.walker.state, { x: 13.6, z: 41.2 }) })
    await page.waitForFunction(() => window.ft.travel.walker.prompt?.label === 'Quick Travel', null, { polling: 100 })
    if (phone) await press('.ebwk-prompt')
    else await page.keyboard.press('KeyE')
    await press('.ebft-stops [data-stop="war-gate"]')
    await arrived()
    say('and down again at the War Gate', (await at('war-gate')).ok && (await info()).ground < 2, await info())
    await clean('down again')
    const [cost, calls] = await page.evaluate(() => {
      const t = window.ft.travel
      const t0 = performance.now()
      for (let k = 0; k < 6000; k++) t.update(1 / 60)
      let n = 0
      t.signs.group.traverseVisible((o) => { if (o.isMesh) n++ })
      return [(performance.now() - t0) / 6000, n]
    })
    say(`a frame costs under 0.05 ms and one draw call (${cost.toFixed(4)} ms, ${calls})`, cost < 0.05 && calls === 1)
  }

  if (part('views')) {
    await press('.ebft-open')
    await press('.ebft-stops [data-stop="ramparts"]')
    await arrived()
    await page.click('[data-do="city"]:visible')
    await page.waitForFunction(() => window.ft.travel.info().up !== 5, null, { polling: 100 }).catch(() => {})
    await page.waitForTimeout(900)
    const i = await info()
    say('the Giant City\'s wall is higher, and one stays on it', i.up === 9 && i.ground === 9, i)
    await clean('giant city wall')
    await press('.ebft-open')
    await sheet('giant city')
    await press('.ebft-stops [data-stop="training"]')
    await arrived()
    say('down from it', (await at('training')).ok, await info())
    await press('.ebft-open')
    await press('.ebft-stops [data-stop="ramparts"]')
    await arrived()
    await page.click('[data-do="defend"]:visible')
    await page.waitForFunction(() => window.__bastions.cityInfo().defense, null, { polling: 200 })
    await page.waitForTimeout(800)
    const raid = await page.evaluate(() => [...document.querySelectorAll('.ebft-open,.ebft-layer,.ebft-veil,.ebft-pin')].filter((e) => e.getClientRects().length).map((e) => e.className))
    say('nothing of it in a raid', !raid.length, raid)
    await shot('raid')
    await page.evaluate(() => window.__bastions.cityDefend(false))
    await page.waitForTimeout(900)
    const back = await info()
    say('after the raid one stands on solid ground', back.up === null ? back.ground < 2 : back.ground === back.up, back)
    await clean('after the raid')
    await page.evaluate(() => window.__bastions.closeCity())
    await page.waitForTimeout(300)
    say('it goes with the city', await page.evaluate(() => !document.querySelector('.ebft-open,.ebft-layer,.ebft-veil,.ebft-pin') && !window.ft.travel.nav))
    await page.evaluate((f) => window.__bastions.openCity(f), faction)
    await page.waitForFunction(() => window.__bastions.cityInfo()?.ready && document.querySelector('.ebft-open')?.offsetParent, null, { polling: 200 })
    say('and comes back with it', await page.evaluate(() => document.querySelectorAll('.ebft-open').length === 1))
  }
  say('no errors', !errors.length, [...new Set(errors)])
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', name, e.message.slice(0, 600), errors); process.exit(1) })

// The fortification rings in the built game (npm run build first): the row in the Build panel, each preset raised, taken
// back, refused where one stands, and nothing of it once the panel is shut. PASS / FAIL.
// env: SIZE=844x390 (or 390x844, 1280x800: with a mouse), FACTION (stone), OUT=<folder> (pictures)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.mp4': 'video/mp4' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
const phone = Math.min(width, height) < 500
const faction = env.FACTION || 'stone'
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${width}x${height}: ${what}`, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: env.OUT ? 2 : 1, serviceWorkers: 'block', ...(phone && { isMobile: true, hasTouch: true }) })).newPage()
  page.setDefaultTimeout(120000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 500)) })
  await page.addInitScript((who) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: who, resources: { gold: 250, essence: 50 } }))
  }, faction)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(() => { document.querySelector('[data-act="modes"]').click(); window.__bastions.openCity(undefined, { quality: 'low', time: 'goldenHour' }) })
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  await page.evaluate(() => window.__bastions.cityHold(true))
  const run = (t) => page.evaluate((s) => window.__bastions.cityRun(s, true), t)
  let n = 0
  const shot = async (name) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${width}x${height}-${n++}-${name}.jpg`), type: 'jpeg', quality: 88 })
  }
  /** Pressed where it is on the screen, as a finger does. */
  const press = async (sel, words) => {
    const at = await page.waitForFunction(([s, w]) => {
      const e = [...document.querySelectorAll(s)].find((b) => b.getBoundingClientRect().width && (!w || new RegExp(w).test(b.textContent)))
      if (!e) return null
      const r = e.getBoundingClientRect()
      const [x, y] = [r.x + r.width / 2, r.y + r.height / 2]
      return e.contains(document.elementFromPoint(x, y)) && { x, y }
    }, [sel, words], { polling: 50, timeout: 8000 }).then((h) => h.jsonValue()).catch(() => null)
    if (!at) return say(`${words ?? sel} can be pressed`, false)
    await (phone ? page.touchscreen.tap(at.x, at.y) : page.mouse.click(at.x, at.y))
  }
  const tap = async (id) => {
    await page.waitForTimeout(500) // (a quick second tap is taken for an echo)
    await press(`[data-ebri="${id}"]`)
    await page.waitForFunction(() => !/^(Raising|Putting)/.test(document.querySelector('.ebct-builder small').textContent), null, { polling: 50 })
  }
  const look = () => page.evaluate(() => ({
    plots: window.__bastions.cityInfo().plots.map((b) => (b ? `${b.kind}${b.level}` : '-')).join(' '),
    lit: [...document.querySelectorAll('[data-ebri][aria-pressed="true"]')].map((b) => b.dataset.ebri).join(),
    said: document.querySelector('.ebct-builder small')?.textContent,
    shown: [...document.querySelectorAll('[data-ebri]')].filter((b) => b.getBoundingClientRect().width).length,
  }))
  const openBuild = async () => {
    if (await page.locator('.ebct-top [data-do="build"]').isVisible()) return press('.ebct-top [data-do="build"]')
    await press('.eb-hud-menu-btn')
    await page.waitForTimeout(300)
    await press('.ebhc-drawer button', '^\\W*Build\\W*$')
  }

  await run(0.3)
  let l = await look()
  say('nothing of it before Build is opened', l.shown === 0)
  await openBuild()
  await run(0.4)
  l = await look()
  say('three presets in the panel', l.shown === 3 && l.lit === '', l.lit)
  const boxes = await page.evaluate(() => {
    const box = (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, r: r.right, b: r.bottom } }
    const panel = document.querySelector('.ebct-builder')
    const all = [...panel.querySelectorAll('button, select, small')].filter((e) => e.getBoundingClientRect().width)
    return {
      panel: box(panel), rolls: panel.scrollHeight - panel.clientHeight, top: Math.max(...[...document.querySelectorAll('.ebct-top button')].filter((e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true })).map((e) => box(e).b), 0),
      all: all.map((e) => ({ ...box(e), name: e.textContent.slice(0, 14), ours: !!e.dataset.ebri, over: e.scrollWidth > e.clientWidth + 1 && e.tagName === 'BUTTON' })),
    }
  })
  const inside = (b, p) => b.x >= p.x - 0.5 && b.y >= p.y - 0.5 && b.r <= p.r + 0.5 && b.b <= p.b + 0.5
  say('the panel is on the screen, under the bar', inside(boxes.panel, { x: 0, y: boxes.top, r: width, b: height }), JSON.stringify([boxes.panel, boxes.top]))
  say('all of it without scrolling', boxes.rolls <= 0 && boxes.all.every((b) => inside(b, boxes.panel)), boxes.rolls)
  const hit = boxes.all.flatMap((a, i) => boxes.all.slice(i + 1).filter((b) => a.x < b.r - 0.5 && b.x < a.r - 0.5 && a.y < b.b - 0.5 && b.y < a.b - 0.5).map((b) => `${a.name} / ${b.name}`))
  say('nothing lies over anything', !hit.length, hit.join(', '))
  const ours = boxes.all.filter((b) => b.ours)
  say('buttons for a thumb, their words inside', ours.every((b) => b.b - b.y >= 44 && b.r - b.x >= 44 && !b.over), ours.map((b) => `${Math.round(b.r - b.x)}x${Math.round(b.b - b.y)}`).join(' '))
  await shot('open')

  const want = {
    'inner-keep': 'tower1 tower1 - - - -',
    'bastion-ring': 'tower2 tower2 - - lodge2 lodge2',
    'outer-citadel': 'tower3 tower3 cannon3 cannon3 lodge3 lodge3',
  }
  for (const [id, plots] of Object.entries(want)) {
    await tap(id)
    l = await look()
    say(`${id} stands`, l.plots === plots && l.lit === id && /undo/.test(l.said), `${l.plots} | ${l.said}`)
    await run(1.6)
    await shot(id)
  }
  say('no key left on the button', await page.evaluate(() => !document.activeElement?.closest('.ebct-builder')))
  await tap('outer-citadel')
  l = await look()
  say('a second tap takes it back', l.plots === want['bastion-ring'] && l.lit === 'bastion-ring', `${l.plots} | ${l.said}`)
  await run(1)
  await page.evaluate(() => window.__bastions.cityWarp(26, 30, 0))
  await tap('outer-citadel')
  l = await look()
  say('refused where one stands, the rest is up', /plot 4/.test(l.said) && l.plots.split(' ')[3] === '-' && l.plots.split(' ')[2] === 'cannon3', `${l.plots} | ${l.said}`)
  await page.evaluate(() => window.__bastions.cityWarp(0, 15, Math.PI))
  await tap('outer-citadel')
  l = await look()
  say('and finished with the next tap', l.plots === want['outer-citadel'], l.plots)

  // ---- a ring holds the page no longer at a time than the panel's own Place button does
  const held = await page.evaluate(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms))
    let most = 0
    new PerformanceObserver((list) => { for (const e of list.getEntries()) most = Math.max(most, e.duration) }).observe({ entryTypes: ['longtask'] })
    const longest = async (what, until) => {
      await wait(500)
      most = 0
      what()
      do await wait(150); while (!until())
      return Math.round(most)
    }
    const press = (sel) => () => document.querySelector(sel).click()
    const said = () => document.querySelector('.ebct-builder small').textContent
    const one = [], ring = []
    for (let i = 0; i < 2; i++) {
      one.push(await longest(press('.ebct-builder [data-do="remove"]'), () => true))
      for (let l = 0; l < 3; l++) one.push(await longest(press('.ebct-builder [data-do="place"]'), () => true))
      for (const id of ['inner-keep', 'outer-citadel']) ring.push(await longest(press(`[data-ebri="${id}"]`), () => /stands/.test(said())))
    }
    return { one, ring }
  })
  say('no longer a stop than Place itself', Math.max(...held.ring) < Math.max(...held.one) * 1.6, `ms at most: Place ${held.one.join(' ')}, a ring ${held.ring.join(' ')}`)
  await press('.ebct-builder [data-do="build"]')
  await run(0.3)
  l = await look()
  say('nothing of it once the panel is shut', l.shown === 0)
  await shot('shut')
  await page.evaluate(() => { window.__bastions.closeCity(); window.__bastions.openCity(undefined, { quality: 'low', time: 'goldenHour' }) })
  await page.waitForFunction(() => window.__bastions.cityInfo()?.ready, null, { polling: 200 })
  say('it is still there on the next visit', (await look()).plots === want['outer-citadel'], (await look()).plots)

  // ---- left halfway: what was still to come is there next time
  await openBuild()
  await tap('inner-keep')
  await page.waitForTimeout(500)
  await page.evaluate(() => { document.querySelector('[data-ebri="outer-citadel"]').click(); window.__bastions.closeCity() })
  say('all written down when the base is left halfway', (await page.evaluate((f) => JSON.parse(localStorage.getItem(`eb.outpost.1.${f}`)).filter(Boolean).length, faction)) === 6)
  say('no errors', !errors.length, errors.join('\n').slice(0, 2000))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

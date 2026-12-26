// The gate traps in the built game (`npm run build` first): PASS / FAIL. With the drawer shut nothing is added to the page;
// open, the four tiles can be tapped and lie clear of everything; a tap lays the trap and shuts the drawer; raiders set all
// four off in a wave; nothing is left after the raid.
// env: SIZE=844x390 (or 390x844, 667x375, 1280x800), NOTCH=1, FACTION (stone), QUALITY (low), OUT=<folder> for pictures, ROOT (dist)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
const touch = Math.min(width, height) < 700
const faction = env.FACTION || 'stone'
const quality = env.QUALITY || 'low'
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${width}x${height}`, what, ok ? '' : more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: touch, hasTouch: touch })
  const page = await ctx.newPage()
  page.setDefaultTimeout(60000)
  if (env.NOTCH) {
    const cdp = await ctx.newCDPSession(page)
    const side = width > height
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: side ? { left: 47, right: 47, bottom: 21 } : { top: 47, bottom: 34 } })
  }
  const errors = []
  // (three.js, when a raid is left while its shaders are still being compiled: so without this feature too)
  page.on('pageerror', (e) => { if (!/reading 'isReady'/.test(e.message)) errors.push(e.message) })
  page.on('console', (m) => { if (m.type() === 'error' || /gate-defense-traps/.test(m.text())) errors.push(m.text().slice(0, 600)) })
  await page.addInitScript(([f, q]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q, reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, [faction, quality])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(([f, q]) => { window.__bastions.openCity(f, { quality: q }) }, [faction, quality])
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  await page.evaluate(() => { window.__bastions.cityDefend(true) })
  await page.waitForFunction(() => window.__bastions.cityRaid()?.group.getObjectByName('gate-defense-traps')?.visible, null, { polling: 100 })
  await page.waitForSelector('.ebgt', { state: 'attached' })
  await page.evaluate(() => window.__bastions.cityHold(true))
  if (await page.isVisible('.ebwp-go').catch(() => false)) await page.click('.ebwp-go')
  const run = (s) => page.evaluate((s) => window.__bastions.cityRun(s, false), s)
  const shot = async (n, from, to) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.evaluate(([from, to]) => { window.__bastions.cityView(from ?? null, to); window.__bastions.cityRun(0.02, true) }, [from, to])
    await page.screenshot({ path: path.join(env.OUT, `${width}x${height}-${n}.png`) })
    await page.evaluate(() => window.__bastions.cityView(null))
  }
  const press = async (sel) => (touch ? page.tap(sel) : page.click(sel))
  /** how many of its nine parts are drawn (the shafts of light come and go) */
  const parts = () => page.evaluate(() => window.__bastions.cityRaid().group.getObjectByName('gate-defense-traps').children.slice(0, 9).filter((o) => o.visible).length)
  say('the drawer is shut: nothing on the page, nothing on the road', !(await page.isVisible('.ebgt')) && (await parts()) === 0)
  await press('.ebod-raid .ebod-open')
  await page.waitForTimeout(250)
  await shot('drawer')
  const wrong = await page.evaluate(() => {
    const out = []
    const box = (e) => e.getBoundingClientRect()
    const tiles = [...document.querySelectorAll('.ebgt-tile')]
    const mine = [document.querySelector('.ebgt'), ...tiles]
    for (const t of tiles) {
      const r = box(t)
      if (r.width < 44 || r.height < 44) out.push(`${t.dataset.trap} is ${r.width | 0}x${r.height | 0}`)
      if (!t.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) out.push(`${t.dataset.trap} is covered`)
      for (const w of t.querySelectorAll('b,small')) if (box(w).right > r.right + 0.5 || box(w).left < r.left - 0.5) out.push(`"${w.textContent}" sticks out`)
    }
    const drawer = box(document.querySelector('.ebod-raid .ebod-drawer'))
    for (const r of [drawer, ...mine.map(box)]) if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) out.push(`off the page: ${JSON.stringify(r)}`)
    // everything else that can be pressed or read, in the drawer and beside it
    const others = [...document.querySelectorAll('.ebod-raid button:not(.ebgt-tile), .ebcw-state, .ebct-root button:not(.ebod-raid button)')]
    const m = box(mine[0])
    for (const o of others) {
      const r = box(o)
      if (!r.width || !o.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || !document.querySelector('.ebct-root').contains(o)) continue
      const [w, h] = [Math.min(m.right, r.right) - Math.max(m.left, r.left), Math.min(m.bottom, r.bottom) - Math.max(m.top, r.top)]
      if (w > 1 && h > 1) out.push(`over ${o.className || o.textContent.trim()}`)
    }
    return out
  })
  say('open: four tiles of 44 px and more, on the page, over nothing', !wrong.length, wrong.join('; '))
  const kinds = ['frost-snare', 'stone-spikes', 'oil-trench', 'push-ward']
  await press('.ebgt [data-trap=frost-snare]')
  await run(0.1)
  say('a tap lays it and shuts the drawer', (await parts()) === 3 && !(await page.isVisible('.ebgt')), String(await parts()))
  // (the raid was begun in the page's own time, so the others by their keys or taps)
  for (const [i, k] of kinds.slice(1).entries()) {
    if (touch) {
      await press('.ebod-raid .ebod-open')
      await press(`.ebgt [data-trap=${k}]`)
    } else await page.keyboard.press(`Digit${(i + 8) % 10}`)
  }
  await run(1)
  await shot('laid-wall')
  say('all four stand', (await parts()) === 9, String(await parts()))
  await press('.ebod-raid .ebod-open')
  await page.waitForTimeout(250)
  const states = await page.$$eval('.ebgt-tile', (l) => l.map((b) => `${b.dataset.is}:${b.lastElementChild.textContent}`))
  say('and the drawer says so', states.every((s) => s === 'road:On the road'), states.join())
  await press('.ebod-raid .ebod-open')
  await shot('wall')
  const near = { 'frost-snare': [-3.2, 68.5], 'stone-spikes': [5.8, 62], 'oil-trench': [-5.8, 62], 'push-ward': [0, 55.5] }
  const eye = (k) => [[near[k][0] + 3.2, 3.4, near[k][1] + 5.6], [near[k][0], 0.7, near[k][1]]]
  for (const k of kinds) await shot(`${k}-armed`, ...eye(k))
  // the wave: how far each is on, read from the marks on the ground
  await page.evaluate(() => window.__bastions.cityRaid().raid.sound())
  const seen = new Set()
  for (let i = 0; i < 500 && seen.size < 4; i++) {
    await run(0.15)
    // (a wave may be beaten before it is at the innermost: the next one comes at once)
    await page.evaluate(() => { const { raid } = window.__bastions.cityRaid(); if (raid.phase === 'rest') raid.sound() })
    const on = await page.evaluate(() => {
      const m = window.__bastions.cityRaid().group.getObjectByName('gate-defense-traps').children[8]
      const a = m.geometry.attributes.aLook
      return Array.from({ length: m.count }, (_, i) => [a.getX(i), a.getZ(i)])
    })
    for (const [k, v] of on) if (v > 0.9 && !seen.has(kinds[k])) {
      seen.add(kinds[k])
      await run(kinds[k] === 'oil-trench' ? 0.8 : 0.06)
      await shot(`${kinds[k]}-fired`, ...eye(kinds[k]))
      await shot(`${kinds[k]}-fired-wall`)
    }
  }
  say('raiders set all four off', seen.size === 4, [...seen].join())
  await page.evaluate(() => window.__bastions.cityDefend(false))
  await page.waitForFunction(() => !document.querySelector('.ebgt'), null, { polling: 100, timeout: 5000 }).catch(() => {})
  say('gone with the raid', await page.evaluate(() => !window.__bastions.cityRaid() && !document.querySelector('.ebgt')))
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 5).join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

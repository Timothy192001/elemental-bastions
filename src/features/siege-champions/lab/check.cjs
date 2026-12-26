// The champion in the built game: does it come with the third wave, is its strike marked, is its health in the match's own bar,
// does anything lie over that bar, what does it cost, is it gone afterwards. PASS / FAIL.
// env: ROOT (dist), SIZE (844x390; 390x844), SIDE (attacker; defender), OWN / FOE (tide / stone), OUT=<folder>
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(process.cwd(), env.ROOT || 'dist')
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
const side = env.SIDE || 'attacker'
const own = env.OWN || 'tide'
const foe = env.FOE || 'stone'
const NAMES = { tide: 'Tide Warden', stone: 'Stone Colossus', flame: 'Flame Warlord', gale: 'Gale Tempest' }
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }
;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
  page.setDefaultTimeout(240000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text()) || /siege-champions/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ faction: f }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
  }, own)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 300 })
  const buttons = () => page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.offsetParent).length)
  await page.evaluate(([s, a, b]) => void window.__bastions.startSiege(s, a, b, {}), [side, own, foe])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 250 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 300 })
  const frames = (n) => page.evaluate((k) => new Promise((done) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : done()); f() }), n)
  const run = (s) => page.evaluate((n) => { const b = window.__bastions; b.filmLook(true); b.advanceSim(n); b.filmLook(false) }, s)
  const info = () => page.evaluate(() => window.__bastions.siegeInfo().followers.find((f) => f.id === 'siege-champions'))
  const bar = () => page.evaluate(() => {
    const el = document.getElementById('ebw-bar')
    if (!el || el.hidden) return null
    const r = el.getBoundingClientRect()
    const seen = (q) => { const s = getComputedStyle(q); return s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.05 }
    const over = new Set()
    // (whatever is written or pressed on the page, outside the bar; not the numbers that fly off a blow)
    for (const q of document.querySelectorAll('body *')) {
      if (el.contains(q) || q.contains(el) || q.closest('.ebc-num') || !seen(q)) continue
      if (!(q.tagName === 'BUTTON' || q.tagName === 'CANVAS' && q.id !== 'view' || [...q.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))) continue
      const b = q.getBoundingClientRect()
      if (!b.width || !b.height || !q.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue
      if (Math.min(b.right, r.right) - Math.max(b.left, r.left) > 1 && Math.min(b.bottom, r.bottom) - Math.max(b.top, r.top) > 1) over.add(`${q.tagName}#${q.id}.${q.className} "${q.textContent.trim().slice(0, 24)}"`)
    }
    return { name: el.querySelector('.ebw-name').textContent, share: el.querySelector('.ebw-track i').style.width, box: [r.left, r.top, r.right, r.bottom].map(Math.round), shown: r.width > 100 && r.height > 8 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && el.checkVisibility(), over: [...over] }
  })
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${foe}-${side}-${n}-${width}x${height}.jpg`), type: 'jpeg', quality: 86 })
  }
  const cost = () => page.evaluate(() => { const b = window.__bastions; b.filmLook(true); b.frameCost(2); const c = b.frameCost(6); const p = b.programList(); b.filmLook(false); return { ...c, programs: p } })
  const until = async (what, step, most) => { for (let i = 0; i < most; i++) { const v = await info(); if (what(v)) return v; await run(step) } return info() }
  const count = await buttons()
  await run(30)
  say('nobody in the first wave', (await info()).now === null)
  // (the siege makes one of its own as it goes: what counts is the moment before the champion)
  let before = await cost()
  let v = await info()
  for (let i = 0; i < 40 && !v.now; i++) {
    before = await cost()
    await run(2)
    v = await info()
  }
  say('it comes with the third wave', !!v.now && v.wave === 3 && v.name === NAMES[foe], JSON.stringify(v))
  await frames(3)
  let b = await bar()
  say('the match\u2019s own bar names it', b?.name === `Wave 3 \u00b7 ${NAMES[foe]}`, JSON.stringify(b))
  say('it can be seen, and nothing lies over it', b?.shown && !b.over.length)
  await shot('1-comes')
  // the hero goes to it, on the open side, and waits for a strike
  const beside = async (d) => page.evaluate((m) => { const w = window.__bastions, f = w.siegeInfo().followers.find((q) => q.id === 'siege-champions').now; if (f) w.warp(f.x, f.z + m) }, d)
  const far = side === 'attacker' ? -7 : 7
  await until((q) => q.now?.state !== 'enter', 0.5, 10)
  let told = null
  for (let i = 0; i < 60 && !told; i++) {
    await beside(far)
    await page.evaluate(() => window.__bastions.setHealth(1))
    await run(0.4)
    v = await info()
    if (v.now?.state === 'windup' && v.now.charge > 0.3 && v.now.charge < 0.9) told = v
  }
  say('its strike is told', !!told, JSON.stringify(told?.now))
  await frames(3)
  b = await bar()
  say('its health stands in the bar', b?.name === NAMES[foe] && b.shown && !b.over.length, JSON.stringify(b))
  await shot('2-strike')
  const after = await cost()
  console.log('cost', JSON.stringify({ before: { ...before, programs: before.programs.length }, after: { ...after, programs: after.programs.length } }))
  console.log('programs', before.programs.length, 'at its strike', after.programs.length)
  const old = [...before.programs]
  const made = after.programs.filter((p) => { const i = old.indexOf(p); if (i >= 0) old.splice(i, 1); return i < 0 })
  say('no shader is made as it comes', !made.length, made.map((p) => String(p).slice(0, 260)).join(' | '))
  say('no button is added', (await buttons()) <= count)
  await page.evaluate(() => { const m = window.__bastions.siegeMatch(); m.strikeAt(m.o.player, 330000, 700, 0, 0, 0) })
  await frames(3)
  b = await bar()
  say('a blow is seen there', b && parseFloat(b.share) < 90, b?.share)
  for (let i = 0; i < 12 && !(await info()).felled; i++) {
    await page.evaluate(() => { const m = window.__bastions.siegeMatch(); m.strikeAt(m.o.player, 330000, 5000, 0, 0, 0) })
    await run(0.5)
  }
  await run(1)
  await frames(3)
  b = await bar()
  say('beaten, it leaves the bar', (await info()).felled && b?.name !== NAMES[foe], JSON.stringify(b?.name))
  await shot('3-falls')
  await page.evaluate(() => window.__bastions.pauseAction('quit'))
  await frames(10)
  const left = await page.evaluate(() => window.__bastions.siegeInfo())
  say('nothing is left of it', left === null)
  say('no errors', errors.length === 0, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

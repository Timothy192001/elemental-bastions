// The built game (`npm run build` first), a phone with real touches, sideways and then turned upright:
// PASS / FAIL. Most of its minute and a half is the game loading, so both sides can run at once.
// env: SIDE=attacker | defender, EL=flame, DPR=0.25 (1 for pictures to look at; far slower), OUT=<folder> for pictures, ROOT (dist)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
let [width, height] = [844, 390]
const side = env.SIDE || 'attacker'
const el = env.EL || 'flame'
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const t0 = Date.now()
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${Math.round((Date.now() - t0) / 1000)}s ${side} ${width}x${height}`, what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: true, hasTouch: true, deviceScaleFactor: Number(env.DPR || 0.25) })
  const page = await ctx.newPage()
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (/siege-compact-hud/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((faction) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction, resources: { gold: 250, essence: 50 } }))
  }, el)
  const B = (f, a) => page.evaluate(f, a)
  const frames = (n) => B((k) => new Promise((d) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : d()); f() }), n)
  const until = (f, a) => page.waitForFunction(f, a, { polling: 50, timeout: 60000 }).then(() => true, () => false)
  const shot = async (n) => { if (env.OUT) { fs.mkdirSync(env.OUT, { recursive: true }); await page.screenshot({ path: path.join(env.OUT, `${side}-${width}x${height}-${n}.png`) }) } }
  const tucked = () => document.body.classList.contains('ebtu-tucked')
  const tap = async (q) => { const [x, y] = await B((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] }, q); await page.touchscreen.tap(x, y); await frames(2) }
  /** Every button in view: too small, off the page, or over another one or a read-out. */
  const audit = () => B(() => {
    const seen = (e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && e.getBoundingClientRect().width > 1
    const box = (e) => { const r = e.getBoundingClientRect(); return { n: e.id || e.className.toString().replace(/ebe-(mv|fist|kick|spark|earth|stone) ?/g, '').trim() || e.textContent.trim(), l: r.left, t: r.top, r: r.right, b: r.bottom, round: getComputedStyle(e).borderRadius === '50%' } }
    const buttons = [...document.querySelectorAll('#ebe-touch:not([hidden]) button, #btn-attack, #btn-jump, .ebod-open, #btn-pause')].filter(seen).map(box)
    const looks = [...document.querySelectorAll('.ebsg-status, .ebsg-map, .ebe-stam, #vitals, #ebf-call')].filter(seen).map(box)
    const wrong = []
    for (const a of buttons) {
      if (Math.min(a.r - a.l, a.b - a.t) < 43.9 && a.n !== 'btn-pause') wrong.push(`${a.n} is ${Math.round(a.r - a.l)}x${Math.round(a.b - a.t)}`)
      if (a.l < 0 || a.t < 0 || a.r > innerWidth || a.b > innerHeight) wrong.push(`${a.n} is off the page`)
    }
    const all = [...buttons, ...looks]
    buttons.forEach((a, i) => all.slice(i + 1).forEach((b) => {
      if (Math.min(a.r, b.r) - Math.max(a.l, b.l) <= 0.5 || Math.min(a.b, b.b) - Math.max(a.t, b.t) <= 0.5) return
      // (two round ones may share the corners of their boxes)
      if (a.round && b.round && Math.hypot((a.l + a.r - b.l - b.r) / 2, (a.t + a.b - b.t - b.b) / 2) >= (a.r - a.l + b.r - b.l) / 2) return
      if (a.round !== b.round) { // (the other's corners are round as well: 3 px of them do not count)
        const [o, q] = a.round ? [a, b] : [b, a]
        const [x, y] = [(o.l + o.r) / 2, (o.t + o.b) / 2]
        if (Math.hypot(x - Math.max(q.l, Math.min(q.r, x)), y - Math.max(q.t, Math.min(q.b, y))) >= (o.r - o.l) / 2 - 3) return
      }
      wrong.push(`${a.n} over ${b.n}`)
    }))
    // (a name must fit its button)
    for (const e of document.querySelectorAll('#ebe-touch:not([hidden]) .ebe-name')) if (seen(e) && e.scrollWidth > e.clientWidth + 0.5) wrong.push(`"${e.textContent}" is cut`)
    return { n: buttons.length, area: Math.round(buttons.reduce((s, a) => s + (a.r - a.l) * (a.b - a.t), 0) / (innerWidth * innerHeight) * 1000) / 10, wrong }
  })

  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([s, e]) => void window.__bastions.startSiege(s, e, 'stone'), [side, el])
  await page.waitForFunction(() => window.__bastions.siegeInfo()?.cut && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(() => window.__bastions.siegeSkip())
  await page.waitForFunction(() => document.body.dataset.state === 'play', null, { polling: 50 })
  await frames(2)
  say('a siege begins with its moves out', !(await B(tucked)))
  // (nothing marches while the clock of the field stands: the look at it and the buttons go on)
  await B(() => window.__bastions.freezeSim(true))
  const round = async () => {
    say('they are put away on the march', await until(tucked))
    await page.waitForTimeout(400)
    await shot('tucked')
    let a = await audit()
    say(`tucked: ${a.n} buttons, ${a.area}% of the page`, a.n === 7 && !a.wrong.length, a.wrong.join('; '))
    const set = () => B(() => document.querySelector('#ebe-touch:not([hidden]) .ebe-turn .ebe-page').textContent)
    const was = await set()
    await tap('#ebe-touch:not([hidden]) .ebe-turn')
    say('a tap on Set brings them out, on the same page', !(await B(tucked)) && (await set()) === was)
    await page.waitForTimeout(500)
    await shot('out')
    a = await audit()
    say(`out: ${a.n} buttons, ${a.area}% of the page`, a.n === 12 && !a.wrong.length, a.wrong.join('; '))
    await tap('#ebe-touch:not([hidden]) .ebe-turn')
    say('the next tap turns the page', (await set()) !== was)
    const cut = []
    for (let i = 0; i < 4; i++) {
      cut.push(...(await audit()).wrong)
      await page.waitForTimeout(120)
      await tap('#ebe-touch:not([hidden]) .ebe-turn')
    }
    say('every page fits', !cut.length, cut.join('; '))
  }
  await round()
  ;[width, height] = [390, 844]
  await page.setViewportSize({ width, height })
  await page.waitForTimeout(900)
  await round()
  await B(() => {
    const b = window.__bastions, m = b.siegeMatch(), h = m.hero
    const t = [...m.heroTargets(m.o.player)].filter((q) => !q.thing).sort((p, q) => Math.hypot(p.x - h.x, p.z - h.z) - Math.hypot(q.x - h.x, q.z - h.z))[0]
    const d = Math.hypot(t.x - h.x, t.z - h.z)
    b.warp(t.x + ((h.x - t.x) / d) * 14, t.z + ((h.z - t.z) / d) * 14)
  })
  say('a foe in reach brings them out', await until(() => !document.body.classList.contains('ebtu-tucked')))
  await page.waitForTimeout(5000)
  say('and they stay while it is there', !(await B(tucked)))
  await shot('foe')
  say('no errors', errors.length === 0, errors.join(' | '))
  console.log(bad ? `${bad} FAILED` : 'all passed')
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', side, e.message.slice(0, 400)); process.exit(1) })

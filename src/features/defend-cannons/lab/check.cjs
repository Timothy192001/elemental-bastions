// Defend cannons in the built game (`npm run build` first): PASS / FAIL.
// env: SIZE=844x390 (or any other), NOTCH=1, FACTION (tide), OUT=<folder> for pictures
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { env } = process
const root = path.resolve(__dirname, '../../../..', 'dist')
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
const touch = Math.min(width, height) < 700
const faction = env.FACTION || 'tide'
const NAME = { tide: 'Hydro-burst', stone: 'Boulder volley', flame: 'Flame mortar', gale: 'Knockback blast' }[faction]
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', faction, `${width}x${height}${env.NOTCH ? ' notch' : ''}`, what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: touch, hasTouch: touch })
  const page = await ctx.newPage()
  page.setDefaultTimeout(120000)
  const errors = []
  page.on('pageerror', (e) => { if (!/reading 'isReady'/.test(e.message)) errors.push(e.message) })
  page.on('console', (m) => { if (m.type() === 'error' || /defend-cannons/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  if (env.NOTCH) {
    const insets = width > height ? { left: 47, right: 47, bottom: 21 } : { top: 47, bottom: 34 }
    await (await ctx.newCDPSession(page)).send('Emulation.setSafeAreaInsetsOverride', { insets })
  }
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, faction)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  const press = (q) => (touch ? page.tap(q) : page.click(q))
  const run = (s, draw = true) => page.evaluate(([s, d]) => window.__bastions.cityRun(s, d), [s, draw])
  const plate = () => page.evaluate(() => document.querySelector('.ebwd-gun').hidden ? '' : document.querySelector('.ebwd-name').textContent)
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${faction}-${width}x${height}${env.NOTCH ? '-notch' : ''}-${n}.png`) })
  }
  /** What the plate over the cannon's buttons lies on or sticks out of. (Hop off lies on Portcullis at 844x390 with a notch, with
   *  or without this feature, and beside a cannon the plain name touches the surge gauge at 390x844: not looked at here.) */
  const lies = () => page.evaluate(() => {
    const seen = (e) => { const r = e.getBoundingClientRect(); return e.getClientRects().length && r.width > 1 && getComputedStyle(e).visibility !== 'hidden' }
    const cut = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5
    const out = []
    const gun = document.querySelector('.ebwd-gun')
    for (const e of gun.querySelectorAll('.ebwd-name')) {
      if (!seen(e)) continue
      const r = e.getBoundingClientRect()
      if (r.left < 0 || r.right > innerWidth || r.bottom > innerHeight) out.push(`off the page: ${e.textContent}`)
      for (const o of document.querySelectorAll('.ebct-root button')) if (seen(o) && !gun.contains(o) && cut(r, o.getBoundingClientRect())) out.push(`${e.textContent} on ${o.className}`)
    }
    return out.join('; ')
  })
  const boxes = async (what) => { const l = await lies(); say(what, !l, l) }
  const flying = () => page.evaluate(() => window.__bastions.cityRaid().walls.shots.flying.filter((s) => s.spec.source === 'cannon' && s.spec.look !== 'shard').map((s) => ({ look: s.spec.look, roll: s.spec.roll ?? 0, knock: s.spec.knock ?? 0 })))

  await page.evaluate((f) => { window.__bastions.openCity(f, { quality: 'low' }) }, faction)
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  await page.evaluate(() => window.__bastions.cityDefend(true))
  await page.waitForFunction(() => { const b = [...document.querySelectorAll('button')].find((x) => /To the walls/.test(x.textContent)); b?.click(); return !!b }, null, { polling: 200, timeout: 15000 }).catch(() => undefined)
  await page.waitForSelector('[data-army="charge"]')
  await page.evaluate(() => window.__bastions.cityHold(true))
  await run(0.2)
  // up to the cannon beside the gate and take it by its own prompt, as a player does
  if (touch) await page.waitForTimeout(300)
  await page.evaluate(() => {
    const d = window.__bastions.cityRaid()
    const c = d.walls.cannons.list.find((g) => g.id === 'cannon-front-2')
    window.__near = d.walls.cannons.near
    d.walls.cannons.near = () => (d.walls.cannons.mine ? null : c)
  })
  await run(0.1)
  say('beside the cannon its prompt is as it was', !(await plate()).includes(':'), await plate())
  await press('.ebwd-take')
  await run(0.5)
  say('and in the player\'s hands', (await plate()).endsWith(`: ${NAME}`), await plate())
  await boxes('its plate free of every button')
  // somebody to shoot at
  await page.evaluate(() => window.__bastions.cityRaid().raid.sound())
  await run(9, false)
  await run(0.1)
  await press('.ebwd-fire')
  await run(0.05)
  const shells = await flying()
  const right = { tide: shells.length === 1 && shells[0].roll > 0, gale: shells.length === 1 && shells[0].knock > 20, stone: shells.length === 3, flame: shells.length === 3 }[faction]
  say('Fire lets the elemental shell go', right, JSON.stringify(shells))
  for (let i = 0; i < 24; i++) { await run(0.1, i > 14); if (i === 3) await run(0.02); if (await page.evaluate(() => window.__bastions.cityRaid().walls.shots.impacts.some((s) => s.spec.source === 'cannon'))) break }
  await run(0.25)
  await shot('1-walls')
  // the other choice, on the switch that is there
  await press('[data-army="charge"]')
  await run(0.4)
  say('Charge: the same plate says covering fire', /: Covering fire$/.test(await plate()), await plate())
  say('and the captain asks for it', /Cover us/.test(await page.textContent('.ebwd-say')), await page.textContent('.ebwd-say'))
  await boxes('and under Charge')
  await run(6, false)
  await run(0.1)
  await press('.ebwd-fire')
  await run(0.05)
  const plain = await flying()
  say('one plain shell', plain.length === 1 && !plain[0].roll, JSON.stringify(plain))
  await run(1.5)
  await shot('2-sally')
  await page.evaluate(() => window.__bastions.cityDefend(false))
  await run(0.1).catch(() => undefined)
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 5).join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

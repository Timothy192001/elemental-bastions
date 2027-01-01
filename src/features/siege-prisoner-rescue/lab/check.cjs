// The cage in the built game: does it stand in the courtyard, is it solid, does it break and set its captives free, what does
// the summary say, is a shader made for it in the fight, is any button added, is anything left afterwards. PASS / FAIL.
// env: ROOT (dist), SIZE (844x390; 390x844), OWN / FOE (tide / stone), OUT=<folder> for pictures, GATE=1: the siege is started
// at the War Gate, against whichever base is offered there
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(process.cwd(), env.ROOT || 'dist')
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
const own = env.OWN || 'tide'
const foe = env.FOE || 'stone'
const ID = 360000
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
  const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: env.OUT ? 2 : 1 })
  page.setDefaultTimeout(180000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    // (the War Gate lets nobody out without soldiers)
    localStorage.setItem('elemental-bases-progress-v1', JSON.stringify({ version: 1, wallet: { gold: 100, essence: 50, shards: 0 }, rosters: { [f]: { capacity: 30, troops: { vanguard: { 1: 4 }, shieldbearer: { 1: 3 }, ranged: { 1: 3 } }, fallen: {} } }, at: Date.now() }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
  }, own)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 300 })
  if (env.GATE) for (const to of ['[data-act="modes"]', '.ebhub-foot [data-do="base"]', '[data-act="enter:war-gate"]', '.ebwg-root:has(.ebsr-pick) .ebwg-attack .ebwg-go']) await page.waitForFunction((q) => { const b = document.querySelector(q); b?.click(); return !!b }, to, { polling: 200, timeout: 20000 })
  else await page.evaluate(([a, b]) => void window.__bastions.startSiege('attacker', a, b, {}), [own, foe])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 250 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 300 })
  const frames = (n) => page.evaluate((k) => new Promise((done) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : done()); f() }), n)
  const run = (s) => page.evaluate((n) => { const b = window.__bastions; b.setHealth(1); b.filmLook(true); b.advanceSim(n); b.filmLook(false) }, s)
  const info = () => page.evaluate(() => window.__bastions.siegeInfo().followers.find((f) => f.id === 'siege-prisoner-rescue'))
  const buttons = () => page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.offsetParent).length)
  const programs = () => page.evaluate(() => { const b = window.__bastions; b.filmLook(true); b.frameCost(2); const p = b.programList(); b.filmLook(false); return p })
  const view = (e, dx, dy, dz, up = 1.6) => page.evaluate(([x, z, a, b, c, u]) => { const w = window.__bastions; w.pinCamera([x + a, b, z + c], [x, u, z]) }, [e.x, e.z, dx, dy, dz, up])
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${own}-${foe}-${n}-${width}x${height}.jpg`), type: 'jpeg', quality: 86 })
  }
  await frames(3)
  const count = await buttons()
  let v = await info()
  say('it stands there, shut away behind the wall', v && !v.open && v.held >= 2 && v.held <= 3 && v.hp > 0, JSON.stringify(v))
  // the wall is beaten down
  await page.evaluate(() => { const m = window.__bastions.siegeMatch(); for (const t of [...m.heroTargets('attacker')]) if (t.thing && t.tall === 7) m.strikeAt('attacker', t.id, 50000, 0, 0, 0) })
  for (let i = 0; i < 20 && !(await info()).open; i++) await run(0.5)
  v = await info()
  say('inside the walls it can be broken', v.open)
  // the hero in front of its door, unhurt; whoever is near looks on
  await page.evaluate((c) => window.__bastions.warp(c.x - 3.4, c.z), v.at)
  await run(1)
  const before = await programs()
  await view(v.at, -6.4, 3.4, -4.6)
  await frames(3)
  await shot('1-cage')
  // solid: walking at it does not go through it
  const at = await page.evaluate((c) => { const b = window.__bastions; b.warp(c.x + 0.2, c.z); b.advanceSim(0.3); const p = b.snapshot().player; return Math.hypot(p.x - c.x, p.z - c.z) }, v.at)
  say('it is solid', at > 1.8, `${at.toFixed(2)} m from its middle`)
  await page.evaluate((c) => { window.__bastions.pinCamera(null); window.__bastions.warp(c.x - 3.4, c.z) }, v.at)
  await run(0.4)
  await frames(3)
  await shot('2-hud')
  const hit = await page.evaluate((id) => { const m = window.__bastions.siegeMatch(); return m.strikeAt('attacker', id, 100, 0, 0, 0) }, ID)
  say('a blow is felt', hit && (await info()).hp < v.hp)
  const men = await page.evaluate(() => window.__bastions.siegeInfo().own.left)
  await page.evaluate((id) => { const m = window.__bastions.siegeMatch(); m.strikeAt('attacker', id, 5000, 0, 0, 0) }, ID)
  await run(0.35)
  await view(v.at, -6.4, 3.4, -4.6)
  await frames(3)
  await shot('3-breaks')
  v = await info()
  const now = await page.evaluate(() => window.__bastions.siegeInfo().own.left)
  say('it breaks, and they join', v.freed === v.held && v.squad?.soldiers === v.held, `${men} -> ${now} ${JSON.stringify(v.squad)}`)
  await run(1.2)
  await frames(3)
  await shot('4-free')
  const old = [...before]
  const made = (await programs()).filter((p) => { const i = old.indexOf(p); if (i >= 0) old.splice(i, 1); return i < 0 })
  say('no shader is made for it in the fight', made.length === 0, made.map((p) => String(p).slice(0, 160)).join(' | '))
  await run(7)
  await view(v.at, -6.4, 3.4, -4.6)
  await frames(3)
  await shot('5-gone')
  say('no button is added', (await buttons()) <= count)
  await page.evaluate(() => { window.__bastions.pinCamera(null); const m = window.__bastions.siegeMatch(); for (const z of m.inner.zones) z.open = z.taken = true })
  for (let i = 0; i < 30 && !(await page.evaluate(() => document.body.dataset.state === 'end' || !!document.querySelector('#end:not([hidden]) #endstats .stat'))); i++) await run(0.5)
  await frames(5)
  const end = await page.evaluate(() => {
    const stats = [...document.querySelectorAll('#endstats .stat')]
    // (the sheet scrolls under its buttons on a phone: what counts is whether the line can be brought into the open)
    const last = stats.at(-1)
    last?.scrollIntoView({ block: 'center' })
    const r = last?.getBoundingClientRect()
    const meets = (o) => Math.min(o.right, r.right) - Math.max(o.left, r.left) > 1 && Math.min(o.bottom, r.bottom) - Math.max(o.top, r.top) > 1
    const over = r ? [...stats.slice(0, -1), ...document.querySelectorAll('#end .row button')].filter((e) => e.getClientRects().length && meets(e.getBoundingClientRect())).map((e) => e.textContent) : []
    const cut = last ? [...last.children].some((c) => c.scrollWidth > c.clientWidth + 1) : null
    return { rows: stats.map((s) => [...s.children].map((c) => c.textContent).join(': ')), over, cut, out: !r || r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight }
  })
  const line = end.rows.find((t) => /Captives freed|Rescue bonus/.test(t))
  say('the summary has its line', line && /Rescue bonus/.test(line) && line.endsWith(`+${20 * v.freed}`), JSON.stringify(end))
  say('and it fits', !end.over.length && end.cut === false && !end.out)
  if (env.GATE) {
    // the campaign's own card over it
    await page.waitForFunction(() => document.querySelector('.ebcf-card'), null, { polling: 200 })
    await frames(3)
    const card = await page.evaluate(() => {
      const card = document.querySelector('.ebcf-card')
      const facts = [...card.querySelectorAll('.ebcf-facts>div')]
      const r = card.getBoundingClientRect()
      const go = card.querySelector('.ebcf-home').getBoundingClientRect()
      return { facts: facts.map((f) => f.textContent), cut: facts.some((f) => f.scrollWidth > f.clientWidth + 1), out: r.left < 0 || r.right > innerWidth || r.top < 0 || go.bottom > innerHeight }
    })
    say('the campaign\u2019s card has it too, and all of it is on the page', card.facts.filter((f) => /Rescue bonus/.test(f)).length === 1 && !card.cut && !card.out, JSON.stringify(card))
    await shot('7-card')
  }
  const paid = await page.evaluate(() => window.__bastions.baseInfo().profile.wallet.history.filter((h) => JSON.stringify(h).includes('Prisoners rescued')))
  say('the bonus is in the purse, once', paid.length === 1 && JSON.stringify(paid).includes(`"gold":${20 * v.freed}`), JSON.stringify(paid))
  await shot('6-summary')
  await page.evaluate(() => window.__bastions.pauseAction('quit'))
  await frames(8)
  say('nothing is left of it', (await page.evaluate(() => window.__bastions.siegeInfo())) === null)
  say('no errors', errors.length === 0, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

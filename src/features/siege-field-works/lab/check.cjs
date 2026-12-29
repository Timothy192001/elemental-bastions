// The field works in the built game: does every squad out there have them, is the hero held up by the stakes, does a
// standard fall with its stand, does a shader have to be made in the fight, is a button added, is anything left. PASS / FAIL.
// env: ROOT (dist), SIZE (844x390; 390x844), OWN / FOE (tide / flame), OUT=<folder>
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(process.cwd(), env.ROOT || 'dist')
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
const own = env.OWN || 'tide'
const foe = env.FOE || 'flame'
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
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text()) || /siege-field-works/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
  }, own)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 300 })
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${n}-${width}x${height}.jpg`), type: 'jpeg', quality: 86 })
  }
  await page.evaluate(([a, b]) => void window.__bastions.startSiege('attacker', a, b, { wallLevel: 5, turretLevel: 5 }), [own, foe])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 250 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 300 })
  const frames = (n) => page.evaluate((k) => new Promise((done) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : done()); f() }), n)
  const run = (s) => page.evaluate((n) => { const b = window.__bastions; b.setHealth(1); b.filmLook(true); b.advanceSim(n); b.filmLook(false) }, s)
  const info = () => page.evaluate(() => window.__bastions.siegeInfo().followers.find((f) => f.id === 'siege-field-works'))
  const view = (e, dx, dy, dz) => page.evaluate(([x, z, a, b, c]) => { const w = window.__bastions, y = w.groundHere?.(x, z) ?? 0, g = typeof y === 'number' ? y : 0; w.pinCamera([x + a, g + b, z + c], [x, g + 1.2, z]) }, [e.x, e.z, dx, dy, dz])
  const cost = () => page.evaluate(() => { const b = window.__bastions; b.filmLook(true); b.frameCost(2); const c = b.frameCost(4); const p = b.programList(); b.filmLook(false); return { calls: c.calls, programs: p } })
  const buttons = () => page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.offsetParent).length)
  await frames(4)
  const count = await buttons()
  const before = await cost()
  let v = await info()
  say('every squad out there has dug in', v.works.length >= 4 && v.works[0].rows.length > 0 && v.works.every((w) => w.rows.length || w.flag) && v.works.every((w) => !w.lost), JSON.stringify(v.works))
  await shot('1-start')
  const [c] = v.works
  await view(c, 5, 3.6, -12)
  await frames(3)
  await shot('2-stand')
  await page.evaluate(() => window.__bastions.pinCamera(null))
  // the hero runs into a row of stakes, straight on for three seconds
  const row = { x: c.rows[0][0], z: c.rows[0][1] }
  await page.evaluate(([x, z]) => { const b = window.__bastions; b.warp(x, z - 4); b.hold({ forward: true }) }, [row.x, row.z])
  await run(1.2)
  const at = await page.evaluate(() => { const b = window.__bastions; b.hold({ forward: false }); const h = b.siegeMatch().hero; return { x: h.x, z: h.z } })
  say('the hero does not run through the stakes', at.z < row.z - 0.6 || Math.abs(at.x - row.x) > 1.5, JSON.stringify({ row, at }))
  await run(0.4)
  await frames(3)
  await shot('3-stakes')
  await page.evaluate((id) => {
    const m = window.__bastions.siegeMatch()
    const b = m.bands.get(id)
    for (let k = 0; k < 60 && b.q.members.length; k++) for (const s of [...b.q.members]) m.strikeAt('attacker', s.id, 900, 2, 0, -200)
  }, c.id)
  await run(0.6)
  await page.waitForTimeout(1500)
  await frames(20)
  v = await info()
  say('its stand is lost with the squad', v.works[0].lost, JSON.stringify(v.works[0]))
  await view(c, 6, 3.4, -11)
  await frames(3)
  await shot('4-lost')
  await page.evaluate(() => window.__bastions.pinCamera(null))
  await run(0.1)
  await frames(3)
  const after = await cost()
  const old = [...before.programs]
  const made = after.programs.filter((p) => { const i = old.indexOf(p); if (i >= 0) old.splice(i, 1); return i < 0 })
  say('no shader of theirs is made in the fight', !made.some((p) => /field-works/.test(JSON.stringify(p))), `${made.length} made in all; ${before.calls} -> ${after.calls} draw calls`)
  const now = await buttons()
  say('no button is added', now <= count, `${count} -> ${now}`)
  say('no errors', errors.length === 0, [...new Set(errors)].slice(0, 4).join(' | '))
  await page.evaluate(() => window.__bastions.pauseAction('quit'))
  await frames(8)
  say('nothing is left of it', (await page.evaluate(() => window.__bastions.siegeInfo())) === null)
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

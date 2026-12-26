// The medic tents in the built game: do they stand there, do the wounded recover beside them, is a shader made in the middle
// of a fight, is any button added, is anything left afterwards. PASS / FAIL, about a minute each.
// env: ROOT (dist), SIZE (844x390; 390x844), WHERE (attacker; defender; raid), OWN / FOE (tide / stone), OUT=<folder>
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(process.cwd(), env.ROOT || 'dist')
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
const where = env.WHERE || 'defender'
const own = env.OWN || 'tide'
const foe = env.FOE || 'stone'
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
  // (three.js, when a raid is left while its shaders are still being compiled: so without this feature too)
  page.on('pageerror', (e) => { if (!/reading 'isReady'/.test(e.message)) errors.push(e.message) })
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text()) || /siege-medic-tents/.test(m.text())) errors.push(m.text().slice(0, 300)) })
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
    await page.screenshot({ path: path.join(env.OUT, `${where}-${own}-${n}-${width}x${height}.jpg`), type: 'jpeg', quality: 86 })
  }
  await (where === 'raid' ? raid() : siege())
  say('no button for them', (await page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => /medic|heal|tent\b/i.test(b.className + b.id + b.textContent)).length)) === 0)
  say('no errors', errors.length === 0, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)

  async function siege() {
    await page.evaluate(([s, a, b]) => void window.__bastions.startSiege(s, a, b, {}), [where, own, foe])
    await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 250 })
    await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 300 })
    const frames = (n) => page.evaluate((k) => new Promise((done) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : done()); f() }), n)
    const run = (s) => page.evaluate((n) => { const b = window.__bastions; b.setHealth(1); b.filmLook(true); b.advanceSim(n); b.filmLook(false) }, s)
    const info = () => page.evaluate(() => window.__bastions.siegeInfo().followers.find((f) => f.id === 'siege-medic-tents'))
    const view = (t, dx, dy, dz) => page.evaluate(([x, z, a, b, c]) => { const w = window.__bastions, y = w.groundHere?.(x, z) ?? 0, g = typeof y === 'number' ? y : 0; w.pinCamera([x + a, g + b, z + c], [x, g + 1, z]) }, [t.x, t.z, dx, dy, dz])
    const programs = () => page.evaluate(() => window.__bastions.programList().map(String))
    await frames(4)
    let v = await info()
    say('two tents a side', v?.tents.filter((t) => t.side === 'attacker').length === 2 && v.tents.filter((t) => t.side === 'defender').length === 2, JSON.stringify(v?.tents))
    const before = await programs()
    const mine = v.tents.filter((t) => t.side === where)
    // (everybody of the player's beside a tent of theirs, and hurt)
    const gather = () => page.evaluate(([side, at]) => {
      const m = window.__bastions.siegeMatch()
      let i = 0
      for (const b of m.bands.values()) if ((b.q.side === 'attack') === (side === 'attacker')) for (const s of b.q.members) {
        const t = at[i % 2]
        const a = (i++ / 12) * Math.PI * 2
        Object.assign(s, { x: t.x + Math.sin(a) * 4.2, z: t.z + Math.cos(a) * 4.2, hp: s.maxHp * 0.3, hitT: 9 })
      }
    }, [where, mine])
    const near = where === 'attacker' ? mine[1] : mine[0]
    await view(near, near.x > 0 ? -9 : 9, 5, where === 'attacker' ? 9 : -9)
    await frames(3)
    await shot('1-tent')
    await gather()
    await run(1.2)
    await frames(12)
    v = await info()
    say('the wounded recover beside them', v.given[where] > 0 && v.tents.some((t) => t.busy > 0), JSON.stringify(v))
    await shot('2-healing')
    await view(near, near.x > 0 ? -5 : 5, 2.6, where === 'attacker' ? 5 : -5)
    await run(0.4)
    await frames(10)
    await shot('2-close')
    const made = (await programs()).filter((p) => !before.includes(p) && /medic/.test(p))
    say('no shader of theirs is made in the fight', made.length === 0, made.join(' '))
    await page.evaluate((t) => { const b = window.__bastions; b.pinCamera(null); b.warp(t.x > 0 ? t.x - 7 : t.x + 7, t.z - 6) }, near)
    await run(0.4)
    await frames(8)
    await shot('3-hud')
    await page.evaluate(() => window.__bastions.pauseAction('quit'))
    await frames(8)
    say('nothing is left of it', (await page.evaluate(() => window.__bastions.siegeInfo())) === null)
  }

  async function raid() {
    await page.evaluate((f) => { window.__bastions.openCity(f, { quality: 'low' }) }, own)
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
    await page.evaluate(() => window.__bastions.cityDefend(true))
    await page.waitForFunction(() => window.__bastions.cityRaid()?.group.getObjectByName('medic-tents'), null, { polling: 100 })
    await page.evaluate(() => window.__bastions.cityHold(true))
    if (await page.isVisible('.ebwp-go').catch(() => false)) await page.evaluate(() => document.querySelector('.ebwp-go').click())
    const run = (s, draw = true) => page.evaluate(([s, d]) => { if (s > 0.06) window.__bastions.cityRun(s - 0.02, false); window.__bastions.cityRun(0.02, d) }, [s, draw])
    const view = (from, to) => page.evaluate(([f, t]) => window.__bastions.cityView(f, t), [from, to])
    const frames = (n) => page.evaluate((k) => new Promise((done) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : done()); f() }), n)
    const men = () => page.evaluate(() => window.__bastions.cityRaid().walls.garrison.soldiers.reduce((n, s) => n + s.hp, 0))
    await page.evaluate(() => window.__bastions.cityRaid().order('lockdown-gate'))
    for (let i = 0; i < 24; i++) { await run(0.5, false); await frames(1) }
    await page.evaluate(() => { for (const s of window.__bastions.cityRaid().walls.garrison.soldiers) s.hp = 30 })
    const was = await men()
    for (let i = 0; i < 16; i++) { await run(0.3, i > 12); await frames(1) }
    const now = await men()
    say('called back behind the gate the garrison recovers', now > was + 20, `${was} -> ${now.toFixed(0)}`)
    // (the ring comes and goes with the page's own seconds)
    await frames(45)
    await view([0.5, 5.5, 20], [2.5, 1.2, 33])
    for (let i = 0; i < 6; i++) { await run(0.05); await frames(1) }
    await shot('1-gate')
    await view([1.5, 2.6, 36.5], [8.5, 1.2, 31])
    await run(0.03)
    await frames(1)
    await shot('2-tent')
    await page.evaluate(() => { window.__bastions.cityView(null); window.__bastions.cityWarp?.(4, 24) })
    await run(0.1)
    await frames(2)
    await shot('3-hud')
    await page.evaluate(() => window.__bastions.cityDefend(false))
    await page.waitForTimeout(300)
    say('nothing is left of it', (await page.evaluate(() => window.__bastions.cityRaid())) === null)
  }
})().catch((e) => { console.error(e); process.exit(1) })

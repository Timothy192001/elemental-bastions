// The wagons in the built game: do they come behind the waves, do blows break them, is the enemy slowed, are the supplies
// taken, does a shader have to be made in the middle of a fight, is any button added, is anything left. PASS / FAIL.
// env: ROOT (dist), SIZE (844x390; 390x844), WHERE (attacker; defender; raid), OWN / FOE (tide / flame), OUT=<folder>
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(process.cwd(), env.ROOT || 'dist')
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
const where = env.WHERE || 'defender'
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
  // (three.js, when a raid is left while its shaders are still being compiled: so without this feature too)
  page.on('pageerror', (e) => { if (!/reading 'isReady'/.test(e.message)) errors.push(e.message) })
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text()) || /siege-supply-wagons/.test(m.text())) errors.push(m.text().slice(0, 300)) })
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
    await page.screenshot({ path: path.join(env.OUT, `${where}-${n}-${width}x${height}.jpg`), type: 'jpeg', quality: 86 })
  }
  const gold = () => page.evaluate(() => window.__bastions.baseInfo().profile.wallet.gold)
  await (where === 'raid' ? raid() : siege())
  say('no button for them', (await page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => /wagon|suppl/i.test(b.className + b.textContent) && b.getClientRects().length).length)) === 0)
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
    const info = () => page.evaluate(() => window.__bastions.siegeInfo().followers.find((f) => f.id === 'siege-supply-wagons'))
    const until = async (what, step, most) => { let v = await info(); for (let i = 0; i < most && !what(v); i++) { await run(step); v = await info() } return v }
    const view = (e, dx, dy, dz) => page.evaluate(([x, z, a, b, c]) => { const w = window.__bastions, y = w.groundHere?.(x, z) ?? 0, g = typeof y === 'number' ? y : 0; w.pinCamera([x + a, g + b, z + c], [x, g + 1.9, z]) }, [e.x, e.z, dx, dy, dz])
    const cost = () => page.evaluate(() => { const b = window.__bastions; b.filmLook(true); b.frameCost(2); const c = b.frameCost(4); const p = b.programList(); b.filmLook(false); return { calls: c.calls, triangles: c.triangles, programs: p } })
    const blow = (damage) => page.evaluate((d) => { const m = window.__bastions.siegeMatch(); return m.strikeAt(m.o.player, 350000, d, 0, 0, 0) }, damage)
    const buttons = () => page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.offsetParent).length)
    await frames(4)
    const count = await buttons()
    const before = await cost()
    let v = await info()
    say('none with the first wave', v.wagons.length === 0)
    v = await until((q) => q.wagons.length > 0, 1, 25)
    say('one trails it', v.wagons.length === 1 && v.side !== where, JSON.stringify(v.wagons))
    await run(where === 'attacker' ? 5 : 3)
    let [w] = (await info()).wagons
    const s = where === 'attacker' ? -1 : 1
    await view(w, 5.4 * s, 2.7, 5.2 * s)
    await frames(3)
    await shot('1-rolling')
    await view(w, 7 * s, 3.2, -5 * s)
    await frames(3)
    await shot('2-behind')
    v = await until((q) => q.wagons[0].state !== 'rolling', 1, 45)
    say('it comes to a stand', v.wagons[0].state === 'standing', JSON.stringify(v.wagons[0]))
    ;[w] = v.wagons
    // from where the hero sees it
    await page.evaluate(([x, z]) => { window.__bastions.pinCamera(null); window.__bastions.warp(x, z) }, [w.x - 4, w.z - 7])
    await run(0.1)
    say('a blow wounds it', await blow(80))
    await view(w, 5, 2.7, -6)
    await frames(3)
    await shot('3-wounded')
    await blow(9000)
    await run(0.35)
    v = await info()
    say('and it breaks', v.wagons[0].state === 'down' && v.broken === 1 && v.drops.length === 1, `short ${v.short} s`)
    const line = await page.evaluate(() => document.body.innerText.match(/Supply wagon destroyed[^\n]*/)?.[0] ?? null)
    say('the announcer says so', !!line, line)
    await frames(3)
    await shot('4-broken')
    await run(1.2)
    await frames(3)
    await shot('5-supplies')
    const purse = await gold()
    await page.evaluate(([x, z]) => window.__bastions.warp(x + 1.8, z), [w.x, w.z])
    await run(0.4)
    v = await info()
    // (a siege begun by a hook is nobody's: it pays nothing, as the practice siege does)
    say('the hero takes the supplies', v.taken === 1 && v.drops.length === 0 && v.loot === 'Supplies taken' && (await gold()) === purse, v.loot)
    await frames(3)
    await shot('6-taken')
    await page.evaluate(() => window.__bastions.pinCamera(null))
    await run(0.1)
    await frames(3)
    await shot('7-hud')
    const after = await cost()
    const old = [...before.programs]
    const made = after.programs.filter((p) => { const i = old.indexOf(p); if (i >= 0) old.splice(i, 1); return i < 0 })
    say('no shader of theirs is made in the fight', !made.some((p) => /supply-/.test(String(p))), `${made.length} made in all; ${before.calls} -> ${after.calls} draw calls`)
    say('no button is added', (await buttons()) <= count)
    await page.evaluate(() => window.__bastions.pauseAction('quit'))
    await frames(8)
    say('nothing is left of it', (await page.evaluate(() => window.__bastions.siegeInfo())) === null)
  }

  async function raid() {
    await page.evaluate((f) => { window.__bastions.openCity(f, { quality: 'low' }) }, own)
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
    await page.evaluate(() => window.__bastions.cityDefend(true))
    await page.waitForFunction(() => window.__bastions.cityRaid()?.group.getObjectByName('supply-wagons'), null, { polling: 100 })
    await page.evaluate(() => window.__bastions.cityHold(true))
    if (await page.isVisible('.ebwp-go').catch(() => false)) await page.evaluate(() => document.querySelector('.ebwp-go').click())
    const run = (s, draw = true) => page.evaluate(([s, d]) => { if (s > 0.06) window.__bastions.cityRun(s - 0.02, false); window.__bastions.cityRun(0.02, d) }, [s, draw])
    const mine = () => page.evaluate(() => { const r = window.__bastions.cityRaid().raid.raiders.find((r) => r.id >= 920000); return r ? { x: r.x, z: r.z, hp: r.hp } : null })
    const drawn = () => page.evaluate(() => Object.fromEntries(window.__bastions.cityRaid().group.getObjectByName('supply-wagons').children.map((o) => [o.name, o.count])))
    const keep = () => page.evaluate(() => { const { raid } = window.__bastions.cityRaid(); for (const r of raid.raiders) if (r.hp > 0) { if (r.id < 800000 && r.z < 62) r.z = 90; r.hp = Math.min(r.most, Math.max(r.hp, r.id >= 920000 ? 200 : 140)) } })
    const view = (from, to) => page.evaluate(([f, t]) => window.__bastions.cityView(f, t), [from, to])
    await run(0.3)
    say('none before the wave', !(await mine()))
    await page.evaluate(() => window.__bastions.cityRaid().raid.sound())
    for (let i = 0; i < 60 && !(await mine()); i++) { await run(0.25, false); await keep() }
    await run(0.1)
    say('one trails the first wave', !!(await mine()) && (await drawn())['supply-wheels'] === 4)
    for (let i = 0; i < 12; i++) { await run(0.5, false); await keep() }
    let w = await mine()
    await view([w.x + 5.5, 2.8, w.z - 5.5], [w.x, 1.9, w.z])
    await run(0.02)
    await shot('1-rolling')
    for (let i = 0; i < 50 && w && w.z > 76; i++) { await run(0.5, false); await keep(); w = await mine() }
    // (what is written faces the hero's own camera, not a pinned one: the hero looks that way)
    await page.evaluate(([x, z]) => { const b = window.__bastions; b.cityWarp(x, 60, 0, 0); b.cityView(null) }, [w.x])
    await run(0.4)
    await page.evaluate(() => { const { raid } = window.__bastions.cityRaid(); raid.hurt(raid.raiders.find((r) => r.id >= 920000).id, { damage: 70 }) })
    await run(0.1)
    await shot('2-hero')
    say('a health bar stands over it', (await drawn())['supply-bars'] === 2)
    await page.evaluate(() => { const { raid } = window.__bastions.cityRaid(); raid.hurt(raid.raiders.find((r) => r.id >= 920000).id, { damage: 1e5 }) })
    await run(0.5)
    const slowed = await page.evaluate(() => window.__bastions.cityRaid().raid.raiders.filter((r) => r.hp > 0 && r.id < 800000).map((r) => r.drag))
    say('broken, whoever marches is slowed', slowed.length > 0 && slowed.every((d) => d >= 0.4), JSON.stringify(slowed))
    await shot('3-broken')
    await keep()
    await run(1.5)
    await shot('4-supplies')
    say('the supplies lie there', (await drawn())['supply-crates'] === 1)
    const purse = await gold()
    for (let i = 0; i < 60 && (await page.evaluate(() => window.__bastions.cityRaid().raid.phase)) === 'wave'; i++) { await page.evaluate(() => { const { raid } = window.__bastions.cityRaid(); for (const r of raid.living) raid.hurt(r.id, { damage: 1e6 }) }); await run(0.25, false) }
    await run(0.6)
    const more = (await gold()) - purse
    say('the wave beaten, they are carried in', more === 20 && (await drawn())['supply-crates'] === 0, `+${more} gold`)
    await shot('5-paid')
    await page.evaluate(() => window.__bastions.cityView(null))
    await run(0.1)
    await shot('6-hud')
    await page.evaluate(() => window.__bastions.cityDefend(false))
    await page.waitForTimeout(300)
  }
})().catch((e) => { console.error(e); process.exit(1) })

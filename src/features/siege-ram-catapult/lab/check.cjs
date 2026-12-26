// The engines in the built game: do they come and work, is the ground marked, do blows and cannons bring them down, does a
// shader have to be made in the middle of a fight, is any button added, is anything left afterwards. PASS / FAIL.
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
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text()) || /siege-ram-catapult/.test(m.text())) errors.push(m.text().slice(0, 300)) })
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
    await page.screenshot({ path: path.join(env.OUT, `${where}-${foe}-${n}-${width}x${height}.jpg`), type: 'jpeg', quality: 86 })
  }
  // nothing on the page names them: they are met on the field
  const named = () => page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.getClientRects().length && /trebuchet|catapult|battering/i.test(b.className + b.textContent)).length)
  await (where === 'raid' ? raid() : siege())
  say('no button for them', (await named()) === 0)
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
    const info = () => page.evaluate(() => window.__bastions.siegeInfo().followers.find((f) => f.id === 'siege-ram-catapult'))
    const until = async (what, step, most) => { let v = await info(); for (let i = 0; i < most && !what(v); i++) { await run(step); v = await info() } return v }
    const view = (e, dx, dy, dz) => page.evaluate(([x, z, a, b, c]) => { const w = window.__bastions, y = w.groundHere?.(x, z) ?? 0, g = typeof y === 'number' ? y : 0; w.pinCamera([x + a, g + b, z + c], [x, g + 2, z]) }, [e.x, e.z, dx, dy, dz])
    const cost = () => page.evaluate(() => { const b = window.__bastions; b.filmLook(true); b.frameCost(2); const c = b.frameCost(4); const p = b.programList(); b.filmLook(false); return { calls: c.calls, triangles: c.triangles, programs: p } })
    const blow = (id, damage) => page.evaluate(([i, d]) => { const m = window.__bastions.siegeMatch(); return m.strikeAt(m.o.player, 340000 + i, d, 0, 0, 0) }, [id, damage])
    await frames(4)
    const count = await page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.offsetParent).length)
    let v = await until((q) => q.engines.some((e) => e.kind === 'ram'), 1, 12)
    say('a ram comes with the first wave', v.engines.some((e) => e.kind === 'ram' && e.side === 'attacker'), JSON.stringify(v.engines))
    const before = await cost()
    await run(4)
    v = await info()
    const ram = v.engines.findIndex((e) => e.kind === 'ram')
    await view(v.engines[ram], 6.5, 3.4, 7)
    await frames(3)
    await shot('1-ram')
    v = await until((q) => q.engines[ram].blows > 0 || q.engines[ram].hp <= 0, 1, 40)
    say('it batters the gate unless it is stopped', v.gate > 0 || v.engines[ram].hp <= 0, `gate -${(v.gate * 100).toFixed(1)}%, ram ${v.engines[ram].hp} hp`)
    await view(v.engines[ram], 7, 3, -3)
    await frames(3)
    await shot('2-gate')
    // (they throw 80 m: the hero comes that near)
    await page.evaluate(([w]) => { const b = window.__bastions; b.pinCamera(null); b.warp(8, w === 'attacker' ? -84 : -55) }, [where])
    v = await until((q) => q.shots.some((s) => s.state === 'told' && s.told > 0.3), 0.4, 60)
    const marked = v.shots.find((s) => s.state === 'told')
    say('the ground is marked before it is struck', !!marked, JSON.stringify(marked))
    const t = v.engines.filter((e) => e.kind === 'trebuchet' && e.state === 'working').sort((a, b) => b.thrown - a.thrown)[0]
    const look = where === 'attacker' ? -1 : 1
    if (t) { await view(t, 7.5, 3.6, look * 7); await frames(3); await shot('3-trebuchet') }
    await run(1.6)
    v = await info()
    const air = v.shots.find((s) => s.state === 'air') || marked
    if (air) console.log('from its ring', JSON.stringify(air))
    if (air) { await view(air, 4, 7, look * -11); await frames(3); await shot('4-ring') }
    await page.evaluate(() => window.__bastions.pinCamera(null))
    await run(0.1)
    await frames(3)
    await shot('5-hud')
    const after = await cost()
    const old = [...before.programs]
    const made = after.programs.filter((p) => { const i = old.indexOf(p); if (i >= 0) old.splice(i, 1); return i < 0 })
    say('no shader of theirs is made in the fight', !made.some((p) => /siege-(timber|shot|mark)/.test(String(p))), `${made.length} made in all; ${before.calls} -> ${after.calls} draw calls`)
    v = await info()
    const mine = v.engines.findIndex((e) => e.side !== where && (e.state === 'working' || e.state === 'rolling'))
    if (mine >= 0) {
      const hit = await blow(mine, 100)
      const now = (await info()).engines[mine]
      say('a blow wounds it', hit && now.hp < v.engines[mine].hp, `${v.engines[mine].hp} -> ${now.hp}`)
      await blow(mine, 9000)
      await run(0.8)
      v = await info()
      say('and it breaks', v.engines[mine].state === 'down')
      await view(v.engines[mine], 6, 3.4, look * 7)
      await frames(3)
      await shot('6-broken')
      await run(6)
      say('and is gone', (await info()).engines[mine].state === 'gone')
    } else say('an enemy engine stands', false)
    await page.evaluate(() => window.__bastions.pinCamera(null))
    say('no button is added', (await page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.offsetParent).length)) <= count)
    await page.evaluate(() => window.__bastions.pauseAction('quit'))
    await frames(8)
    say('nothing is left of it', (await page.evaluate(() => window.__bastions.siegeInfo())) === null)
  }

  async function raid() {
    await page.evaluate((f) => { window.__bastions.openCity(f, { quality: 'low' }) }, own)
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
    await page.evaluate(() => window.__bastions.cityDefend(true))
    await page.waitForFunction(() => window.__bastions.cityRaid()?.group.getObjectByName('siege-engines'), null, { polling: 100 })
    await page.evaluate(() => window.__bastions.cityHold(true))
    if (await page.isVisible('.ebwp-go').catch(() => false)) await page.evaluate(() => document.querySelector('.ebwp-go').click())
    const run = (s, draw = true) => page.evaluate(([s, d]) => { if (s > 0.06) window.__bastions.cityRun(s - 0.02, false); window.__bastions.cityRun(0.02, d) }, [s, draw])
    const sweep = () => page.evaluate(() => { const { raid } = window.__bastions.cityRaid(); for (const r of raid.living) if (r.id < 800000 && r.z < 60) raid.hurt(r.id, { damage: 1e5 }) })
    const all = () => page.evaluate(() => { const { raid } = window.__bastions.cityRaid(); for (const r of raid.living) raid.hurt(r.id, { damage: 1e6 }) })
    const engine = () => page.evaluate(() => { const r = window.__bastions.cityRaid().raid.raiders.find((r) => r.id >= 910000); return r ? { x: r.x, z: r.z, hp: r.hp } : null })
    const drawn = () => page.evaluate(() => Object.fromEntries(window.__bastions.cityRaid().group.getObjectByName('siege-engines').children.map((o) => [o.name, o.count])))
    const view = (from, to) => page.evaluate(([f, t]) => window.__bastions.cityView(f, t), [from, to])
    const phase = () => page.evaluate(() => window.__bastions.cityRaid().raid.phase)
    await run(0.3)
    say('none before its wave', !(await engine()))
    await page.evaluate(() => window.__bastions.cityRaid().raid.sound())
    for (let i = 0; i < 80 && await phase() === 'wave' || i < 1; i++) { await run(0.25, false); await all() }
    await page.evaluate(() => window.__bastions.cityRaid().raid.sound())
    for (let i = 0; i < 40 && !(await engine()); i++) { await run(0.5, false); await sweep() }
    await run(0.1)
    say('one joins the second wave', !!(await engine()) && (await drawn())['trebuchet-frame'] === 1)
    const keep = () => page.evaluate(() => { const r = window.__bastions.cityRaid().raid.raiders.find((r) => r.id >= 910000); if (r) r.hp = 240 })
    let d = await drawn()
    for (let i = 0; i < 160 && !d['siege-rings']; i++) { await sweep(); await keep(); await run(0.25, i % 2 === 1); d = await drawn() }
    say('it marks the ground it will strike', d['siege-rings'] === 1, JSON.stringify(d))
    let e = await engine()
    if (!e) return
    await shot('1-walls')
    await view([e.x + 7, 3.6, e.z - 7.5], [e.x, 2.4, e.z])
    await run(0.02)
    await shot('2-trebuchet')
    await keep()
    await run(1.8)
    const mark = await page.evaluate(() => { const o = window.__bastions.cityRaid().group.getObjectByName('siege-rings'); return o.count ? [...o.instanceMatrix.array.slice(12, 15)] : null })
    if (mark) { await view([mark[0] + 3, mark[1] + 5, mark[2] - 9], mark); await run(0.02); await shot('3-ring') }
    await page.evaluate(() => { const { raid } = window.__bastions.cityRaid(); raid.hurt(910000, { damage: 1e5 }) })
    await run(0.9)
    e = await engine()
    if (e) { await view([e.x + 6, 3.4, e.z - 7], [e.x, 1.6, e.z]); await run(0.02); await shot('4-broken') }
    await page.evaluate(() => window.__bastions.cityView(null))
    for (let i = 0; i < 40 && await phase() === 'wave'; i++) { await all(); await run(0.25, false) }
    await run(8)
    say('broken, it is gone, and its wave beaten', !(await engine()) && await phase() !== 'wave', await phase())
    await page.evaluate(() => window.__bastions.cityDefend(false))
    await page.waitForTimeout(300)
  }
})().catch((e) => { console.error(e); process.exit(1) })

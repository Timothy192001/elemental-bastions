// The weak point in the built game (`npm run build` first): PASS / FAIL. It opens after a champion's slam, a blow of the
// player's is worth more then, no button is added, no program is made as it opens, nothing is left after.
// env: FIGHT=raid (siege), SIZE=844x390 (390x844), OWN (the player's faction: flame), FOE (siege only: stone),
//      OUT=<folder> for pictures, ROOT (dist)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
const fight = env.FIGHT || 'raid'
const own = env.OWN || 'flame'
const foe = env.FOE || 'stone'
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${fight} ${own} ${width}x${height}`, what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, serviceWorkers: 'block', isMobile: true, hasTouch: true })
  page.setDefaultTimeout(120000)
  const errors = []
  // (three.js, when a raid is left while its shaders are still being compiled: so without this feature too)
  page.on('pageerror', (e) => { if (!/reading 'isReady'/.test(e.message)) errors.push(e.message) })
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /boss-weakpoint/.test(m.text())) errors.push(m.text().slice(0, 400)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, own)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${fight}-${own}-${width}x${height}-${n}.png`) })
  }
  const buttons = () => page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => /weak|stagger/i.test(b.className + b.id + b.textContent)).length)
  if (fight === 'raid') {
    await page.evaluate((f) => { window.__bastions.openCity(f, { quality: 'low' }) }, own)
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
    await page.evaluate(() => window.__bastions.cityDefend(true))
    await page.waitForFunction(() => { const g = window.__bastions.cityRaid()?.group; return g?.getObjectByName('boss-weakpoint') && g.getObjectByName('champion-plate') }, null, { polling: 100 })
    say('made before the first wave', true)
    await page.evaluate(() => window.__bastions.cityHold(true))
    if (await page.isVisible('.ebwp-go').catch(() => false)) await page.evaluate(() => document.querySelector('.ebwp-go').click())
    const run = (s, draw = true) => page.evaluate(([s, d]) => window.__bastions.cityRun(s, d), [s, draw])
    /** Our glow, and the champion. `keep`: how many raiders stay up. */
    const now = () => page.evaluate(() => {
      const d = window.__bastions.cityRaid()
      const m = d.group.getObjectByName('boss-weakpoint')
      const r = d.raid.raiders.find((q) => q.id > 800000 && q.id < 800010)
      const u = m?.material.uniforms
      return { on: !!m?.parent.visible, show: u?.uShow.value ?? 0, left: u?.uLeft.value ?? 0, strain: u?.uStrain.value ?? 0, broken: u?.uBroken.value ?? 0, phase: d.raid.phase, c: r && { id: r.id, hp: r.hp, x: r.x, z: r.z, yaw: r.yaw } }
    })
    const sweep = (keep) => page.evaluate((keep) => { const { raid } = window.__bastions.cityRaid(); let n = 0; for (const r of raid.living) if (r.id < 800000 && n++ >= keep) raid.hurt(r.id, { damage: 1e5 }) }, keep)
    const wave = async () => { await page.evaluate(() => window.__bastions.cityRaid().raid.sound()); await run(0.1) }
    await run(0.1)
    await wave()
    for (let i = 0; i < 60 && (await now()).phase === 'wave'; i++) { await sweep(0); await run(0.25, false) }
    await wave()
    // (left to themselves, cannons and garrison may fell it before it has opened once)
    await page.evaluate(() => { const d = window.__bastions.cityRaid(), own = d.struck; d.struck = (b) => { if (b.source === 'player' || b.lab) own.call(d, b) } })
    await run(3.5, false)
    say('nothing is shown while the champion strides in', (await now()).show === 0)
    let v = null
    for (let i = 0; i < 500; i++) {
      await sweep(3)
      await run(0.1, false)
      v = await now()
      // (not one that the next blow breaks, enrages or fells: those have nothing added)
      if (v.show > 0.6 && v.left > 0.5 && !v.broken && v.strain < 0.4 && (v.c.hp > 740 || v.c.hp < 560)) break
    }
    say('it opens after a slam', v.show > 0.6 && !v.broken, JSON.stringify(v))
    const { c } = v
    const strike = (source) => page.evaluate(([id, source]) => {
      const d = window.__bastions.cityRaid()
      const r = d.raid.raiders.find((q) => q.id === id)
      const was = r.hp
      d.struck({ foe: id, damage: 40, source, lab: true, faction: 'flame', x: 0, z: 0, dirX: 0, dirZ: 0 })
      return was - r.hp
    }, [c.id, source])
    const [cannon, mine] = [await strike('cannon'), await strike('player')]
    say('the player\u2019s blow is worth more, a cannon\u2019s is not', Math.abs(cannon - 40) < 1e-6 && Math.abs(mine - 48) < 1e-6, `${cannon} ${mine}`)
    // as the player sees it from the field, and from the wall
    const see = async (name, from, to) => { await page.evaluate(([f, t]) => window.__bastions.cityView(f, t), [from, to]); await run(0.001); await shot(name) }
    // (from the open field: its back may be to the gate)
    const eye = [c.x + 6.5, 3.4, c.z + 6.5]
    await see('1-open', eye, [c.x, 1.8, c.z])
    // (off the ramparts, over the gate)
    await see('2-wall', [c.x - 9, 9, 46.5], [c.x, 1.6, c.z])
    await run(0.02)
    await see('3-struck', eye, [c.x, 1.8, c.z])
    // (within the nine seconds after it has mended its stance cannot break again: then the next opening)
    for (let i = 0; i < 500 && !(await now()).broken; i++) {
      v = await now()
      if (v.left > 0) await strike('player')
      else await sweep(3)
      await run(0.1, false)
      if (!(await now()).c) break
    }
    say('its stance breaks', (await now()).broken === 1)
    await see('4-broken', eye, [c.x, 1.8, c.z])
    say('no button is added', (await buttons()) === 0)
    await page.evaluate(() => window.__bastions.cityDefend(false))
    await page.waitForTimeout(300)
  } else {
    await page.evaluate(([a, b]) => void window.__bastions.startSiege('attacker', a, b, {}), [own, foe])
    await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 250 })
    await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 300 })
    const run = (s) => page.evaluate((n) => { const b = window.__bastions; b.filmLook(true); b.advanceSim(n); b.filmLook(false) }, s)
    const info = () => page.evaluate(() => window.__bastions.siegeInfo()?.followers.find((f) => f.id === 'siege-champions'))
    const cost = () => page.evaluate(() => { const b = window.__bastions; b.filmLook(true); const c = b.frameCost(3); const p = b.programList(); b.filmLook(false); return { calls: c.calls, programs: p } })
    const frames = (n) => page.evaluate((k) => new Promise((done) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : done()); f() }), n)
    await run(30)
    let v = await info()
    for (let i = 0; i < 60 && !v?.now; i++) { await run(1); v = await info() }
    for (let i = 0; i < 10 && v.now?.state === 'enter'; i++) { await run(0.5); v = await info() }
    const beside = (d) => page.evaluate((m) => { const w = window.__bastions, f = w.siegeInfo().followers.find((q) => q.id === 'siege-champions').now; if (f) w.warp(f.x, f.z + m); w.setHealth(1) }, d)
    const before = await cost()
    for (let i = 0; i < 300 && v.now?.state !== 'recover'; i++) {
      if (i % 6 === 0) await beside(-6)
      await run(0.1)
      v = await info()
    }
    await run(0.35)
    v = await info()
    say('it stands open after a strike', v.now?.state === 'recover', JSON.stringify(v.now))
    const after = await cost()
    const old = [...before.programs]
    const made = after.programs.filter((p) => { const i = old.indexOf(p); if (i >= 0) old.splice(i, 1); return i < 0 })
    say('its two programs were made before, and none as it opens', !made.length && after.programs.filter((p) => /boss-(weakpoint|stagger)/.test(String(p))).length === 2, made.map((p) => String(p).slice(0, 160)).join(' | '))
    const { x, z } = v.now
    await page.evaluate(([x, z]) => { const b = window.__bastions; b.filmLook(true); const y = b.groundHere(x, z).h; b.pinCamera([x + 1.5, y + 3.4, z - 9], [x, y + 1.8, z]); b.filmLook(false) }, [x, z])
    await frames(2)
    await shot('1-open')
    say('no button is added', (await buttons()) === 0)
    await page.evaluate(() => window.__bastions.pauseAction('quit'))
    await frames(2)
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 5).join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

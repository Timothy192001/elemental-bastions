// Soldiers who answer a blow, in the built game: a strip of one who is killed by a hard blow, one who is only struck, and
// blows inside the walls. PASS / FAIL, and pictures. env: ROOT (dist; an older build to compare with), SIZE (844x390;
// 390x844), EL / FOE, FROM=front / back / left / right (where the blow comes from), OUT=<folder>. `npm run build` first.
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(process.cwd(), env.ROOT || 'dist')
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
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
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(([q, el]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ faction: el }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
  }, [env.Q || 'medium', env.EL || 'flame'])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 300 })
  await page.evaluate(([a, b]) => void window.__bastions.startSiege('attacker', a, b, {}), [env.EL || 'flame', env.FOE || 'stone'])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 250 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 300 })
  // (stepped and drawn by hand from here: headless Chromium may not run its frames)
  await page.evaluate(() => window.__bastions.filmLook(true))
  await page.addStyleTag({ content: '#hud, #touch { visibility: hidden } #hud *, #touch * { visibility: hidden !important }' })
  const step = (s) => page.evaluate((n) => window.__bastions.playOut(n, 1 / 60), s)
  const draw = () => page.evaluate(() => { const b = window.__bastions; return b.frameCost(1, false, b.filmClock()) })
  const save = async (n) => {
    await draw()
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${n}.jpg`), type: 'jpeg', quality: 88 })
  }
  await step(1)
  const programs = await page.evaluate(() => window.__bastions.programList())
  // one of the garrison's who stands by himself, struck by hand; the camera stands across the way of the blow
  const strike = (damage, knock, from, skip) => page.evaluate(([dmg, kn, side, n]) => {
    const b = window.__bastions
    const m = b.siegeMatch()
    // (whom the hero can strike: somebody in the gate or on the wall is a figure too)
    const near = (f) => m.heroTargets('attacker').find((q) => !q.thing && Math.hypot(q.x - f.x, q.z - f.z) < 0.02)
    const men = m.figures().filter((f) => f.side === 'defender' && f.key > 0 && f.alive && f.lift < 0.5 && near(f))
    const room = (f) => Math.min(...men.map((q) => (q === f ? 9 : Math.hypot(q.x - f.x, q.z - f.z))))
    const f = [...men].sort((p, q) => room(q) - room(p))[n]
    const a = f.yaw + { front: 0, back: Math.PI, left: Math.PI / 2, right: -Math.PI / 2 }[side]
    const { id } = near(f)
    const y = b.groundHere(f.x, f.z).h
    const go = [f.x - Math.sin(a) * 1.3, f.z - Math.cos(a) * 1.3]
    b.pinCamera([go[0] + Math.cos(a) * 5, y + 1.7, go[1] - Math.sin(a) * 5], [go[0], y + 0.8, go[1]])
    window.__one = f
    window.__blow = () => m.strikeAt('attacker', id, dmg, kn, f.x + Math.sin(a) * 2, f.z + Math.cos(a) * 2)
    return { stage: m.stage, x: f.x, z: f.z, yaw: f.yaw }
  }, [damage, knock, from, skip])
  const strip = async (name, damage, knock, from, skip, times) => {
    const at = await strike(damage, knock, from, skip)
    await save(`${name}-0`)
    const met = await page.evaluate(() => window.__blow())
    let was = 0
    for (let i = 0; i < times.length; i++) {
      await step(times[i] - was)
      was = times[i]
      await save(`${name}-${i + 1}`)
    }
    const end = await page.evaluate(() => ({ x: window.__one.x, z: window.__one.z, alive: window.__one.alive }))
    const went = Math.hypot(end.x - at.x, end.z - at.z)
    console.log(name, JSON.stringify({ stage: at.stage, met, alive: end.alive, went: +went.toFixed(2) }))
    return { met, went, alive: end.alive }
  }
  const side = env.FROM || 'front'
  const killed = await strip('killed', 1e4, 13, side, 0, [0.07, 0.17, 0.3, 0.5, 0.8, 1.3])
  say('a hard blow kills and carries them', killed.met && !killed.alive && killed.went > 1)
  const hit = await strip('struck', 26, 4, side, 1, [0.05, 0.1, 0.2, 0.35, 0.6])
  say('a lighter one leaves them standing', hit.met && hit.alive)
  // in through the wall, the quick way: whatever stands there is taken down
  const stage = await page.evaluate(() => {
    const b = window.__bastions
    const m = b.siegeMatch()
    for (let i = 0; i < 80 && m.stage !== 'inner' && !m.result; i++) {
      for (const t of m.heroTargets('attacker')) if (t.id >= 110000 && t.id < 120000) m.strikeAt('attacker', t.id, 1e5, 0, t.x, t.z - 2)
      b.playOut(0.5, 1 / 30)
    }
    return m.stage
  })
  if (stage === 'inner') {
    const men = () => page.evaluate(() => window.__bastions.siegeMatch().figures().filter((f) => f.side === 'defender' && f.key > 0 && f.alive).length)
    for (let i = 0; i < 20 && (await men()) < 4; i++) await step(1)
    if (await men()) {
      const inner = await strip('inside', 1e4, 13, side, 0, [0.07, 0.17, 0.3, 0.5, 0.8])
      say('inside, the one who is struck is the one who falls', inner.met && !inner.alive, `${inner.went.toFixed(2)} m`)
    } else say('somebody of the garrison is inside', false)
  } else say('through the wall', false, stage)
  const now = await page.evaluate(() => window.__bastions.programList())
  console.log('programs', programs.length, '->', now.length)
  say('no errors', errors.length === 0, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

// The marks in the built game: a trebuchet's shot from the first mark to the blow, then a place inside the base as it is taken.
// PASS / FAIL, and pictures. env: ROOT (dist; an older build to compare with), SIZE (844x390; 390x844), SIDE (attacker), EL / FOE,
// QUALITY, OUT=<folder>. `npm run build` first. About a minute and a half, most of it loading without a graphics card.
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(process.cwd(), env.ROOT || 'dist')
const old = !!env.ROOT
const side = env.SIDE || 'attacker'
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
  // (small until there is something to look at: drawn without a graphics card, loading takes half as long)
  const page = await browser.newPage({ viewport: { width: 240, height: 120 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (/siege-strike-marks/.test(m.text()) || (m.type() === 'error' && !/Failed to load resource/.test(m.text()))) errors.push(m.text().slice(0, 400)) })
  const [own, foe] = [env.EL || 'flame', env.FOE || 'stone']
  await page.addInitScript(([el, quality]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ faction: el }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality }))
  }, [own, env.QUALITY || 'medium'])
  const t0 = Date.now()
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.evaluate(([s, a, b]) => void window.__bastions.startSiege(s, a, b, {}), side === 'attacker' ? [side, own, foe] : [side, foe, own])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
  console.log('in the siege after', ((Date.now() - t0) / 1000).toFixed(0), 's')
  await page.setViewportSize({ width, height })
  await page.evaluate(() => window.__bastions.filmLook(true))
  const step = (s) => page.evaluate((n) => { const b = window.__bastions; b.setHealth(1); b.playOut(n, 1 / 60) }, s)
  const programs = () => page.evaluate(() => window.__bastions.programList().map(String))
  const draw = async (name) => {
    const c = await page.evaluate(() => { const b = window.__bastions; return b.frameCost(1, false, b.filmClock()).calls })
    if (env.OUT) {
      fs.mkdirSync(env.OUT, { recursive: true })
      await page.screenshot({ path: path.join(env.OUT, `${side}-${name}-${width}x${height}.jpg`), type: 'jpeg', quality: 88 })
    }
    return c
  }
  const shots = () => page.evaluate(() => window.__bastions.siegeInfo().followers.find((f) => f.id === 'siege-ram-catapult').shots.filter((s) => s.state !== 'idle'))
  await draw('0-start')
  const first = await programs()
  // the hero stands where they throw to
  await page.evaluate((s) => window.__bastions.warp(0, s === 'attacker' ? -84 : -55), side)
  let now = []
  for (let i = 0; i < 90 && !now.some((s) => s.state === 'told'); i++) { await step(0.4); now = await shots() }
  say('a shot is told on the ground', now.length > 0, JSON.stringify(now[0]))
  for (const [name, wait] of [['1-told', 0.5], ['2-near', 1.5], ['3-falls', 1.05]]) {
    await step(wait)
    await draw(name)
  }
  await step(0.7)
  await draw('4-struck')
  // then the wall falls, and a place is taken
  await page.evaluate((s) => { if (s === 'attacker') window.__bastions.siegeMatch().command({ command: 'attack-wall' }) }, side)
  let inner = null
  for (let i = 0; i < 60 && !inner; i++) {
    await step(3)
    inner = await page.evaluate(() => {
      const m = window.__bastions.siegeMatch()
      if (!m.inner || m.phase !== 'stage2_inner_citadel') return null
      const z = m.inner.zones.find((q) => q.id === 'plaza')
      z.progress = 0.4
      return { x: -z.x, z: -z.z }
    })
  }
  say('the siege comes inside', !!inner)
  if (inner) {
    await page.evaluate((p) => { const y = window.__bastions.groundHere(p.x, p.z).h; window.__bastions.pinCamera([p.x + 1, y + 4.6, p.z - 8], [p.x, y, p.z]) }, inner)
    await step(1 / 60)
    await draw('5-place')
    await page.evaluate(() => window.__bastions.pinCamera(null))
  }
  if (!old) {
    const more = (await programs()).filter((p) => !first.includes(p))
    say('no program of these is made in the fight', !more.some((p) => /siege-strike-mark/.test(p)), `${more.length} made in all`)
    say('and theirs was made behind the loading screen', first.some((p) => /siege-strike-mark/.test(p)))
  }
  say('no errors', errors.length === 0, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  console.log('done after', ((Date.now() - t0) / 1000).toFixed(0), 's')
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

// usage: node tools/shots/chaos.cjs [seconds] [element] -- Chaos Siege on Mars Hill (Tim, 11 Dec): serves dist/ itself,
// starts a match, runs it with advanceSim and prints chaosInfo() every 10 s of game time plus the sim ms it took.
// SHOT=dir saves pictures (the lines before the clash, the melee on the hill, the fallen); TOUCH=1 a phone.
const { chromium } = require('playwright')
const http = require('http'), fs = require('fs'), path = require('path')
const secs = Number(process.argv[2] || 60)
const element = process.argv[3] || 'earth'
const root = path.join(__dirname, '../../dist')
const OUT = process.env.SHOT
const PORT = Number(process.env.PORT || 47433)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg' }
const server = http.createServer((req, res) => {
  let file = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (file.endsWith('/')) file += 'index.html'
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end() }
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' })
  res.end(fs.readFileSync(file))
})
;(async () => {
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r))
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const touch = !!process.env.TOUCH
  const p = await b.newPage(touch ? { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 720 } })
  const errors = []
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text()) })
  await p.addInitScript(() => {
    try {
      localStorage.setItem('eb_controls_hide', '1')
      localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium', damageNumbers: false }))
      localStorage.setItem('eb_match', JSON.stringify({ map: 'mars-hill', mode: 'chaos' }))
    } catch {}
  })
  await p.goto(`http://127.0.0.1:${PORT}/`, { timeout: 180000 })
  await p.waitForFunction(() => window.__bastions && !document.getElementById('menu').hidden, null, { timeout: 180000 })
  await p.evaluate(() => document.querySelector('#modes .choice[data-mode="chaos"]').click())
  if (OUT) await p.screenshot({ path: path.join(OUT, 'chaos-0-modes.png') })
  await p.evaluate((el) => document.querySelector(`#choices .choice[data-faction="${el}"]`).click(), element)
  const rows = await p.evaluate(() => [...document.querySelectorAll('.ebq-row')].filter((r) => r.offsetParent).map((r) => r.dataset.row + ': ' + [...r.querySelectorAll('.ebq-opt')].map((o) => (o.classList.contains('on') ? '*' : '') + o.textContent).join(' | ')))
  console.log(rows.join('\n'))
  if (OUT) await p.screenshot({ path: path.join(OUT, 'chaos-1-setup.png') })
  await p.waitForFunction(() => window.__bastions.warmed(), null, { timeout: 600000, polling: 1000 })
  await p.evaluate(() => document.querySelector('.ebq-start').click())
  await p.waitForFunction(() => window.__bastions.snapshot().state !== 'menu', null, { timeout: 600000, polling: 1000 })
  await p.evaluate(() => window.__bastions.skipIntro())
  const info = () => p.evaluate(() => {
    const h = window.__bastions
    const s = h.snapshot()
    return { ...h.chaosInfo(), player: s.player && { hp: Math.round(s.player.hp), alive: s.player.alive } }
  })
  const shot = async (name, from, to) => {
    if (!OUT) return
    await p.evaluate(([f, t]) => window.__bastions.pinCamera(f, t), [from, to])
    await p.evaluate(() => window.__bastions.advanceSim(0.02))
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    await p.waitForTimeout(400)
    await p.screenshot({ path: path.join(OUT, name + '.png') })
    await p.evaluate(() => window.__bastions.pinCamera(null))
  }
  console.log('t=0', JSON.stringify(await info()))
  await shot('chaos-2-lines', [70, 22, -150], [0, 2, -170])
  for (let t = 10; t <= secs; t += 10) {
    await p.evaluate(() => window.__bastions.setHealth(1))
    const t0 = Date.now()
    await p.evaluate(() => window.__bastions.advanceSim(10))
    const got = await info()
    const per = got.per
    delete got.per
    console.log(`t=${t}`, Date.now() - t0, 'ms', JSON.stringify(got))
    if (process.env.PER) for (const [id, v] of Object.entries(per)) console.log('   ', id, JSON.stringify(v))
    if (t === 30) await shot('chaos-3-clash', [50, 40, -90], [0, 11, -10])
    if (await p.evaluate(() => window.__bastions.snapshot().state !== 'play')) break
  }
  // close to where most bodies lie (the hill is ~11 m high)
  const at = await p.evaluate(() => window.__bastions.chaosInfo().thick)
  await shot('chaos-4-melee', [at.x + 20, 26, at.z - 20], [at.x, 11, at.z])
  await shot('chaos-5-fallen', [at.x + 6, 17, at.z - 6], [at.x, 11, at.z])
  await shot('chaos-6-high', [0, 110, -150], [0, 0, 0])
  console.log('errors', JSON.stringify(errors.slice(0, 10)))
  await b.close()
  server.close()
})().catch((e) => { console.error(e); process.exit(1) })

// A hero who falls defending their base, with the enemy inside, in the built game (`npm run build` first), on a phone: PASS / FAIL,
// about a minute, most of it the game loading. env: OWN=stone, FOE=tide, SIZE=844x390, FALLS=3, OUT=<folder> for pictures,
// ROOT=dist (BEFORE=1: a build without the feature, only measured)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'stone', FOE = 'tide', SIZE = '844x390', FALLS = '3', OUT, ROOT = 'dist', BEFORE } = process.env
const root = path.resolve(__dirname, '../../../..', ROOT)
const [width, height] = SIZE.split('x').map(Number)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const ok = (what, good, more = '') => { if (!good && !BEFORE) bad++; console.log(BEFORE ? '     ' : good ? 'PASS ' : 'FAIL ', what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a small picture while nobody looks: the software renderer is slow)
  const small = { width: 211, height: 98 }
  const page = await browser.newPage({ viewport: small, isMobile: true, hasTouch: true, deviceScaleFactor: 1, serviceWorkers: 'block' })
  page.setDefaultTimeout(110000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript((own) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: own, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
  }, OWN)
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([a, b]) => void window.__bastions.startSiege('defender', a, b), [OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
  await B(() => {
    window.__bastions.filmLook(true)
    window.said = []
    new MutationObserver((l) => l.forEach((m) => m.addedNodes.forEach((n) => m.target.id === 'ebf-call' && window.said.push(n.textContent)))).observe(document.getElementById('hud'), { childList: true, subtree: true })
  })
  // the wall is held by nobody but the garrison; the hero is kept alive until the enemy is in
  const inside = await B(() => {
    const b = window.__bastions
    for (let i = 0; i < 400 && b.siegeMatch().stage !== 'inner' && !b.siegeMatch().result; i++) { b.setHealth(1); b.advanceSim(1) }
    for (let i = 0; i < 20; i++) { b.setHealth(1); b.advanceSim(1) }
    return b.siegeMatch().stage
  })
  ok('the enemy is inside', inside === 'inner', inside)
  for (let k = 0; k < Number(FALLS) && !(await B(() => window.__bastions.siegeMatch().result)); k++) {
    const r = await B(() => {
      const b = window.__bastions
      b.warp(2, 10)
      for (let i = 0; i < 20 && b.snapshot().player.hp > 0; i++) { b.setHealth(0.02); b.hurtPlayer(500, 2); b.advanceSim(0.05) }
      window.said.length = 0
      let near = null
      for (let i = 0; i < 160 && b.snapshot().player.hp <= 0; i++) b.advanceSim(0.05)
      const m = b.siegeMatch()
      const p = b.snapshot().player
      const d = (l) => l.map((t) => Math.hypot(t.x - p.x, t.z - p.z)).sort((a, c) => a - c)
      const foes = d(m.heroTargets('defender').filter((t) => !t.thing).map((t) => ({ x: t.x, z: t.z })))
      near = { x: +p.x.toFixed(1), z: +p.z.toFixed(1), foe: +(foes[0] ?? 99).toFixed(1), crowd: foes.filter((v) => v < 8).length, guards: +(d(m.inner.units.filter((u) => u.side === 'defender' && u.soldiers).map((u) => ({ x: -u.x, z: -u.z })))[0] ?? 99).toFixed(1) }
      return near
    })
    await page.setViewportSize({ width, height })
    // the page is written only in the game's own frames: a few of them before each look at it
    // (whoever has just got up blinks: wait for a frame in which they are there)
    await B(() => new Promise((done) => {
      const b = window.__bastions
      const p = b.snapshot().player
      const shown = () => b.debug().scene.children.some((o) => o.type === 'Group' && o.visible && Math.hypot(o.position.x - p.x, o.position.z - p.z) < 0.05)
      b.filmLook(false)
      let n = 0
      const f = () => (++n < 5 || (n < 20 && !shown()) ? requestAnimationFrame(f) : done())
      f()
    }))
    const words = await B(() => ({ said: window.said.filter((t) => t.startsWith('Back ')), box: document.getElementById('ebf-call')?.getBoundingClientRect().toJSON() }))
    if (OUT) { fs.mkdirSync(OUT, { recursive: true }); await page.screenshot({ path: path.join(OUT, `${OWN}-${SIZE}-${k + 1}.jpg`), type: 'jpeg', quality: 88 }) }
    await B(() => window.__bastions.filmLook(true))
    await page.setViewportSize(small)
    ok(`fall ${k + 1}: nobody near`, r.foe >= 10 || (words.said.at(-1) === 'Back inside your walls.' && r.foe >= 4), JSON.stringify(r))
    ok(`fall ${k + 1}: it is said where`, words.said.length >= 1 && words.box.left >= 0 && words.box.right <= width, `"${words.said}"`)
    await B(() => { const b = window.__bastions; for (let i = 0; i < 6; i++) { b.setHealth(1); b.advanceSim(1) } })
  }
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })

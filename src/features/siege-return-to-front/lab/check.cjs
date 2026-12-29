// A hero who falls while attacking a base, in the built game (`npm run build` first), on a phone: PASS / FAIL, about a minute,
// most of it the game loading. env: OWN=tide, FOE=flame, SIDE=attacker|defender, SIZE=844x390, OUT=<folder> for pictures,
// ROOT=dist (BEFORE=1: a build without the feature, only measured)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'tide', FOE = 'flame', SIDE = 'attacker', SIZE = '844x390', OUT, ROOT = 'dist', BEFORE } = process.env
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
  const page = await browser.newPage({ viewport: { width: 211, height: 98 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, serviceWorkers: 'block' })
  page.setDefaultTimeout(90000)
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
  await B(([s, a, b]) => void window.__bastions.startSiege(s, a, b), [SIDE, OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
  await B(() => window.__bastions.filmLook(true))
  // (a captain's own call may take a line's place a moment later: every line is kept)
  await B(() => {
    window.said = []
    new MutationObserver((l) => l.forEach((m) => m.addedNodes.forEach((n) => m.target.id === 'ebf-call' && window.said.push(n.textContent)))).observe(document.getElementById('hud'), { childList: true, subtree: true })
  })
  const said = (what) => B((w) => window.said.filter((t) => t.startsWith(w)), what)
  // the page is written only in the game's own frames: a few of them before each look at it
  const look = async (name) => {
    await page.setViewportSize({ width, height })
    await B(() => new Promise((done) => { const b = window.__bastions; b.filmLook(false); let n = 3; const f = () => (n-- > 0 ? requestAnimationFrame(f) : done()); f() }))
    const v = await B(() => {
      const e = document.getElementById('ebf-call')
      const r = e?.getBoundingClientRect()
      return { inside: !r || (r.left >= 0 && r.right <= innerWidth) }
    })
    if (OUT) { fs.mkdirSync(OUT, { recursive: true }); await page.screenshot({ path: path.join(OUT, `${name}-${SIZE}.jpg`), type: 'jpeg', quality: 88 }) }
    await B(() => window.__bastions.filmLook(true))
    await page.setViewportSize({ width: 211, height: 98 })
    return v
  }
  /** the hero, and the middle of the foremost of their squads */
  const where = () => B((side) => {
    const b = window.__bastions
    const m = b.siegeMatch()
    const p = b.snapshot().player
    const q = [...m.bands.values()].filter((s) => s.q.side === side && s.q.members.length).map((s) => s.proxy).sort((s, t) => t.z - s.z)[0]
    return { x: p.x, z: p.z, hp: p.hp, squad: { x: q.x, z: q.z }, away: Math.hypot(q.x - p.x, q.z - p.z) }
  }, SIDE === 'attacker' ? 'attack' : 'defend')
  if (SIDE === 'attacker') {
    await B(() => { const b = window.__bastions; b.siegeMatch().command({ command: 'attack-wall' }); b.advanceSim(40) })
    await B(() => {
      const b = window.__bastions
      const q = [...b.siegeMatch().bands.values()].filter((s) => s.q.side === 'attack' && s.q.members.length).map((s) => s.proxy).sort((s, t) => t.z - s.z)[0]
      b.warp(q.x + 2, q.z - 1)
    })
  }
  const fell = await where()
  await B(() => { const b = window.__bastions; for (let i = 0; i < 20 && b.snapshot().player.hp > 0; i++) { b.setHealth(0.02); b.hurtPlayer(500, 2); b.advanceSim(0.05) } b.advanceSim(0.9) })
  const down = await look('down')
  const words = await said('You fell')
  ok('it is said that the hero fell', words.length === 1 && down.inside, `"${words}"`)
  await B(() => { const b = window.__bastions; for (let i = 0; i < 160 && b.snapshot().player.hp <= 0; i++) b.advanceSim(0.05) })
  const back = await where()
  ok('back on their feet', back.hp > 0, `fell at ${fell.x.toFixed(0)}, ${fell.z.toFixed(0)}; back at ${back.x.toFixed(0)}, ${back.z.toFixed(0)}`)
  const up = await look('back')
  const place = await said('Back ')
  ok('it is said where', place.length === 1 && up.inside, `"${place}"`)
  if (SIDE === 'attacker') {
    ok('near the squad', back.away < 50, `${back.away.toFixed(0)} m from the foremost squad`)
    // at a sprint until the squad is reached
    const s = await B(() => {
      const b = window.__bastions
      let t = 0
      for (; t < 60; t += 0.1) {
        const p = b.snapshot().player
        const q = [...b.siegeMatch().bands.values()].filter((s) => s.q.side === 'attack' && s.q.members.length).map((s) => s.proxy).sort((s, u) => u.z - s.z)[0]
        if (!q || Math.hypot(q.x - p.x, q.z - p.z) < 9) break
        b.setHealth(1)
        b.hold({ forward: 1, sprint: true, yaw: Math.atan2(q.x - p.x, q.z - p.z) })
        b.advanceSim(0.1)
      }
      b.hold({ forward: 0, sprint: false })
      return t
    })
    console.log(`      at a sprint they are with the squad again after ${s >= 60 ? 'more than 60' : s.toFixed(1)} s`)
  }
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })

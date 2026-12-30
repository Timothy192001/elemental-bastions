// Stone's blows in the built game (`npm run build` first): PASS / FAIL, about a minute, most of it the game loading.
//   node src/features/resolve-conflicts-698-699-711/lab/rubble-check.cjs
// env: OWN=earth FOE=water, SIZE=844x390 (or 390x844), ROOT=dist (an older build shows what it was, and fails the first line),
// OUT=<folder> for the page as it is played and a close look
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'earth', FOE = 'water', SIZE = '844x390', OUT, ROOT = 'dist', NAME = 'now' } = process.env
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
const ok = (what, good, more = '') => { if (!good) bad++; console.log(good ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 96, height: 96 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(120000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'stone', resources: { gold: 250, essence: 50 } }))
  })
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([el, foe]) => void window.__bastions.startMode(el, { mode: 'duel', map: 'sanctuary', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 3, standoff: false } }), [OWN, FOE])
  await page.waitForFunction(() => ['intro', 'play'].includes(window.__bastions.state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(async () => {
    const H = window.__bastions
    window.__frame = () => new Promise((r) => requestAnimationFrame(r))
    for (let i = 0; i < 400; i++) {
      if (H.snapshot().state === 'play' && !H.flow().countdown && H.duelInfo().phase === 'fight') break
      H.skipIntro()
      H.advanceSim(0.2)
      await window.__frame()
    }
    window.__bits = () => { let m = null; H.debug().scene.traverse((o) => { if (o.name === 'combat-hit-debris') m = o }); return m }
    // strikes until a blow has landed and its pieces are on their way; true if one did
    window.__strike = async (after) => {
      H.stillFoes(600, true)
      H.duelHeal()
      H.warp(4, -4)
      H.warpFoe(4, -2.2)
      for (let i = 0; i < 30; i++) { H.hold({}); H.playOut(1 / 30 - 1e-5, 1 / 30); if (i % 10 === 9) await window.__frame() }
      const { hp } = H.duelInfo().foe
      let hit = -1
      for (let i = 0; i < 120; i++) {
        H.hold({ attack: i % 18 < 3 })
        H.playOut(1 / 60 - 1e-5, 1 / 60)
        if (i % 3 === 2) await window.__frame()
        if (hit < 0 && H.duelInfo().foe.hp < hp - 2) hit = i
        if (hit >= 0 && i >= hit + after) break
      }
      H.hold({})
      return hit >= 0
    }
  })
  const before = await B(() => window.__bastions.debug().renderer.info.programs.length)
  const flew = await B(async () => {
    let most = 0
    let hits = 0
    for (let n = 0; n < 2; n++) {
      if (await window.__strike(6)) hits++
      most = Math.max(most, window.__bits()?.count ?? 0)
    }
    const m = window.__bits()
    return { hits, most, broken: !!m && m.material.vertexShader.includes('ebBroken') && m.geometry.getAttribute('position').count === 240 }
  })
  ok('the stones are broken rock', flew.broken)
  ok('pieces fly off a blow', flew.hits > 0 && flew.most > 0, `${flew.hits} of 2 landed, at most ${flew.most} pieces`)
  const made = await B(() => window.__bastions.debug().renderer.info.programs.filter((p) => p.name === 'combat-hit-debris').length)
  ok('one shader for them', made === 1, `${made} (all programs: ${before} before the first blow, ${await B(() => window.__bastions.debug().renderer.info.programs.length)} after)`)
  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    // (fought small, for a software renderer takes a second a frame at full size)
    await B(() => window.__strike(3))
    await page.setViewportSize({ width, height })
    await page.screenshot({ path: path.join(OUT, `${NAME}-page-${SIZE}.jpg`), type: 'jpeg', quality: 90 })
    await page.setViewportSize({ width: 96, height: 96 })
    await B(() => window.__strike(9))
    await page.setViewportSize({ width: 640, height: 400 })
    const near = await B(async () => {
      const H = window.__bastions
      H.filmLook(true)
      const o = H.duelInfo().player
      H.pinCamera([o.x - 2.1, 1.5, o.z + 1], [o.x, 1.15, o.z + 1])
      H.frameCost(1, false, H.filmClock())
      return [...document.querySelectorAll('canvas')].sort((x, y) => y.width * y.height - x.width * x.height)[0].toDataURL('image/jpeg', 0.92)
    })
    fs.writeFileSync(path.join(OUT, `${NAME}-near.jpg`), Buffer.from(near.split(',')[1], 'base64'))
  }
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })

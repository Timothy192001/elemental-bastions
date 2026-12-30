// What Gale's wind lifts, in the built game (npm run build first): PASS / FAIL, about a minute, most of it the game loading.
// A Duel against Gale: waits for gusts and counts what flies in the game's own particles.
//   OUT=<folder> node src/features/gale-lifted-ground/lab/check.cjs
// env: AT=4,-4 (where they fight), SIZE=844x390 (the picture of the page), ROOT=dist (a build from before shows what it was)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { AT = '4,-4', SIZE = '844x390', ROOT = 'dist', OUT } = process.env
const [width, height] = SIZE.split('x').map(Number)
const root = path.resolve(__dirname, '../../../..', ROOT)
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
  // (small while it loads and runs: drawing in software is what takes the time)
  const page = await browser.newPage({ viewport: { width: 96, height: 96 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(110000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'tide', resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene that is made: that is how the particles are found)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    /** what is in the air: chips of rock painted green, all chips, leaves and blades (fx.ts TILE 5 and 6) */
    window.__flying = () => {
      const n = { green: 0, chips: 0, leaves: 0 }
      for (const s of scenes) s.traverseVisible((o) => {
        const { aMisc, aColor, aAlpha } = (o.isPoints && o.geometry.attributes) || {}
        if (!aMisc || !aColor || !aAlpha) return
        for (let i = 0; i < aMisc.count; i++) {
          if (aAlpha.getX(i) <= 0.01) continue
          const [r, g, b] = [aColor.getX(i), aColor.getY(i), aColor.getZ(i)]
          if (aMisc.getX(i) === 6) n.leaves++
          else if (aMisc.getX(i) === 5) { n.chips++; if (g > r * 1.05 && g > b * 1.3) n.green++ }
        }
      })
      return n
    }
  })
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.evaluate(() => void window.__bastions.startMode('water', { mode: 'duel', map: 'sanctuary', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe: 'air', rounds: 3, standoff: false } }))
  await page.waitForFunction(() => ['intro', 'play'].includes(window.__bastions.state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.evaluate(async () => {
    const H = window.__bastions
    for (let i = 0; i < 60; i++) {
      H.skipIntro()
      if (H.snapshot().state === 'play' && !H.flow().countdown && H.duelInfo().phase === 'fight') break
      H.advanceSim(0.2)
      await new Promise((r) => requestAnimationFrame(r))
    }
    H.filmLook(true)
  })
  /** fights on until Gale throws up a handful, and counts what is in the air just after */
  const gust = () => page.evaluate(([x, z]) => {
    const H = window.__bastions
    H.hold({})
    H.warp(x, z)
    H.warpFoe(x + 3, z)
    let was = H.airInfo().bits
    for (let i = 0; i < 1200; i++) {
      if (i % 60 === 0) { H.duelHeal(); H.healFoes() }
      H.playOut(1 / 60 - 1e-5, 1 / 60)
      const now = H.airInfo().bits
      if (now - was >= 8) {
        H.playOut(0.1, 1 / 60)
        const { foe, player } = H.duelInfo()
        return { bits: now - was, ...window.__flying(), foe, player }
      }
      was = now
    }
    return null
  }, AT.split(',').map(Number))
  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    await page.setViewportSize({ width: 360, height: 300 })
    await page.waitForTimeout(300)
  }
  const seen = []
  for (let k = 0; k < 2; k++) {
    const got = await gust()
    if (!got) break
    seen.push(got)
    if (!OUT || k) continue
    // six looks at the ground between the two, from the side
    const strip = await page.evaluate(({ foe, player }) => {
      const H = window.__bastions
      const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0]
      const sheet = document.createElement('canvas')
      sheet.width = 300 * 6
      sheet.height = 250
      const g = sheet.getContext('2d')
      const [x, z] = [(foe.x + player.x) / 2, (foe.z + player.z) / 2]
      const y = H.groundHere(x, z).h
      const l = Math.hypot(player.x - foe.x, player.z - foe.z) || 1
      const s = player.z > foe.z ? -1 : 1
      const [ox, oz] = [(s * (player.z - foe.z)) / l, (-s * (player.x - foe.x)) / l]
      for (let i = 0; i < 6; i++) {
        H.pinCamera([x + ox * 3.4, y + 1.9, z + oz * 3.4], [x, y + 0.3, z])
        H.frameCost(1, false, H.filmClock())
        g.drawImage(c, 300 * i, 0, 298, 250)
        H.playOut(0.1, 1 / 60)
      }
      H.pinCamera(null)
      return sheet.toDataURL('image/jpeg', 0.92)
    }, got)
    fs.writeFileSync(path.join(OUT, 'strip.jpg'), Buffer.from(strip.split(',')[1], 'base64'))
  }
  const said = seen.map((s) => `${s.bits} thrown: ${s.green} green chips, ${s.chips} chips, ${s.leaves} leaves and blades`).join(' | ')
  say('Gale threw something up', seen.length === 2, said)
  say('no chip of rock is painted green', seen.every((s) => s.green === 0))
  if (OUT) {
    await page.setViewportSize({ width, height })
    await page.evaluate(() => window.__bastions.filmLook(false))
    await gust()
    await page.evaluate(async () => {
      window.__bastions.freezeSim(true)
      for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r))
    })
    await page.screenshot({ path: path.join(OUT, `page-${SIZE}.jpg`), type: 'jpeg', quality: 88 })
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })

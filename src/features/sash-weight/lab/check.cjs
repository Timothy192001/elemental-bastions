// How the hero's sash hangs in the built game (npm run build first): PASS / FAIL, a minute and a half.
//   OUT=<folder> node src/features/sash-weight/lab/check.cjs
// env: SIDE=water|fire|earth|air, WHERE=duel|city, SIZE=844x390, ROOT=dist (a build from before shows what it was), OUT (a strip of
//      each move, and the page)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { SIDE = 'water', WHERE = 'duel', SIZE = '844x390', ROOT = 'dist', OUT } = process.env
const [width, height] = SIZE.split('x').map(Number)
const root = path.resolve(__dirname, '../../../..', ROOT)
const city = WHERE === 'city'
const name = `${WHERE}-${SIDE}-${SIZE}`
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${name}: ${what}`, more) }
const save = (n, url) => fs.writeFileSync(path.join(OUT, `${name}-${n}.jpg`), Buffer.from(url.split(',')[1], 'base64'))
;(async () => {
  if (OUT) fs.mkdirSync(OUT, { recursive: true })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (small while it is measured: drawing in software is what takes the time)
  const page = await browser.newPage({ viewport: { width: 240, height: 300 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(110000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load/.test(m.text())) || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene that is made: that is how the drawn sash is found)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    /** the long tail's corners: 18 rows of 9 */
    window.tail = () => { for (const s of scenes) { const c = s.getObjectByName('hero-waist-sash'); if (c) return c.geometry.attributes.position.array } }
    /** degrees its tip hangs below level */
    window.below = () => { const p = window.tail(), a = 4 * 3, b = (17 * 9 + 4) * 3; return (Math.atan2(p[a + 1] - p[b + 1], Math.hypot(p[b] - p[a], p[b + 2] - p[a + 2])) * 180) / Math.PI }
  }, { earth: 'stone', water: 'tide', fire: 'flame', air: 'gale' }[SIDE])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 100 })
  const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length
  const got = {}
  if (city) {
    await page.evaluate((f) => void window.__bastions.openCity(f, { quality: 'low' }), { earth: 'stone', water: 'tide', fire: 'flame', air: 'gale' }[SIDE])
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
    await page.evaluate(() => { window.__bastions.cityHold(true); window.__bastions.cityRun(0.5, true) })
    for (const [n, keys, wait] of [['stand', [], 1], ['walk', ['KeyW'], 0.8], ['sprint', ['KeyW', 'ShiftLeft'], 0.8]]) {
      for (const k of keys) await page.keyboard.down(k)
      got[n] = mean(await page.evaluate((wait) => {
        const H = window.__bastions, l = []
        // (the sash moves as the picture is drawn, a tenth of a second at most in each)
        for (let i = 0; i < wait * 10; i++) H.cityRun(0.1, true)
        for (let i = 0; i < 6; i++) { H.cityRun(1 / 15, true); l.push(window.below()) }
        return l
      }, wait))
      if (OUT) {
        await page.setViewportSize({ width, height })
        await page.evaluate(() => { for (let i = 0; i < 2; i++) window.__bastions.cityRun(1 / 15, true) })
        await page.screenshot({ path: path.join(OUT, `${name}-${n}.jpg`), type: 'jpeg', quality: 88 })
        await page.setViewportSize({ width: 240, height: 300 })
      }
      for (const k of keys) await page.keyboard.up(k)
    }
  } else {
    await page.evaluate(([el, foe]) => void window.__bastions.startMode(el, { mode: 'duel', map: 'sanctuary', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 3, standoff: false, dojo: null } }), [SIDE, SIDE === 'earth' ? 'fire' : 'earth'])
    await page.waitForFunction(() => window.__bastions.duelInfo().active && !window.__bastions.loadInfo().up, null, { polling: 100 })
    await page.evaluate(async () => {
      const H = window.__bastions
      for (let i = 0; i < 60; i++) {
        if (H.snapshot().state === 'play' && !H.flow().countdown && H.duelInfo().phase === 'fight') break
        H.skipIntro()
        H.advanceSim(0.2)
        await new Promise((r) => requestAnimationFrame(r))
      }
      H.filmLook(true)
      H.stillFoes(999, true)
    })
    for (const [n, hold, angle] of [['stand', {}, 2.4], ['back', { forward: -1 }, 2.2], ['side', { strafe: 1 }, 0.4], ['sprint', { forward: 1, sprint: true }, 2.2]]) {
      const r = await page.evaluate(([hold, angle, film]) => {
        const H = window.__bastions, l = []
        const c = [...document.querySelectorAll('canvas')].sort((x, y) => y.width * y.height - x.width * x.height)[0]
        H.pinCamera(null)
        H.warp(0, -8)
        H.warpFoe(0, hold.sprint ? 30 : 6)
        H.duelHeal()
        const go = (n, s = 0.1) => { for (let i = 0; i < n; i++) { H.playOut(s, 1 / 60); H.frameCost(1, false, H.filmClock()) } }
        H.hold({ yaw: 0 })
        go(5)
        H.hold({ yaw: 0, ...hold })
        go(8)
        const strip = document.createElement('canvas')
        strip.width = 240 * 6
        strip.height = 300
        const g = strip.getContext('2d')
        for (let i = 0; i < 6; i++) {
          if (film) {
            const p = H.snapshot().player
            H.pinCamera([p.x + Math.sin(angle) * 2.3, 1.1, p.z + Math.cos(angle) * 2.3], [p.x, 0.85, p.z])
          }
          go(1, 0.05)
          l.push(window.below())
          const k = Math.max(240 / c.width, 300 / c.height)
          g.drawImage(c, (c.width - 240 / k) / 2, (c.height - 300 / k) / 2, 240 / k, 300 / k, i * 240, 0, 238, 300)
        }
        H.pinCamera(null)
        go(1)
        return { l, strip: strip.toDataURL('image/jpeg', 0.9) }
      }, [hold, angle, !!OUT])
      got[n] = mean(r.l)
      if (OUT) {
        save(n, r.strip)
        if (n === 'side') {
          await page.setViewportSize({ width, height })
          await page.evaluate(() => { const H = window.__bastions; for (let i = 0; i < 2; i++) { H.playOut(0.05, 1 / 60); H.frameCost(1, false, H.filmClock()) } })
          await page.screenshot({ path: path.join(OUT, `${name}-page.jpg`), type: 'jpeg', quality: 88 })
          await page.setViewportSize({ width: 240, height: 300 })
        }
      }
    }
  }
  const told = Object.entries(got).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', ')
  console.log(`${name}: degrees below level: ${told}`)
  say('standing, it hangs', got.stand > 65, got.stand.toFixed(0))
  if (city) say('at a walk it hangs, a little behind', got.walk > 50, got.walk.toFixed(0))
  // (the faster the hero, the higher: backing off, Gale's tip is 24 below level and Stone's 31; before, Gale's was 10 and Tide's 12)
  else say('backing off and stepping aside it trails low', got.back > 20 && got.side > 20, `${got.back.toFixed(0)}, ${got.side.toFixed(0)}`)
  say('at a sprint it streams, and is no board', got.sprint > 10 && got.sprint < 50, got.sprint.toFixed(0))
  say('no error', !errors.length, [...new Set(errors)].slice(0, 3).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', name, e.message.slice(0, 500)); process.exit(1) })

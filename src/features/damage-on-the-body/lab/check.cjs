// Damage numbers stay over their fighter, in the built game (npm run build first): PASS / FAIL, about a minute, most of it the
// game loading. A duel: the hero is struck as they sprint across the picture, then the opponent is struck and thrown.
//   node src/features/damage-on-the-body/lab/check.cjs
// env: OWN=air FOE=fire, SIZE=844x390 (or 390x844), OUT=<folder> for a picture of each (the page as it is 0.4 s after
//      the blow), ROOT=dist (a build from before shows what it was)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'air', FOE = 'fire', SIZE = '844x390', OUT, ROOT = 'dist' } = process.env
const [width, height] = SIZE.split('x').map(Number)
const root = path.resolve(__dirname, '../../../..', ROOT)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg' }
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
  const page = await browser.newPage({ viewport: { width: 96, height: 96 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(100000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(() => {
    // (a match goes full screen, and such a page cannot be given another size)
    Element.prototype.requestFullscreen = () => Promise.reject(new Error('not in a check'))
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
  })
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.evaluate(([el, foe]) => void window.__bastions.startMode(el, { mode: 'duel', map: 'sanctuary', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 3, standoff: false } }), [OWN, FOE])
  await page.waitForFunction(() => ['intro', 'play'].includes(window.__bastions.state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.setViewportSize({ width, height })
  await page.evaluate(async () => {
    const H = window.__bastions
    const frame = () => new Promise((r) => requestAnimationFrame(r))
    // (nothing is drawn while it is measured: a frame then takes no time)
    const { post, camera } = H.debug()
    const draw = post.render
    const V = camera.position.constructor
    post.render = () => {}
    for (let i = 0; i < 60; i++) {
      H.skipIntro()
      if (H.snapshot().state === 'play' && !H.flow().countdown && H.duelInfo().phase === 'fight') break
      H.advanceSim(0.2)
      await frame()
    }
    for (let i = 0; i < 40; i++) await frame()
    H.stillFoes(600, true)
    const numbers = () => [...document.querySelectorAll('.ebc-num')].filter((e) => +e.style.opacity > 0.05 && !e.style.transform.includes('-9999'))
    /** the numbers' furthest way from the middle of their fighter, across the picture (px), frame by frame until they are gone */
    window.__watch = async (who, blow, seconds) => {
      for (let i = 0; i < 200 && numbers().length; i++) await frame()
      blow()
      let most = 0
      let frames = 0
      const t = performance.now()
      while (performance.now() - t < seconds * 1000) {
        await frame()
        const p = H.duelInfo()[who]
        camera.updateMatrixWorld()
        const v = new V(p.x, 1.8, p.z).project(camera)
        for (const e of numbers()) {
          frames++
          most = Math.max(most, v.z > 1 ? innerWidth : Math.abs(parseFloat(e.style.transform.slice(12)) - (v.x * 0.5 + 0.5) * innerWidth))
        }
      }
      return { most: Math.round(most), frames }
    }
    window.__run = async () => {
      H.duelHeal()
      H.lockOn(false)
      H.warp(-9, -3)
      H.warpFoe(3, 9)
      H.hold({ yaw: 0, strafe: 0 })
      for (let i = 0; i < 30; i++) await frame()
      H.hold({ yaw: 0, strafe: -1, forward: 0.3, sprint: true })
      for (let i = 0; i < 45; i++) await frame()
    }
    window.__near = async () => {
      H.duelHeal()
      H.hold({ yaw: 0 })
      H.warp(0, -3)
      H.warpFoe(1, 0.5)
      for (let i = 0; i < 40; i++) await frame()
    }
    window.__still = async () => {
      H.freezeSim(true)
      const kept = numbers().map((e) => [e, e.style.cssText])
      post.render = draw
      await frame()
      for (const [e, css] of kept) e.style.cssText = css
    }
    window.__go = () => { post.render = () => {}; H.freezeSim(false) }
  })
  const near = 45
  for (const [name, what] of [['me', 'the hero, struck in a sprint'], ['foe', 'the opponent, struck and thrown aside']]) {
    const got = await page.evaluate(async ([name, wait]) => {
      const H = window.__bastions
      await (name === 'me' ? window.__run() : window.__near())
      const id = H.duelInfo().foe.id
      const blow = name === 'me' ? () => H.hurtPlayer(12, 0) : () => { H.labStrike(id, 'air', false, 14); H.knockFoe(12, 3) }
      return window.__watch(name === 'me' ? 'player' : 'foe', blow, wait)
    }, [name, OUT ? 0.4 : 1])
    say(`${what}: the number stays over them`, got.frames > 5 && got.most < near, `at most ${got.most} px off, ${got.frames} looks`)
    if (!OUT) continue
    fs.mkdirSync(OUT, { recursive: true })
    await page.evaluate(() => window.__still())
    await page.screenshot({ path: path.join(OUT, `${name}-${SIZE}.jpg`), type: 'jpeg', quality: 90 })
    await page.evaluate(() => window.__go())
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })

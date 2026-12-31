// The marks for where a blow came from, in the built game (npm run build first): PASS / FAIL, about a minute, most of it the
// game loading. In a duel the hero is struck from six sides, then the camera turns while the mark is up.
//   node src/features/hurt-direction/lab/check.cjs
// env: OWN=fire FOE=earth, SIZE=844x390 (or 390x844), OUT=<folder> for pictures of the page and no measuring, ROOT=dist (a build from before
//      shows what it was)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'fire', FOE = 'earth', SIZE = '844x390', OUT, ROOT = 'dist' } = process.env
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
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
  })
  const t0 = Date.now()
  const at = (what) => process.env.TIMES && console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s: ${what}`)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  at('loaded')
  await page.evaluate(([el, foe]) => void window.__bastions.startMode(el, { mode: 'duel', map: 'sanctuary', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 3, standoff: false } }), [OWN, FOE])
  await page.waitForFunction(() => ['intro', 'play'].includes(window.__bastions.state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
  at('duel built')
  await page.evaluate(async () => {
    const H = window.__bastions
    // (nothing is measured in the picture itself: without drawing it a frame takes no time)
    const { post } = H.debug()
    const draw = post.render
    window.__draw = (on) => { post.render = on ? draw : () => {} }
    window.__draw(false)
    for (let i = 0; i < 60; i++) {
      H.skipIntro()
      if (H.snapshot().state === 'play' && !H.flow().countdown && H.duelInfo().phase === 'fight') break
      H.advanceSim(0.2)
      await new Promise((r) => requestAnimationFrame(r))
    }
    const frame = () => new Promise((r) => requestAnimationFrame(r))
    // (a fight opens with a swing of the camera that is laid over the picture last of all: nobody strikes in it)
    for (let i = 0; i < 60; i++) await frame()
    /** which way the strongest mark on the page points, degrees clockwise from up; null: none */
    const mark = () => {
      let best = 0.05
      let to = null
      for (const e of document.querySelectorAll('.ebhm-mark, .ebh-arc')) {
        const s = getComputedStyle(e)
        const o = +s.opacity
        if (!e.getClientRects().length && s.width !== '0px' || s.visibility === 'hidden' || o <= best) continue
        const m = /rotate\((-?[\d.]+)deg/.exec(e.style.transform)
        if (m) { best = o; to = +m[1] }
      }
      return to
    }
    /** which way the camera looks (nothing is drawn, so its matrix has to be asked for) */
    const heading = () => {
      const { camera } = H.debug()
      camera.updateMatrixWorld()
      const e = camera.matrixWorld.elements
      return Math.atan2(-e[8], -e[10])
    }
    /** which way the attacker is from the hero in the picture (`x`, `z`: from the hero to them) */
    const real = (x, z) => {
      const c = Math.cos(heading())
      const s = Math.sin(heading())
      return (Math.atan2(-x * c + z * s, x * s + z * c) * 180) / Math.PI
    }
    const off = (a, b) => Math.abs((((a - b) % 360) + 540) % 360 - 180)
    /** struck from `deg` as the picture shows it (0: ahead, 90: from the right) */
    window.__hit = (deg, damage) => {
      const p = H.duelInfo().player
      const a = heading() - (deg * Math.PI) / 180
      const x = 2.2 * Math.sin(a)
      const z = 2.2 * Math.cos(a)
      H.warpFoe(p.x + x, p.z + z)
      H.duelHeal()
      H.hurtPlayer(damage, 0)
      return [x, z]
    }
    window.__ready = async () => {
      H.stillFoes(600, true)
      H.lockOn(false)
      H.warp(6, -4)
      H.warpFoe(6, 5)
      H.hold({ yaw: 0 })
      H.freezeSim(false)
      H.playOut(1.2, 1 / 30)
      H.freezeSim(true)
      for (let i = 0; i < 200 && (i < 3 || mark() !== null); i++) await frame() // (the last mark goes out first)
    }
    window.__blow = async (deg, turn) => {
      await window.__ready()
      const [x, z] = window.__hit(deg, 6)
      await frame()
      await frame()
      const first = mark()
      const at = off(first ?? 999, real(x, z))
      H.hold({ yaw: H.camYaw() + turn })
      for (let i = 0; i < 4; i++) await frame()
      const then = mark()
      return { at: first === null ? 999 : at, turned: then === null ? 999 : off(then, real(x, z)) }
    }
  })
  at('in the duel')
  if (!OUT) {
    const got = []
    for (const [deg, turn] of [[0, 0.9], [60, -0.9], [120, 1.4], [180, -1.4], [240, 0.6], [300, -0.6]]) got.push(await page.evaluate(([d, t]) => window.__blow(d, t), [deg, turn]))
    for (const [what, k] of [['the mark points at who struck, from six sides', 'at'], ['and still does when the camera has turned', 'turned']]) {
      const list = got.map((g) => g[k])
      say(what, Math.max(...list) < 12, `degrees off: ${list.map((v) => v.toFixed(0)).join(', ')}`)
    }
  } else {
    // light blows from ahead and from the right, a heavy one from the left and behind
    fs.mkdirSync(OUT, { recursive: true })
    await page.setViewportSize({ width, height })
    await page.evaluate(async () => {
      await window.__ready()
      window.__hit(65, 6)
      window.__hit(235, 40)
      window.__hit(0, 6)
      await new Promise((r) => requestAnimationFrame(r))
      await new Promise((r) => requestAnimationFrame(r))
      window.__draw(true)
      await new Promise((r) => requestAnimationFrame(r))
      // (the marks as they are now, for as long as the picture takes)
      for (const e of document.querySelectorAll('.ebhm-mark, .ebh-arc')) if (+e.style.opacity > 0.05) e.style.setProperty('opacity', String(Math.max(0.6, +e.style.opacity)), 'important')
    })
    await page.screenshot({ path: path.join(OUT, `${OWN}-${SIZE}.jpg`), type: 'jpeg', quality: 90 })
  }
  console.log(`(${((Date.now() - t0) / 1000).toFixed(0)} s)`)
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })

// The faces of a decided fight in the built game (npm run build first): pictures of the face and of what the player sees.
// PASS / FAIL that it got there without an error; the faces are to be looked at. About a minute and a half, most of it the game loading.
//   EL=water END=lose OUT=<folder> node src/features/won-and-lost-faces/lab/check.cjs
// env: EL=fire|water|earth|air, END=lose|win, WHAT=duel|raid (the raid on the city), SIZE=844x390, OUT, ROOT=<folder> (dist; a
// build from before shows what it was). No more than two at once.
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { EL = 'water', END = 'lose', WHAT = 'duel', SIZE = '844x390', ROOT = 'dist', OUT } = process.env
const [width, height] = SIZE.split('x').map(Number)
const root = path.resolve(__dirname, '../../../..', ROOT)
const name = `${WHAT}-${EL}-${END}${SIZE === '844x390' ? '' : `-${SIZE}`}`
const faction = { fire: 'flame', water: 'tide', earth: 'stone', air: 'gale' }[EL]
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${name}:`, what, more) }
const save = (n, url) => OUT && fs.writeFileSync(path.join(OUT, `${name}-${n}.jpg`), Buffer.from(url.split(',')[1], 'base64'))
;(async () => {
  if (OUT) fs.mkdirSync(OUT, { recursive: true })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (small while it loads and runs: drawing in software is what takes the time)
  const page = await browser.newPage({ viewport: { width: 240, height: 240 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off|could not be moved/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((faction) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction, resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene that is made: that is how the drawn head is found)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    const frames = async (n) => { for (let i = 0; i < n; i++) await new Promise((r) => requestAnimationFrame(r)) }
    window.lab = {
      frames,
      /** Real frames until so many seconds of play have gone by. */
      async play(seconds) {
        for (let sum = 0, was = performance.now(); sum < seconds;) {
          await frames(1)
          const now = performance.now()
          sum += Math.min(0.1, (now - was) / 1000)
          was = now
        }
      },
      /** The head next to a place: where it is, and the way its body faces. */
      head(x, z) {
        let head = null
        for (const s of scenes) s.traverse((o) => {
          if (head || o.name !== 'Head') return
          for (let t = o; t; t = t.parent) if (!t.visible) return
          const e = o.matrixWorld.elements
          if (Math.hypot(e[12] - x, e[14] - z) < 1) head = o
        })
        let body = head
        while (!body.getObjectByName('ball_l')) body = body.parent
        const [h, b] = [head.matrixWorld.elements, body.matrixWorld.elements]
        return { x: h[12], y: h[13], z: h[14], yaw: Math.atan2(b[8], b[10]) }
      },
      /** What is on the screen now. */
      picture() {
        const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0]
        return c.toDataURL('image/jpeg', 0.92)
      },
    }
  }, faction)
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 100 })
  if (WHAT === 'raid') {
    await B((f) => void window.__bastions.openCity(f, { quality: 'low' }), faction)
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
    await B(() => window.__bastions.cityDefend(true))
    await page.waitForSelector('.ebwp-go')
    await B(() => document.querySelector('.ebwp-go').click())
    await page.waitForSelector('.ebwp', { state: 'detached' })
    await page.setViewportSize({ width, height })
    await B((e) => {
      const H = window.__bastions
      H.cityHold(true)
      H.cityRun(0.2, true)
      // (how a raid comes to its end is not looked at here)
      H.cityRaid().raid.phase = e === 'win' ? 'held' : 'lost'
      for (let i = 0; i < 120; i++) H.cityRun(1 / 30, false)
      H.cityRun(0.001, true)
    }, END)
    if (OUT) await page.screenshot({ path: path.join(OUT, `${name}-page.jpg`), type: 'jpeg', quality: 88 })
    say('the raid is over', await B(() => window.__bastions.cityRaid().raid.over))
  } else {
    await B(([el, foe]) => void window.__bastions.startMode(el, { mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 1, standoff: false, dojo: null } }), [EL, EL === 'earth' ? 'fire' : 'earth'])
    await page.waitForFunction(() => window.__bastions.duelInfo().active && !window.__bastions.loadInfo().up, null, { polling: 100 })
    await B(async () => {
      const H = window.__bastions
      for (let i = 0; i < 60; i++) {
        if (H.snapshot().state === 'play' && !H.flow().countdown && H.duelInfo().phase === 'fight') break
        H.skipIntro()
        H.advanceSim(0.2)
        await window.lab.frames(1)
      }
    })
    await page.setViewportSize({ width, height })
    await B(async (end) => {
      const H = window.__bastions
      H.freezeSim(false)
      await window.lab.play(0.5)
      // (the closing camera is left as it was found, so it is known where it was put last)
      const pin = H.pinCamera
      H.pinCamera = (...a) => { window.lab.pinned = JSON.parse(JSON.stringify(a)); pin(...a) }
      window.lab.pin = pin
      H.freezeSim(true)
      H.stillFoes(999, true)
      const f = H.duelInfo().foe
      H.warp(f.x + 1.5, f.z)
      H.playOut(0.3)
      for (let i = 0; i < 12 && H.duelInfo().phase === 'fight'; i++) {
        if (end === 'lose') H.hurtPlayer(9999, 4)
        else H.labStrike(H.duelInfo().foe.id, 'fire', false, 9999)
        H.playOut(0.05)
      }
    }, END)
    say('the duel is decided', await B((end) => window.__bastions.duelInfo().status === (end === 'win' ? 'won' : 'lost'), END))
    for (const [n, more] of END === 'lose' ? [['down', 2.5], ['up', 1.7]] : [['salute', 1.6], ['up', 2.4]]) {
      // (all in one go: a face is let go of when its body has not moved for two seconds, and would be the plain one)
      const got = await B(async (s) => {
        const H = window.__bastions
        H.freezeSim(false)
        await window.lab.play(s)
        H.freezeSim(true)
        const p = H.duelInfo().player
        const h = window.lab.head(p.x, p.z)
        const g = H.groundHere(h.x, h.z).h
        const a = h.yaw + 0.3
        // (a bowed head is looked at from below)
        const low = Math.max(0.12, h.y - g - (h.y - g < 0.95 ? 0.42 : -0.06))
        window.lab.pin([h.x + Math.sin(a) * 0.62, low, h.z + Math.cos(a) * 0.62], [h.x, h.y - g + 0.06, h.z])
        H.frameCost(1, false, H.filmClock())
        const url = window.lab.picture()
        window.lab.pin(...(window.lab.pinned ?? [null]))
        H.frameCost(1, false, H.filmClock())
        return { url, page: window.lab.picture(), faces: window.__faces?.slice(-3), n: window.__faces?.length }
      }, more)
      if (got.faces) console.log(n, got.n, JSON.stringify(got.faces))
      save(`${n}-face`, got.url)
      save(`${n}-view`, got.page)
      if (OUT && n === 'up') await page.screenshot({ path: path.join(OUT, `${name}-page.jpg`), type: 'jpeg', quality: 88 })
    }
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })

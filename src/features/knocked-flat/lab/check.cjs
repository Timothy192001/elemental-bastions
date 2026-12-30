// Knockdowns on the drawn bodies in the built game (`npm run build` first): PASS / FAIL, about a minute, most of it the game
// loading. You are floored twice and so is the foe of a duel, so that both ways up are seen; the bones are measured.
//   node src/features/knocked-flat/lab/check.cjs
// env: OWN=fire FOE=earth, SIZE=844x390 (or 390x844), OUT=<folder> for pictures, ROOT=dist (another build: the checks that
//   fail there are what has changed)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'fire', FOE = 'earth', SIZE = '844x390', OUT, ROOT = 'dist' } = process.env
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
const cm = (m) => `${(m * 100).toFixed(0)} cm`

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: OUT ? { width, height } : { width: 96, height: 96 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(120000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene that is made: that is how the drawn skeletons are found)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    /** the joints of whoever stands at (x, z), their height over the ground there */
    window.__joints = (x, z) => {
      let hips = null
      for (const s of scenes) s.traverse((o) => {
        if (hips || o.name !== 'pelvis') return
        o.updateWorldMatrix(true, false)
        const e = o.matrixWorld.elements
        if (Math.hypot(e[12] - x, e[14] - z) < 0.8) hips = o
      })
      if (!hips) return null
      const out = {}
      for (const n of ['pelvis', 'spine_03', 'Head', 'hand_r', 'foot_l', 'foot_r']) {
        const b = n === 'pelvis' ? hips : hips.getObjectByName(n)
        b.updateWorldMatrix(true, false)
        const e = b.matrixWorld.elements
        out[n] = [e[12] - x, e[13] - window.__bastions.groundHere(x, z).h, e[14] - z]
      }
      return out
    }
  })
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([el, foe]) => void window.__bastions.startMode(el, { mode: 'duel', map: 'sanctuary', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 3, standoff: false } }), [OWN, FOE])
  await page.waitForFunction(() => ['intro', 'play'].includes(window.__bastions.state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(async () => {
    const H = window.__bastions
    H.skipIntro()
    for (let i = 0; i < 60; i++) {
      if (H.snapshot().state === 'play' && !H.flow().countdown && H.duelInfo().phase === 'fight') break
      H.skipIntro()
      H.advanceSim(0.2)
      await new Promise((r) => requestAnimationFrame(r))
    }
    H.filmLook(true)
    /** floors one of the two once more, both of them well and in their stances before it */
    const knock = (who) => {
      H.stillFoes(600, true)
      H.hold({})
      H.duelHeal()
      H.warp(6, -6)
      H.warpFoe(6, -1)
      H.setHealth(1)
      H.playOut(2.6, 1 / 60)
      if (who === 'foe') H.labDown(H.duelInfo().foe.id)
      else H.hurtPlayer(9, 24)
    }
    /** ... and what their bones did: seconds since the blow, the back-roll or kip-up, the joints */
    window.__floor = (who) => {
      knock(who)
      const rows = []
      for (let i = 0; i < 132; i++) {
        const clip = H.playOut(1 / 60 - 1e-5, 1 / 60)[0][who === 'foe' ? 'foe' : 'me']
        const p = H.duelInfo()[who]
        rows.push({ t: H.unit(p.id).downT, clip, j: window.__joints(p.x, p.z) })
      }
      return rows
    }
    /** a film strip of it: seconds since the blow */
    window.__film = async (who, times, w) => {
      knock(who)
      const h = Math.round((w * innerHeight) / innerWidth)
      const c = document.createElement('canvas')
      c.width = w * times.length
      c.height = h
      const x = c.getContext('2d')
      let t = 0
      const at = (s) => { const p = H.duelInfo()[who]; H.pinCamera([p.x + 2.1, 0.95, p.z + s * 0.9], [p.x, 0.6, p.z - s * 0.15]) }
      for (const [i, to] of times.entries()) {
        H.playOut(to - t - 1e-5, 1 / 60)
        t = to
        at(who === 'foe' ? -1 : 1)
        H.frameCost(1, false, H.filmClock())
        const g = [...document.querySelectorAll('canvas')].find((k) => { const gl = k.getContext('webgl2'); return gl && !gl.isContextLost() && k.clientWidth >= innerWidth - 2 })
        x.drawImage(g, i * w, 0, w, h)
      }
      H.pinCamera(null)
      return c.toDataURL('image/jpeg', 0.92)
    }
  })
  const span = (rows, a, b) => rows.filter((r) => r.t >= a && r.t <= b && r.j)
  const seen = new Set()
  for (const who of ['player', 'foe', 'player', 'foe']) {
    const rows = await B((w) => window.__floor(w), who)
    const roll = rows.some((r) => /Knockback/.test(r.clip))
    const name = `${who === 'foe' ? FOE : OWN} (${who}), ${roll ? 'the hard way up' : 'a kip-up'}`
    seen.add(roll)
    const lying = span(rows, 0.5, 0.6)
    if (!lying.length) { ok(`${name}: floored`, false); continue }
    const high = (p) => Math.max(...lying.map((r) => r.j[p][1]))
    ok(`${name}: lies on their back`, high('pelvis') < 0.3 && high('spine_03') < 0.3 && high('Head') < 0.3, `hips ${cm(high('pelvis'))}, chest ${cm(high('spine_03'))}, head ${cm(high('Head'))}, boots ${cm(high('foot_l'))} high`)
    if (!roll) continue
    const up = span(rows, 0.85, 1.5)
    const head = Math.min(...up.map((r) => r.j.Head[1] - r.j.pelvis[1]))
    ok(`${name}: the head is never below the hips`, head > 0, cm(head))
    const hand = span(rows, 0.86, 1.06)
    const slid = Math.max(...hand.map((r) => Math.hypot(...r.j.hand_r.map((v, i) => v - hand[0].j.hand_r[i]))))
    ok(`${name}: the hand they lean on stays put`, slid < 0.04 && hand[0].j.hand_r[1] < 0.16, `${cm(slid)}, ${cm(hand[0].j.hand_r[1])} high`)
  }
  ok('both ways up were seen', seen.size === 2)
  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    for (const who of ['player', 'foe']) for (const n of [1, 2]) {
      const url = await B((w) => window.__film(w, [0.17, 0.33, 0.6, 0.95, 1.12, 1.3, 1.6], 420), who)
      fs.writeFileSync(path.join(OUT, `${who}-${n}-${SIZE}.jpg`), Buffer.from(url.split(',')[1], 'base64'))
    }
    // the player's own view, with the page over it
    await B(() => { window.__floor('foe'); const H = window.__bastions; H.playOut(2, 1 / 60); H.hurtPlayer(9, 24); H.playOut(0.95, 1 / 60); H.frameCost(1, false, H.filmClock()) })
    await page.screenshot({ path: path.join(OUT, `page-${SIZE}.jpg`), type: 'jpeg', quality: 88 })
  }
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })

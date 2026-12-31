// Skills thrown while running, in the built game (npm run build first): how far the boots of the drawn hero slide along
// the floor, and how low the hips are. PASS / FAIL, a minute or two, most of it the game loading.
//   node src/features/skill-keeps-stride/lab/check.cjs
// env: ROOT=<folder> (dist; with BEFORE=1 a build without the feature, which only prints), OWN=fire | water | earth | air,
//   SIZE=WxH (844x390), OUT=<folder> for pictures: a strip and the page as it is played
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OUT, BEFORE, OWN = 'fire', SIZE = '844x390', ROOT = 'dist' } = process.env
const root = path.resolve(__dirname, '../../../..', ROOT)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
// [one the legs walk under, one that plants the feet]
const [SKILL, HEAVY] = { fire: ['fire-ball', 'fire-wall'], water: ['water-jet', null], earth: ['slab-shot', 'stone-wall'], air: ['air-blade', 'air-wall'] }[OWN]
const FOE = OWN === 'water' ? 'earth' : 'water'
const [width, height] = SIZE.split('x').map(Number)
let bad = 0
const say = (what, ok, more = '') => {
  if (!ok && !BEFORE) bad++
  console.log(BEFORE ? 'WAS ' : ok ? 'PASS' : 'FAIL', `${OWN} ${SIZE}: ${what}`, more)
}

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 400, height: 400 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(110000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => (m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text()) ? errors.push(m.text().slice(0, 300)) : 0)
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene that is made: that is how the drawn skeleton is found)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    /** the balls of both feet of whoever stands at (x, z) */
    window.__feet = (x, z) => {
      let hips = null
      for (const s of scenes) s.traverse((o) => {
        if (hips || o.name !== 'pelvis') return
        for (let a = o; a; a = a.parent) if (!a.visible) return
        o.updateWorldMatrix(true, false)
        const e = o.matrixWorld.elements
        if (Math.hypot(e[12] - x, e[14] - z) < 0.6) hips = o
      })
      return hips && [hips.getObjectByName('ball_l'), hips.getObjectByName('ball_r')]
    }
    /** on their feet, far from a foe who stands (clear of the crystal in the middle, which would stop them dead) */
    window.__ready = async () => {
      const H = window.__bastions
      H.filmLook(false)
      H.hold({ yaw: 0 })
      for (let i = 0; i < 8; i++) await new Promise((r) => requestAnimationFrame(r))
      H.filmLook(true)
      H.stillFoes(999, true)
      H.duelHeal()
      H.warp(7, -15)
      H.warpFoe(7, 14)
      H.hold({ yaw: 0 })
      H.playOut(2.6, 1 / 60)
    }
    /** tick `i`: on their way, and at the 40th the skill. Says whether it has the body now. */
    window.__tick = (i, way, skill) => {
      const H = window.__bastions
      H.hold({ yaw: 0, ...{ sprint: { forward: 1, sprint: true }, run: { forward: 1 } }[way] })
      if (i === 40) H.trial2Press(skill)
      return String(H.playOut(1 / 60 - 1e-5, 1 / 60)[0]?.me ?? '').startsWith('move:')
    }
  })
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await B(([el, foe]) => void window.__bastions.startMode(el, { mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 3, standoff: false, dojo: null } }), [OWN, FOE])
  await page.waitForFunction(() => window.__bastions.duelInfo().active && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await B(async () => {
    const H = window.__bastions
    for (let i = 0; i < 60; i++) {
      if (H.snapshot().state === 'play' && !H.flow().countdown && H.duelInfo().phase === 'fight') break
      H.skipIntro()
      H.advanceSim(0.2)
      await new Promise((r) => requestAnimationFrame(r))
    }
  })
  /** three throws from three places of the stride: what the boots and the hips do while the skill has the body */
  const measure = (way, skill) => B(async ([way, skill]) => {
    const H = window.__bastions
    const all = { ticks: 0, slid: 0, way: 0, jolt: 0, ran: 0, runs: 0, hips: 0 }
    for (let round = 0; round < 3; round++) {
      await window.__ready()
      let p = H.duelInfo().player
      const feet = window.__feet(p.x, p.z)
      if (!feet) return null
      const hips = feet[0].parent.parent.parent.parent
      const place = (b) => { b.updateWorldMatrix(true, false); return [12, 13, 14].map((k) => b.matrixWorld.elements[k]) }
      const pos = () => feet.map(place)
      const over = (q) => q[1] - H.groundHere(q[0], q[2]).h
      const rest = pos().map(over)
      let was = pos()
      let was2 = was
      for (let i = -round * 9; i < 84; i++) {
        const on = window.__tick(i, way, skill)
        const q = H.duelInfo().player
        const now = pos()
        const up = over(place(hips))
        if (i >= 10 && i < 40) {
          all.ran += up
          all.runs++
        }
        if (on) {
          all.ticks++
          all.way += Math.hypot(q.x - p.x, q.z - p.z)
          all.hips += up
          for (const k of [0, 1]) {
            const d = Math.hypot(now[k][0] - was[k][0], now[k][2] - was[k][2])
            if (over(now[k]) - rest[k] < 0.025 && d * 60 > 0.5) all.slid += d
            all.jolt = Math.max(all.jolt, Math.hypot(...[0, 1, 2].map((n) => now[k][n] - 2 * was[k][n] + was2[k][n])))
          }
        }
        was2 = was
        was = now
        p = q
      }
    }
    H.hold({})
    return { ticks: all.ticks, metres: +all.way.toFixed(1), slides: Math.round((all.slid / all.way) * 100), sinks: Math.round((all.ran / all.runs - all.hips / all.ticks) * 100), jolt: Math.round(all.jolt * 100) }
  }, [way, skill])
  for (const way of ['sprint', 'run']) {
    const got = await measure(way, SKILL)
    say(`${SKILL}, ${way}: it is thrown on the move`, !!got && got.ticks > 40 && got.metres > 2, JSON.stringify(got))
    say(`${SKILL}, ${way}: the boots step on, and the hips stay up`, !!got && got.slides < 60 && got.sinks < 8, got && `they slide ${got.slides}% of the way, the hips go ${got.sinks} cm lower than before it`)
  }
  const heavy = HEAVY && await measure('sprint', HEAVY)
  if (HEAVY) say(`${HEAVY} out of a sprint`, !!heavy && heavy.ticks > 20, JSON.stringify(heavy))
  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    const strip = await B(async (skill) => {
      const H = window.__bastions
      await window.__ready()
      const n = 9
      const sheet = document.createElement('canvas')
      sheet.width = 190 * n
      sheet.height = 260
      const g = sheet.getContext('2d')
      const c = [...document.querySelectorAll('canvas')].sort((x, y) => y.width * y.height - x.width * x.height)[0]
      for (let i = 0; i < 44 + 3 * n; i++) {
        window.__tick(i, 'sprint', skill)
        if (i < 44 || (i - 44) % 3) continue
        const { x, z } = H.duelInfo().player
        const y = H.groundHere(x, z).h
        H.pinCamera([x + 3.4, y + 0.95, z + 0.2], [x, y + 0.85, z + 0.2])
        H.frameCost(1, false, H.filmClock())
        const w = (c.height * 190) / 260
        g.drawImage(c, (c.width - w) / 2, 0, w, c.height, (190 * (i - 44)) / 3, 0, 190, 260)
      }
      H.pinCamera(null)
      H.hold({})
      return sheet.toDataURL('image/jpeg', 0.92)
    }, SKILL)
    fs.writeFileSync(path.join(OUT, `strip-${OWN}${BEFORE ? '-before' : ''}.jpg`), Buffer.from(strip.split(',')[1], 'base64'))
    await page.setViewportSize({ width, height })
    await B(async (skill) => {
      const H = window.__bastions
      await window.__ready()
      for (let i = 0; i < 60; i++) window.__tick(i, 'sprint', skill)
      H.filmLook(false)
      H.freezeSim(true)
      for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r))
    }, SKILL)
    await page.screenshot({ path: path.join(OUT, `page-${OWN}-${SIZE}${BEFORE ? '-before' : ''}.jpg`), type: 'jpeg', quality: 88 })
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })

// Does the opponent come after you? In the built game (npm run build first): PASS / FAIL, about a minute.
//   node src/features/resolve-conflicts-698-699-711/lab/pursuit-check.cjs
// env: ROOT=<folder> (dist; with BEFORE=1 a build without the feature, which only prints), OWN=fire, VIEW=844x390,
//   FIGHTS=<mode>:<foe>:<difficulty>,... (one page, one fight after the other), OUT=<folder> for pictures of the first
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'fire', FIGHTS = 'duel:water:samurai,duel:earth:recruit,duel:air:master,trial:fire:samurai', VIEW = '844x390', OUT, BEFORE, ROOT = 'dist' } = process.env
const root = path.resolve(__dirname, '../../../..', ROOT)
const [width, height] = VIEW.split('x').map(Number)
let name = ''
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const say = (what, ok, more = '') => {
  if (!ok && !BEFORE) bad++
  console.log(BEFORE ? 'WAS ' : ok ? 'PASS' : 'FAIL', `${name}: ${what}`, more)
}

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a small picture while nobody looks: the software renderer is slow)
  const page = await (await browser.newContext({ viewport: { width: 211, height: 98 }, serviceWorkers: 'block', isMobile: true, hasTouch: true })).newPage()
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(() => {
    Element.prototype.requestFullscreen = () => Promise.resolve() // (a window that fills the screen cannot be resized)
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
  })
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  const B = (f, a) => page.evaluate(f, a)
  /** a fight from its first blow on: the clock stands still until it is asked for */
  const start = async (mode, foe, difficulty) => {
    await B(([el, foe, mode, difficulty]) => {
      window.__bastions.startMode(el, { mode, map: 'ruined-plain', teams: 'duo', difficulty, fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 3, standoff: false, dojo: null } })
    }, [OWN, foe, mode, difficulty])
    await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
    await B(async () => {
      const H = window.__bastions
      H.skipIntro()
      H.freezeSim(true)
      for (let i = 0; i < 80; i++) {
        const d = H.duelInfo()
        if (H.snapshot().state === 'play' && !H.flow().countdown && d.phase === 'fight' && !d.standoff) break
        H.skipIntro()
        H.advanceSim(0.2)
        await new Promise((r) => requestAnimationFrame(r))
      }
      H.filmLook(true)
    })
  }
  await B(() => {
    const H = window.__bastions
    const apart = () => { const { player: p, foe: f } = H.duelInfo(); return Math.hypot(p.x - f.x, p.z - f.z) }
    /** the two face each other along z, `d` metres apart */
    window.__set = (d, at = 0, x = 0) => {
      H.freezeSim(false)
      H.duelHeal()
      H.stillFoes(0, false)
      H.warp(x, at)
      H.warpFoe(x, at + d)
      H.hold({ yaw: 0 })
    }
    /** what the opponent does in `s` seconds, or until they are here: when that is, how far apart the two got, how often they turned right round */
    window.__watch = (s) => {
      let was = H.duelInfo().foe
      let way = null
      const r = { came: null, most: apart(), turned: 0, end: 0 }
      for (let i = 0; i < s * 60; i++) {
        if (i % 60 === 0) H.duelHeal()
        H.playOut(1 / 60 - 1e-5, 1 / 60)
        const f = H.duelInfo().foe
        const v = [(f.x - was.x) * 60, (f.z - was.z) * 60]
        const pace = Math.hypot(...v)
        if (pace > 4) {
          if (way && (v[0] * way[0] + v[1] * way[1]) / pace < -0.3) r.turned++
          way = v.map((k) => k / pace)
        }
        was = f
        r.end = apart()
        r.most = Math.max(r.most, r.end)
        if (r.end < 6) { r.came = i / 60; break }
      }
      return r
    }
    /** as in play: from 9 m apart, as a round begins, a sprint of `s` seconds straight back from them, then standing there */
    window.__flee = (s) => {
      window.__set(9, 6)
      H.playOut(0.1, 1 / 60)
      H.hold({ yaw: 0, forward: -1, sprint: true })
      H.playOut(s, 1 / 60)
      H.hold({ yaw: 0 })
      return apart()
    }
  })
  const told = (r) => `${r.came === null ? 'never came' : `here after ${r.came.toFixed(1)} s`}; ${r.end.toFixed(1)} m away at the end, ${r.most.toFixed(1)} at most; turned right round ${r.turned} times`
  for (const [n, fight] of FIGHTS.split(',').entries()) {
    const [mode, foe, level] = fight.split(':')
    name = `${mode}-${OWN}-${foe}-${level}`
    await start(mode, foe, level)
    if (OUT && !n) {
      fs.mkdirSync(OUT, { recursive: true })
      await page.setViewportSize({ width, height })
      await B(() => { window.__set(16, -8, 8); window.__bastions.playOut(0.3, 1 / 60) })
      for (const [i, s] of [0.02, 1.5, 1.5].entries()) {
        await B(async (s) => {
          const H = window.__bastions
          H.freezeSim(false)
          H.playOut(s, 1 / 60)
          H.freezeSim(true)
          for (let i = 0; i < 2; i++) await new Promise((r) => requestAnimationFrame(r))
          H.frameCost(1, false, H.filmClock())
        }, s)
        await page.screenshot({ path: path.join(OUT, `${name}-${VIEW}${BEFORE ? '-before' : ''}-${i}.jpg`), type: 'jpeg', quality: 88 })
      }
      await page.setViewportSize({ width: 211, height: 98 })
    }
    const rows = await B(() => {
      const out = [[window.__flee(1.8), window.__watch(9)]]
      for (const [d, at] of [[16, -8], [24, -12], [38, -19]]) {
        window.__set(d, at)
        out.push([d, window.__watch(9)])
      }
      window.__bastions.hold({ yaw: 0 })
      window.__bastions.freezeSim(true)
      return out
    })
    rows.forEach(([d, r], i) => say(`${i ? `${d} m apart` : `you sprint back for 1.8 s, to ${d.toFixed(1)} m`}: do they come?`, r.came !== null && r.turned < 4, told(r)))
  }
  name = 'all'
  say('no errors', !errors.length, [...new Set(errors)].join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })

// Skills landing in a duel by day, in the built game (`npm run build` first): PASS / FAIL, about a minute, most of it the
// game loading; run two at once. Measured is how much of the picture goes white as they land, from beside the hero.
//   SIDE=earth node src/features/blows-in-sight/lab/check.cjs
// env: SIDE=earth|water|fire|air, ROOT=dist (a build without this feature shows what it was), OUT=<folder> for film strips and
// the page as it is played, SIZE=844x390 (or 390x844) for that page
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { SIDE = 'earth', SIZE = '844x390', OUT, ROOT = 'dist' } = process.env
/** the skill, and how much of the picture may go white (%): between what it was and what it is. The rest is other features':
 *  Flame's own fire, Gale's disc on the ground (PR #601), the hands (PR #642). */
const SKILLS = {
  earth: [['seismic-slam', 32], ['slab-shot', 43]], // 45 -> 22, 52 -> 35
  water: [['tidal-rush', 29]], // 33 -> 25
  fire: [['fire-dash', 57]], // 62 -> 52
  air: [['air-leap', 77], ['air-push', 66]], // 88 -> 67, 73 -> 59
}[SIDE]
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
  const page = await browser.newPage({ viewport: { width: 96, height: 80 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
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
  await B(([el, foe]) => void window.__bastions.startMode(el, { mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 3, standoff: false, dojo: null } }), [SIDE, SIDE === 'earth' ? 'fire' : 'earth'])
  await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(async () => {
    const H = window.__bastions
    H.skipIntro()
    for (let i = 0; i < 80; i++) {
      const d = H.duelInfo()
      if (H.snapshot().state === 'play' && !H.flow().countdown && d.phase === 'fight' && !d.standoff) break
      H.skipIntro()
      H.advanceSim(0.2)
      await new Promise((r) => requestAnimationFrame(r))
    }
    H.freezeSim(true)
    H.filmLook(true)
    window.__ready = () => {
      H.pinCamera(null)
      H.stillFoes(999, true)
      H.duelHeal()
      H.warp(0, 9)
      H.warpFoe(0, 13)
      H.hold({ yaw: 0 })
      H.playOut(4, 1 / 30)
    }
  })
  await page.setViewportSize({ width: 360, height: 300 })
  await page.waitForTimeout(300)
  for (const [id, most] of SKILLS) {
    const got = await B(([id, film]) => {
      const H = window.__bastions
      const c = [...document.querySelectorAll('canvas')].sort((x, y) => y.width * y.height - x.width * x.height)[0]
      const small = document.createElement('canvas')
      small.width = 72
      small.height = 60
      const g = small.getContext('2d', { willReadFrequently: true })
      const strip = document.createElement('canvas')
      strip.width = 300 * 6
      strip.height = 250 * 2
      const s = strip.getContext('2d')
      const out = { calm: 0, white: 0, at: 0 }
      const shots = []
      for (const side of film ? [true, false] : [true]) {
        window.__ready()
        H.trial2Force('me', id, true, 0, 1)
        for (let i = 0; i < 44; i++) {
          H.playOut(1 / 30 - 1e-5, 1 / 60)
          const p = H.snapshot().player
          if (side) H.pinCamera([p.x + 3.1, 1.15, p.z + 1.2], [p.x, 0.9, p.z + 0.3])
          // (nobody looks before the skill is well on its way)
          if (i && (i < 8 || (!film && i % 2))) continue
          H.frameCost(1, false, H.filmClock())
          g.drawImage(c, 0, 0, 72, 60)
          const { data } = g.getImageData(0, 0, 72, 60)
          let n = 0
          for (let k = 0; k < data.length; k += 4) if (Math.min(data[k], data[k + 1]) > 215) n++
          const white = n / 43.2
          if (side) {
            if (!i) out.calm = white
            else if (white > out.white) Object.assign(out, { white, at: i })
          }
          if (film) {
            const keep = document.createElement('canvas')
            keep.width = 300
            keep.height = 250
            keep.getContext('2d').drawImage(c, 0, 0, 300, 250)
            shots.push([side, i, keep])
          }
        }
      }
      H.pinCamera(null)
      if (!film) return out
      for (const [side, i, k] of shots) {
        const n = [film[0], film[0] + 1, film[0] + 3, film[0] + 5, film[0] + 8, film[0] + 12].indexOf(i)
        if (n >= 0) s.drawImage(k, 300 * n, side ? 0 : 250)
      }
      return { ...out, strip: strip.toDataURL('image/jpeg', 0.92) }
    }, [id, OUT ? [{ 'seismic-slam': 19, 'slab-shot': 16, 'tidal-rush': 28, 'fire-dash': 25, 'air-leap': 31, 'air-push': 19 }[id]] : null])
    ok(`${id} lands in plain sight`, got.white < most, `${got.white.toFixed(0)}% of the picture goes white (${got.calm.toFixed(0)}% before it), frame ${got.at}`)
    if (!OUT) continue
    fs.mkdirSync(OUT, { recursive: true })
    fs.writeFileSync(path.join(OUT, `${id}.jpg`), Buffer.from(got.strip.split(',')[1], 'base64'))
  }
  if (OUT) {
    // the page as it is played, HUD and all, just as the first skill lands
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(400)
    await B(([id, at]) => {
      const H = window.__bastions
      window.__ready()
      H.trial2Force('me', id, true, 0, 1)
      H.playOut((at + 2) / 30, 1 / 60)
      H.frameCost(1, false, H.filmClock())
    }, [SKILLS[0][0], { earth: 19, water: 28, fire: 25, air: 31 }[SIDE]])
    await page.screenshot({ path: path.join(OUT, `page-${SIDE}-${SIZE}.jpg`), type: 'jpeg', quality: 88 })
  }
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })

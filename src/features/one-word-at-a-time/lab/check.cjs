// The words over the fighters in a Duel in the built game (npm run build first): a practice fighter strikes every two seconds and
// is parried in turn perfectly and only just, and in every picture it is asked whether two words lie over each other, or one over the
// bars. PASS / FAIL, a minute or so.
//   OUT=<folder> node src/features/one-word-at-a-time/lab/check.cjs
// env: ROOT=<folder> (dist; with BEFORE=1 a build without the feature, which only prints), SIZE=844x390 | 390x844, OWN=fire, FOE=earth,
//   OUT=<folder> for a picture of the page just after a parry (it ends there)
const { chromium } = require('playwright')
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')

const { ROOT = 'dist', BEFORE, SIZE = '844x390', OWN = 'fire', FOE = 'earth', OUT } = process.env
const [width, height] = SIZE.split('x').map(Number)
const root = path.resolve(__dirname, '../../../..', ROOT)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return void r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
let bad = 0
const say = (name, good, more = '') => {
  if (!good && !BEFORE) bad++
  console.log(`${BEFORE ? 'WAS ' : good ? 'PASS' : 'FAIL'}  ${OWN} ${SIZE}: ${name}  ${more}`)
}

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(200000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => (m.type() === 'error' || /switched off/.test(m.text())) && !/Failed to load resource/.test(m.text()) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript(() => {
    Element.prototype.requestFullscreen = () => Promise.resolve()
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
  })
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.evaluate(([el, foe]) => void window.__bastions.startMode(el, { mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 3, standoff: false, dojo: null } }), [OWN, FOE])
  await page.waitForFunction(() => window.__bastions.duelInfo().active && !window.__bastions.loadInfo().up, null, { polling: 200 })
  const got = await page.evaluate(async ([foe, picture]) => {
    const H = window.__bastions
    for (let i = 0; i < 60; i++) {
      if (H.snapshot().state === 'play' && !H.flow().countdown && H.duelInfo().phase === 'fight') break
      H.skipIntro()
      H.advanceSim(0.2)
      await new Promise((r) => requestAnimationFrame(r))
    }
    const r = { parries: 0, ticks: 0, crossed: 0, bars: 0, off: 0, said: {}, shot: '' }
    let last = ''
    // (the opponent of the round at the far side)
    H.warp(0, -14)
    H.warpFoe(0, 14)
    H.hold({ yaw: 0 })
    H.playOut(0.3, 1 / 30)
    // (the camera comes after them)
    for (let k = 0; k < 14; k++) await new Promise((q) => requestAnimationFrame(q))
    H.combatLog(true)
    r.dummy = H.spawnDummy(foe, 'attack2s', 2.2, 5000)
    H.autoBlock(false)
    // a jab lands 19 ticks after it is begun, a charged blow 68: the guard goes up 3 ticks before that (perfect) or 8 (only just)
    const LANDS = { swing: 19, 'bot-heavy': 68 }
    let begun = 0
    let lands = 0
    let since = 999
    for (let i = 0; i < 16 * 60 && !(r.parries > 1 && !last); i++) {
      if (i % 30 === 0) { H.setHealth(1); H.duelHeal() }
      if (since === lands + 40) H.warp(0, -14)
      const up = lands - (r.parries % 2 ? 3 : 8)
      H.hold({ yaw: 0, block: since >= up && since < up + 14 })
      const seen = H.combatLog().filter((e) => LANDS[e.kind])
      since++
      if (seen.length > begun) { since = 0; lands = LANDS[seen[seen.length - 1].kind] }
      begun = seen.length
      H.playOut(1 / 60 - 1e-5, 1 / 60)
      // (pictures are slow here: one is only drawn while there are words, which are placed with it)
      const there = [...document.querySelectorAll('.ebb-word')].some((e) => e.style.display === 'block')
      if (!there) { last = ''; continue }
      if (i % 8 === 0 || !last) await new Promise((q) => requestAnimationFrame(q))
      const all = [...document.querySelectorAll('.ebb-word')].filter((e) => e.style.display === 'block' && +e.style.opacity > 0.3)
      const texts = all.map((e) => e.textContent)
      const now = texts.sort().join('+')
      if (now !== last) for (const t of new Set(texts)) if (!last.split('+').includes(t)) r.said[t] = (r.said[t] ?? 0) + 1
      if (/PARRY|DEFLECT/.test(now) && !/PARRY|DEFLECT/.test(last)) r.parries++
      last = now
      if (!all.length) continue
      r.ticks++
      const box = all.map((e) => e.getBoundingClientRect())
      const cross = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2
      if (box.some((a, k) => box.some((b, j) => j > k && cross(a, b)))) r.crossed++
      const bars = [...document.querySelectorAll('.ebd-hp, .ebd-time, .ebd-name, .ebd-bal, .ebd-pips')].map((e) => e.getBoundingClientRect())
      if (box.some((a) => bars.some((b) => cross(a, b)))) r.bars++
      if (box.some((a) => a.left < 0 || a.right > innerWidth || a.top < 0)) r.off++
      if (picture && r.parries >= 1 && /PARRY|DEFLECT/.test(now) && !r.shot) {
        r.shot = now
        H.freezeSim(true)
        break
      }
    }
    r.log = H.combatLog().map((e) => `${e.t} ${e.kind} ${e.note ?? ''} ${e.pressAgo ?? ''}`).slice(0, 30)
    r.on = [H.duelInfo().phase, H.snapshot().state]
    return r
  }, [FOE, !!OUT])
  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    await page.screenshot({ path: path.join(OUT, `${BEFORE ? 'before' : 'now'}-${OWN}-${SIZE}.jpg`), type: 'jpeg', quality: 90 })
  }
  if (process.env.DEBUG) console.log(JSON.stringify([got.dummy, got.on, got.log]))
  console.log(`      ${got.parries} parries, words on the page in ${got.ticks} ticks:`, JSON.stringify(got.said))
  say('the player parried', got.parries === (OUT ? 1 : 2))
  say('no two words lie over each other', got.crossed === 0, `${got.crossed} of ${got.ticks} ticks`)
  say('none lies over the bars', got.bars === 0, `${got.bars} ticks`)
  say('none leaves the page', got.off === 0, `${got.off} ticks`)
  say('no errors', !errors.length, [...new Set(errors)].join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })

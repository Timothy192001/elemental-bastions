// An opponent's quick skills in the built game (npm run build first): does the body throw them as they leave? Flame, Tide and Stone are
// told to (Lightning, Ice Prison, Pillar). PASS / FAIL, about a minute, most of it loading. (Gale's Air Blast does not come in a duel:
// tests/cast-on-release.vitest.ts has it.)
//   FOE=fire node src/features/cast-on-release/lab/check.cjs
// env: FOE=fire|water|earth, ROOT=<folder> (dist; a build from before shows what it was), OUT=<folder> for a film strip from the side
// (EVERY=4 FROM=20: ticks from one picture to the next, and the first), SIZE=844x390 (or 390x844) for the page as it is played as the
// skill leaves, COUNT=1 for how often the skills come in a fight left to itself. Run no more than two at once.
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { FOE = 'fire', ROOT = 'dist', OUT, SIZE, EVERY, FROM = 0, COUNT } = process.env
const root = path.resolve(__dirname, '../../../..', ROOT)
/** the second at which each clip lets go (its own marks: `RELEASE` in rules.ts), and how long after the start the skill leaves (s) */
const LETS_GO = { 'fire.lightning': [1.667, 0.55], 'water.jet': [0.667, 0.1], 'ice.spikes': [0.5, 0.1], 'ice.prison': [0.9, 0.1], 'ice.wall': [0.567, 0.1], 'earth.pillar': [0.633, 0.1] }
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 360, height: 360 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(110000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => (m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text()) ? errors.push(m.text().slice(0, 300)) : 0)
  await page.addInitScript(() => {
    Element.prototype.requestFullscreen = async () => {}
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
  })
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await B(([el, foe]) => void window.__bastions.startMode(el, { mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 3, standoff: false, dojo: null } }), [FOE === 'earth' ? 'water' : 'earth', FOE])
  await page.waitForFunction(() => window.__bastions.duelInfo().active && !window.__bastions.loadInfo().up, null, { polling: 100 })
  const phase = await B(async () => {
    const H = window.__bastions
    for (let i = 0; i < 60; i++) {
      if (H.snapshot().state === 'play' && !H.flow().countdown && H.duelInfo().phase === 'fight') break
      H.skipIntro()
      H.advanceSim(0.2)
      await new Promise((r) => requestAnimationFrame(r))
    }
    H.freezeSim(true)
    return H.duelInfo().phase
  })
  say('the round is on', phase === 'fight', phase)
  if (SIZE) {
    const [width, height] = SIZE.split('x').map(Number)
    await page.setViewportSize({ width, height })
  }
  const got = await B(({ marks, film, stop, told, count, every, from0 }) => {
    const H = window.__bastions
    H.filmLook(!stop)
    // (the same luck for every build)
    let a = 11
    Math.random = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
    const w = 240
    const c = [...document.querySelectorAll('canvas')].sort((x, y) => y.width * y.height - x.width * x.height)[0]
    const seen = []
    const shots = []
    const ways = []
    let now = null
    const moves = {}
    let ticks = 0
    const until = performance.now() + 30000
    for (let i = 0; seen.length < (count ? 1e9 : film || stop ? 1 : 3) && performance.now() < until; i++) {
      if (i % 20 === 0) H.duelHeal()
      if (told && !now && i % 30 === 0) {
        // (they are put seven metres off; the opening grace of a round lets nobody throw yet)
        H.hold({ yaw: 0 })
        H.stillFoes(999, true)
        H.warp(0, 6)
        H.warpFoe(0, 13)
        H.playOut(1.2, 1 / 60)
        H.stillFoes(0)
        H.labCast(H.duelInfo().foe.id)
      }
      const { player: p, foe: f } = H.duelInfo()
      const far = Math.hypot(f.x - p.x, f.z - p.z)
      const yaw = Math.atan2(f.x - p.x, f.z - p.z)
      // the player comes and goes: near they strike, then they back off to where skills are thrown from
      const beat = i % 360
      if (told) H.hold({ yaw: 0 })
      else H.hold({ yaw, forward: beat < 60 && far > 2 ? 1 : beat > 110 && far < 8 ? -1 : far > 11 ? 1 : 0, strafe: beat > 200 && beat < 260 ? 1 : 0, attack: beat > 60 && beat < 110 && beat % 14 < 4 })
      const [state, , t] = H.playOut(1 / 60 - 1e-5, 1 / 60)[0].foe.split(' ')
      const clip = state.startsWith('move:') ? state.slice(5) : ''
      if (clip) moves[clip] = (moves[clip] || 0) + 1
      ticks++
      if (!now && marks[clip]) now = { clip, i, at: -1 }
      else if (now && now.clip !== clip) {
        // (cut short, by a blow of the player's or the next move: it does not count)
        if (now.at >= 0 || count) seen.push(now)
        else shots.length = 0
        now = marks[clip] ? { clip, i, at: -1 } : null
      }
      if (!now) continue
      const k = i - now.i
      if (now.at < 0 && +t >= marks[clip][0] - 0.012) now.at = k
      if (stop && k === Math.round(marks[clip][1] * 60) + 2) {
        H.frameCost(1, false, H.filmClock())
        return { seen: [now], strip: '' }
      }
      const step = every || (clip === 'fire.lightning' ? 12 : 6)
      if (film && k >= from0 && (k - from0) % step === 0 && shots.length < 9) {
        const y = H.groundHere(f.x, f.z).h
        const from = yaw + Math.PI + 1.3
        H.pinCamera([f.x + Math.sin(from) * 3.2, y + 1.25, f.z + Math.cos(from) * 3.2], [f.x - Math.sin(yaw) * 0.6, y + 1, f.z - Math.cos(yaw) * 0.6])
        H.frameCost(1, false, H.filmClock())
        const s = Math.min(c.width, c.height)
        const shot = document.createElement('canvas')
        shot.width = shot.height = w
        shot.getContext('2d').drawImage(c, (c.width - s) / 2, (c.height - s) / 2, s, s, 0, 0, w, w)
        shots.push(shot)
        ways.push(`${k}: ${t} s of the clip, ${H.unit(f.id)?.y?.toFixed?.(2) ?? '?'} m up, feet ${far.toFixed(1)} m from the player`)
        H.pinCamera(null)
      }
    }
    let strip = ''
    if (shots.length) {
      const sheet = document.createElement('canvas')
      sheet.width = w * 9
      sheet.height = w
      const g = sheet.getContext('2d')
      shots.forEach((s, k) => g.drawImage(s, w * k, 0))
      strip = sheet.toDataURL('image/jpeg', 0.92)
    }
    return { seen, strip, told: `${Math.round(ticks / 60)} s of the fight: ${JSON.stringify(moves)}`, ways }
  }, { marks: LETS_GO, film: !!OUT && !SIZE, stop: !!SIZE, told: !COUNT, count: !!COUNT, every: Number(EVERY || 0), from0: Number(FROM) })
  if (COUNT) {
    const n = {}
    for (const { clip } of got.seen) n[clip] = (n[clip] || 0) + 1
    console.log(`${FOE}: ${got.told.split(':')[0]}`, JSON.stringify(n))
  }
  if (OUT) fs.mkdirSync(OUT, { recursive: true })
  if (SIZE) await page.screenshot({ path: path.join(OUT || '.', `page-${FOE}-${SIZE}.jpg`), type: 'jpeg', quality: 88 })
  else if (!COUNT) {
    say('the opponent throws a quick skill', got.seen.length > 0, got.told)
    for (const { clip, at } of got.seen) {
      const late = at - LETS_GO[clip][1] * 60
      say(`${clip}: the body throws it as it leaves`, Math.abs(late) <= 2, `${Math.round((late / 60) * 1000)} ms after`)
    }
    if (EVERY) console.log(got.ways.join('\n'))
    if (OUT && got.strip) fs.writeFileSync(path.join(OUT, `strip-${FOE}-${got.seen[0].clip}.jpg`), Buffer.from(got.strip.split(',')[1], 'base64'))
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })

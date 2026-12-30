// Does a blow land in the built game when the body strikes (npm run build first)? PASS / FAIL, about a minute, most of it loading.
//   EL=fire WHAT=heavy node src/features/blows-on-time/lab/check.cjs
// env: EL=fire|water|earth|air, WHAT=heavy|chain (three taps on Punch; Gale's and Stone's chains were never late), ROOT=<folder>
// (dist; a build from before shows what it was), OUT=<folder> for a film strip from the side; with SIZE=844x390 (or 390x844) instead of
// all that a picture of the page as it is played, as the blow lands. (One blow for each time the game is loaded: a second heavy is not
// answered here.) Run no more than two at once, or Chromium's software renderer dies.
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { EL = 'fire', WHAT = 'heavy', ROOT = 'dist', OUT, SIZE } = process.env
const root = path.resolve(__dirname, '../../../..', ROOT)
/** the second of each clip at which it strikes (its own marks: `blowAt` in rules.ts) */
const BLOW = { Fire_Spin_Kick: 0.700, Fire_Fireball: 0.833, Water_Whip_4: 0.633, Water_Jet_Burst: 0.667, Ice_Spikes_Thrust: 0.500, Air_Gale_Push: 0.833, Earth_Slab_Shot_Quick: 0.633 }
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
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
    /** the player on their feet, a step from a foe who stands */
    window.__ready = async () => {
      const H = window.__bastions
      H.filmLook(false)
      H.hold({ yaw: 0 })
      for (let i = 0; i < 6; i++) await new Promise((r) => requestAnimationFrame(r))
      H.filmLook(true)
      H.stillFoes(999, true)
      H.healFoes()
      H.duelHeal()
      H.warp(0, 9)
      H.warpFoe(0, 10.9)
      H.hold({ yaw: 0 })
      H.playOut(1.5, 1 / 60)
    }
    window.__tick = (i, what) => {
      const H = window.__bastions
      if (what === 'heavy') {
        if (i === 0 || i === 4) {
          if (i === 0) H.press('heavy', 0, 0.05)
          H.advanceSim(0.0005, 0.001)
        }
        if (i === 4) H.hold({ yaw: 0 })
      } else H.hold({ yaw: 0, attack: i < 110 && i % 10 < 4 })
      const row = H.playOut(1 / 60 - 1e-5, 1 / 60)[0].me.split(' ')
      return { clip: row[1], t: +row[2], hp: H.nearestFoe().hp, step: H.punchInfo().step }
    }
  })
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await B(([el, foe]) => void window.__bastions.startMode(el, { mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 3, standoff: false, dojo: null } }), [EL, EL === 'earth' ? 'water' : 'earth'])
  await page.waitForFunction(() => window.__bastions.duelInfo().active && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await B(async () => {
    const H = window.__bastions
    for (let i = 0; i < 60; i++) {
      if (H.snapshot().state === 'play' && !H.flow().countdown && H.duelInfo().phase === 'fight') break
      H.skipIntro()
      H.advanceSim(0.2)
      await new Promise((r) => requestAnimationFrame(r))
    }
    await window.__ready()
  })
  if (SIZE) {
    const [width, height] = SIZE.split('x').map(Number)
    await page.setViewportSize({ width, height })
    await B(async (what) => {
      const H = window.__bastions
      await window.__ready()
      H.filmLook(false)
      for (let i = 0; i < 8; i++) await new Promise((r) => requestAnimationFrame(r))
      H.freezeSim(true)
      let hp = H.nearestFoe().hp
      for (let i = 0; i < 150; i++) {
        const now = window.__tick(i, what)
        if (now.hp < hp && (what === 'heavy' || now.step === 4)) break
        hp = now.hp
      }
      H.frameCost(1, false, H.filmClock())
    }, WHAT)
    fs.mkdirSync(OUT || '.', { recursive: true })
    await page.screenshot({ path: path.join(OUT || '.', `page-${EL}-${WHAT}-${SIZE}.jpg`), type: 'jpeg', quality: 88 })
  } else {
    const got = await B(({ what, marks, film }) => {
      const H = window.__bastions
      const rows = []
      const shots = []
      const w = 240
      const c = [...document.querySelectorAll('canvas')].sort((x, y) => y.width * y.height - x.width * x.height)[0]
      for (let i = 0; i < 150; i++) {
        rows.push(window.__tick(i, what))
        if (!film || i % 4 !== 2 || (what === 'heavy' ? i > 72 : rows[i].step !== 4)) continue
        const { x, z } = H.duelInfo().player
        const y = H.groundHere(x, z).h
        H.pinCamera([x + 3, y + 1.15, z + 0.6], [x, y + 0.95, z + 0.75])
        H.frameCost(1, false, H.filmClock())
        const s = Math.min(c.width, c.height)
        const shot = document.createElement('canvas')
        shot.width = shot.height = w
        shot.getContext('2d').drawImage(c, (c.width - s) / 2, (c.height - s) / 2, s, s, 0, 0, w, w)
        shots.push([i, shot])
      }
      H.pinCamera(null)
      H.hold({ yaw: 0 })
      // (of a chain the last blow, the fifth of the five)
      const from = what === 'heavy' ? 0 : rows.findIndex((r) => r.step === 4)
      const hit = from < 0 ? -1 : rows.findIndex((r, i) => i > from && r.hp < rows[i - 1].hp)
      const clip = hit < 0 ? '' : rows[hit].clip
      const strikes = rows.findIndex((r, i) => i > from && r.clip === clip && r.t >= marks[clip] - 0.02)
      let strip = ''
      if (hit > 0 && film) {
        const first = Math.max(0, shots.findIndex(([i]) => i >= hit) - 3)
        const some = shots.slice(first, first + 8)
        const sheet = document.createElement('canvas')
        sheet.width = w * 8
        sheet.height = w
        const g = sheet.getContext('2d')
        some.forEach(([, shot], k) => g.drawImage(shot, w * k, 0))
        strip = sheet.toDataURL('image/jpeg', 0.92)
      }
      return { told: { hit, clip, at: hit < 0 ? 0 : rows[hit].t, strikes }, strip, some: hit < 0 ? rows.filter((_, i) => i % 9 === 0) : undefined }
    }, { what: WHAT, marks: BLOW, film: !!OUT })
    const { hit, strikes } = got.told
    say(`${EL}'s ${WHAT} hits them`, hit > 0, JSON.stringify([got.told, got.some]))
    const late = strikes < 0 ? Infinity : strikes - hit
    say('the body strikes as it lands', Math.abs(late) <= 2, `${late} frames after the damage`)
    if (OUT && got.strip) {
      fs.mkdirSync(OUT, { recursive: true })
      fs.writeFileSync(path.join(OUT, `strip-${EL}-${WHAT}.jpg`), Buffer.from(got.strip.split(',')[1], 'base64'))
    }
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })

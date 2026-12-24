// The soundtrack in the built game (run `npm run build` first), on a phone unlocked by a real tap: menus, a match at
// rest, a fight, a pause, the Music switch and slider, and back to the menus. Each line says PASS or FAIL.
//   node tools/shots/soundtrack.cjs     env: ROOT (dist), PORT (47813)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../..', env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.webmanifest': 'application/manifest+json' }
let bad = 0
const say = (ok, what, more = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'} ${what} ${typeof more === 'string' ? more : JSON.stringify(more)}`) }

;(async () => {
  const server = http.createServer((req, res) => {
    let file = path.join(root, decodeURIComponent(req.url.split('?')[0]))
    if (file.endsWith('/')) file += 'index.html'
    if (!file.startsWith(root) || !fs.existsSync(file)) { res.writeHead(404); return res.end() }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' })
    res.end(fs.readFileSync(file))
  })
  await new Promise((r) => server.listen(Number(env.PORT || 47813), '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })).newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => { localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('elemental-bases-save-v1', '{"faction":"stone"}'); if (!localStorage.getItem('eb_settings')) localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' })) })
  const B = (f, a) => page.evaluate(f, a)
  const music = () => B(() => { const m = window.__bastions.musicInfo(); return { ...m.soundtrack, score: Object.values(m.played).reduce((a, b) => a + b, 0) } })
  const total = (m) => Object.values(m.played).reduce((a, b) => a + b, 0)
  /** The loudest moment over `s` seconds of real time. */
  const loud = async (s) => {
    await B(() => { for (let i = 0; i < 12; i++) window.__bastions.mixInfo() })
    let top = 0
    for (let i = 0; i < s * 8; i++) { await page.waitForTimeout(125); top = Math.max(top, await B(() => window.__bastions.mixInfo().peak)) }
    return top
  }
  let peak = 0
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { timeout: 300000, polling: 200 })
  say(!(await music()).ready, 'nothing is made or played before the first tap')
  const t0 = Date.now()
  await page.touchscreen.tap(422, 4)
  await page.waitForFunction(() => window.__bastions.musicInfo().soundtrack.step > 0, null, { timeout: 30000, polling: 50 })
  say(true, 'one tap starts the menu music', `${Date.now() - t0} ms (software rendering beside it)`)
  const heard = await loud(6)
  let m = await music()
  say(heard > 0.01 && !m.played['hand-drum'] && m.tension === 0, 'it is heard, and calm', { heard: +heard.toFixed(3), played: m.played })

  // the Music switch and slider, with nothing else sounding
  await B(() => window.__bastions.openSettings())
  const power = page.locator('[data-setting="musicVolume"] .ebs-power')
  await power.tap()
  await page.waitForTimeout(1500)
  const off = await loud(2)
  const stored = await B(() => { const s = JSON.parse(localStorage.getItem('eb_settings')); return [s.musicOn, s.musicVolume, s.sfxOn, s.masterOn] })
  say(off < 0.001 && stored.join() === 'false,0.7,true,true', 'Music off is silence; the slider and Effects stay as they were', { off, stored })
  await power.tap()
  say((await loud(4)) > 0.01, 'and on again')
  await page.keyboard.press('Escape')

  // a match: at rest, then blows
  await B(() => window.__bastions.startMode('earth', { mode: 'trial2', map: 'tide-meadow', bender: 'element', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe: 'fire', rounds: 3, standoff: false, dojo: null } }))
  await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { timeout: 300000, polling: 200 })
  await B(() => { const H = window.__bastions; H.skipIntro(); H.stillFoes(120); for (let i = 0; i < 40 && H.duelInfo().phase !== 'fight'; i++) H.advanceSim(0.25) })
  const a = await music()
  peak = Math.max(peak, await loud(4))
  m = await music()
  say(total(m) > total(a) && !m.alone && m.score === 0, 'in a match it plays on the match\'s beat, and the older score rests', { score: m.score, tension: m.tension })
  for (let i = 0; i < 60 && m.tension < 0.7; i++) {
    await B(() => { const H = window.__bastions; const p = H.snapshot().player; H.duelHeal(); H.warpFoe(p.x + 1.4, p.z); H.hold({ attack: true, yaw: Math.PI / 2 }); H.advanceSim(0.5, 1 / 60) })
    await page.waitForTimeout(250)
    peak = Math.max(peak, await B(() => window.__bastions.mixInfo().peak))
    m = await music()
  }
  say(m.tension >= 0.7 && (m.played['hand-drum'] ?? 0) > 0 && (m.played['log-drum'] ?? 0) > 0, 'blows bring the drums in', m)
  peak = Math.max(peak, await loud(3))
  await B(() => { window.__bastions.hold({}); window.__bastions.pause(true) })
  // (the page's timers crawl beside software rendering: it is given time)
  for (let i = 0; i < 40 && (m = await music()).tension >= 0.2; i++) await page.waitForTimeout(500)
  say(m.tension < 0.2, 'a pause calms it', String(m.tension))
  await B(() => { window.__bastions.pauseAction('quit') })
  const b = await music()
  for (let i = 0; i < 40 && !((m = await music()).alone && total(m) > total(b)); i++) await page.waitForTimeout(500)
  say(m.alone && total(m) > total(b) && m.tension < 0.1, 'back in the menus it goes on by itself')
  say(peak < 0.99, `never clipped (peak ${peak.toFixed(2)})`)
  say(errors.length === 0, 'no errors', errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message); process.exit(1) })

// The lasting sounds, footsteps, jumps, landings and the sound switches in the built game (run `npm run build` first),
// on a phone unlocked by a real tap. Each line says PASS or FAIL.
//   node tools/shots/held-sound.cjs     env: ROOT (dist), PORT (47811), ELS (fire,water,earth,air), SHOT (a picture of the Sound tab)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../..', env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.webmanifest': 'application/manifest+json' }
let bad = 0
const say = (ok, what, more = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'} ${what} ${typeof more === 'string' ? more : JSON.stringify(more)}`) }
/** Per element: moves and the loop each must start. */
const MOVES = {
  fire: [['fire-wall', 'loop-flame'], ['fire-lightning', 'loop-arc']],
  water: [['water-jet', 'loop-jet'], ['water-wall', 'loop-flow'], ['ice-wall', 'loop-frost']],
  earth: [['stone-ride', 'loop-scrape']],
  air: [['air-shield', 'loop-vortex'], ['air-blade', 'loop-rush']],
}

;(async () => {
  const server = http.createServer((req, res) => {
    let file = path.join(root, decodeURIComponent(req.url.split('?')[0]))
    if (file.endsWith('/')) file += 'index.html'
    if (!file.startsWith(root) || !fs.existsSync(file)) { res.writeHead(404); return res.end() }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' })
    res.end(fs.readFileSync(file))
  })
  await new Promise((r) => server.listen(Number(env.PORT || 47811), '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })).newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => { localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('elemental-bases-save-v1', '{"faction":"stone"}'); if (!localStorage.getItem('eb_settings')) localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' })) })
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { timeout: 300000, polling: 200 })
  await page.touchscreen.tap(422, 4)
  await page.waitForFunction(() => window.__bastions.audioDebug().ctxState === 'running', null, { timeout: 10000 })
  await page.waitForFunction(() => window.__bastions.musicInfo().held.ready, null, { timeout: 30000 })
  say(true, 'one tap: sound runs and the loops are made')
  const held = () => B(() => window.__bastions.musicInfo().held)
  let peak = 0
  for (const el of (env.ELS || 'fire,water,earth,air').split(',')) {
    await B((e) => window.__bastions.startMode(e, { mode: 'trial2', map: 'tide-meadow', bender: 'element', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe: e === 'water' ? 'earth' : 'water', rounds: 3, standoff: false, dojo: null } }), el)
    await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { timeout: 300000, polling: 200 })
    await B(() => { const H = window.__bastions; H.skipIntro(); H.trial2Hold(true); H.stillFoes(90); for (let i = 0; i < 40 && H.duelInfo().phase !== 'fight'; i++) H.advanceSim(0.25) })
    for (const [move, loop] of MOVES[el]) {
      const was = (await held()).made[loop] ?? 0
      await B((m) => { const H = window.__bastions; H.duelHeal(); H.advanceSim(1); H.warp(0, 0); H.warpFoe(9, 0); H.hold({ yaw: Math.PI / 2 }); H.trial2Force('me', m, true) }, move)
      // (a drawn frame may take a second here, so the game is stepped on, and each frame listens)
      let ok = false
      for (let i = 0; i < 40 && !ok; i++) {
        await B(() => new Promise((r) => { window.__bastions.advanceSim(0.06, 1 / 60); requestAnimationFrame(() => requestAnimationFrame(r)) }))
        ok = ((await held()).made[loop] ?? 0) > was
      }
      peak = Math.max(peak, await B(() => window.__bastions.mixInfo().peak))
      say(ok, `${move} sounds for as long as it lasts (${loop})`, ok ? '' : await held())
    }
    if (el === 'air' || el === 'fire') {
      // up, up, over and down again; then a run
      await B(() => { const H = window.__bastions; H.hold({}); H.advanceSim(6); H.act('jump'); H.advanceSim(1.6, 1 / 60); H.hold({ forward: 1 }); H.advanceSim(1.2, 1 / 60); H.frameCost(1, false) })
      const s = await B(() => window.__bastions.mixInfo().sounds)
      say((s['jump/me'] ?? 0) > 0 && ((s['land:soft/me'] ?? 0) + (s['land:heavy/me'] ?? 0)) > 0, `${el}: the jump and the landing are heard`)
      await B(() => { const H = window.__bastions; H.hold({}); H.advanceSim(9) })
    }
    await B(() => new Promise((r) => { window.__bastions.hold({}); window.__bastions.advanceSim(10); requestAnimationFrame(() => requestAnimationFrame(r)) }))
    say((await held()).running.length === 0, `${el}: and nothing is left droning`, (await held()).running)
  }
  // a pause is silent
  await B(() => { const H = window.__bastions; H.act('dodge'); H.pause(true) })
  await page.waitForTimeout(600)
  say((await held()).running.length === 0, 'a pause stops them')
  // the switches
  await B(() => window.__bastions.openSettings())
  await page.waitForSelector('.ebs-power')
  if (env.SHOT) await page.screenshot({ path: env.SHOT })
  const box = await page.locator('.ebs-settings-panel').evaluate((e) => [e.scrollHeight, e.clientHeight])
  say(box[0] <= box[1] + 1, 'the Sound tab fits a phone held sideways', box)
  const power = page.locator('[data-setting="sfxVolume"] .ebs-power')
  const read = () => B(() => { const s = JSON.parse(localStorage.getItem('eb_settings')); return [s.masterOn, s.musicOn, s.sfxOn, s.sfxVolume] })
  await power.tap()
  say(JSON.stringify(await read()) === '[true,true,false,1]' && (await power.getAttribute('aria-checked')) === 'false', 'Effects off: the slider keeps its place', await read())
  await power.tap()
  say((await read())[2] === true, 'and on again')
  await page.locator('[data-setting="masterVolume"] .ebs-power').tap()
  await page.waitForTimeout(1200)
  await B(() => { for (let i = 0; i < 12; i++) window.__bastions.mixInfo() })
  await page.waitForTimeout(100)
  const still = await B(() => window.__bastions.mixInfo().peak)
  say(still < 0.001, 'Master off is silence', String(still))
  await page.locator('[data-setting="masterVolume"] .ebs-power').tap()
  say(peak < 0.99, `never clipped (peak ${peak.toFixed(2)})`)
  say(errors.length === 0, 'no errors', errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})()

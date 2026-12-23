// The fight's sound in the built game (run `npm run build` first), on a phone unlocked by a real tap: the context runs,
// every happening has its element's sound, the music heats up in a clash and calms between rounds, mute is silence, the
// output never clips, and the console stays clean. Each line says PASS or FAIL.
//   node tools/shots/sound.cjs      env: ROOT (dist), PORT (47810), MODE (trial2, duel, siege), EL (earth), FOE (water)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../..', env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.webmanifest': 'application/manifest+json' }
const MODE = env.MODE || 'trial2'
const EL = env.EL || 'earth'
const pair = MODE !== 'siege'
let bad = 0
const say = (ok, what, more = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'} ${MODE}-${EL} ${what} ${typeof more === 'string' ? more : JSON.stringify(more)}`) }

;(async () => {
  const server = http.createServer((req, res) => {
    let file = path.join(root, decodeURIComponent(req.url.split('?')[0]))
    if (file.endsWith('/')) file += 'index.html'
    if (!file.startsWith(root) || !fs.existsSync(file)) { res.writeHead(404); return res.end() }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' })
    res.end(fs.readFileSync(file))
  })
  await new Promise((r) => server.listen(Number(env.PORT || 47810), '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width: 568, height: 320 }, isMobile: true, hasTouch: true })).newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /AudioContext/.test(m.text())) errors.push(m.text().slice(0, 200)) })
  await page.addInitScript(() => { localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('elemental-bases-save-v1', '{"faction":"stone"}'); localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', comboAssist: false, autoBlock: false })) })
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { timeout: 300000, polling: 200 })
  say((await B(() => window.__bastions.audioDebug())).hasCtx === false, 'no sound context before a touch')
  await page.touchscreen.tap(284, 4)
  await page.waitForFunction(() => window.__bastions.audioDebug().ctxState === 'running', null, { timeout: 10000 }).catch(() => undefined)
  say((await B(() => window.__bastions.audioDebug())).ctxState === 'running', 'the first tap starts it')
  await B(([mode, el, foe]) => window.__bastions.startMode(el, { mode, map: { siege: 'bastions', duel: 'ruined-plain', trial2: 'tide-meadow' }[mode], bender: 'element', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 3, standoff: false, dojo: null } }), [MODE, EL, env.FOE || 'water'])
  await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { timeout: 600000, polling: 200 })
  await B(() => { window.__bastions.skipIntro(); window.__bastions.freezeSim(true) })
  await page.waitForFunction(() => window.__bastions.snapshot().state === 'play', null, { timeout: 60000, polling: 100 })
  await B(() => { const H = window.__bastions; H.advanceSim(0.1); H.skipIntro(); H.hold({}); H.stillFoes(90); for (let i = 0; i < 40 && (i < 6 || (H.duelInfo().active && H.duelInfo().phase !== 'fight')); i++) H.advanceSim(0.25); H.filmLook(true) })
  if (MODE === 'trial2') await B(() => window.__bastions.trial2Hold(true))
  await page.waitForFunction(() => window.__bastions.musicInfo().fight.ready && window.__bastions.mixInfo().pack.takes > 100, null, { timeout: 60000 })
  const info = () => B(() => ({ ...window.__bastions.musicInfo().fight, sounds: window.__bastions.mixInfo().sounds, pack: window.__bastions.mixInfo().pack }))
  const got = async (key) => (await info()).sounds[key] ?? 0
  for (let i = 0; i < 100 && (await info()).loops.length < (pair ? 2 : 1); i++) { await B(() => window.__bastions.advanceSim(0.05)); await new Promise((r) => setTimeout(r, 100)) }
  say(pair ? (await info()).loops.length === 2 : (await info()).loops.length >= 1, 'the elements lie in the air', (await info()).beds)
  // (nothing is drawn from here on, so that the sound keeps its pace; a guard wall wants its frames)
  // jumps, flips, slam
  await B(() => { const H = window.__bastions; H.hold({}); H.act('jump'); H.advanceSim(0.3, 1 / 60); H.act('jump'); H.advanceSim(0.2, 1 / 60); H.hold({ strafe: -1 }); H.act('jump'); H.advanceSim(1 / 60, 1 / 60) })
  say((await got(`boost:${EL}`)) === 1, 'the second jump is thrown by the element')
  say((await got('flip:left')) === 1, 'the third whips to the left')
  const p0 = (await info()).pack.played
  await B(() => { const H = window.__bastions; H.hold({}); H.advanceSim(0.05, 1 / 60); H.hold({ attack: true }); H.advanceSim(1 / 60, 1 / 60); H.hold({}); for (let i = 0; i < 90 && !H.kitInfo().player.grounded; i++) H.advanceSim(1 / 60, 1 / 60); H.advanceSim(0.2, 1 / 60) })
  say(((await got('el:ground-pound/me')) + (await got('el:ground-pound'))) >= 1 && (await info()).pack.played >= p0 + 2, 'the slam breaks the ground')
  // a combo in real time, so that the drums can be heard coming in
  let peak = 0
  let hot = 0
  await B((pair) => { const H = window.__bastions; H.advanceSim(1.5); if (pair) { H.warp(0, 0); H.warpFoe(1.6, 0) } else { const f = H.warpFoe(24, 12, true); H.warp(f.x - 1.6, f.z); H.stillFoes(60) } H.hold({ yaw: Math.PI / 2, attack: true }) }, pair)
  const real = async (s) => {
    const end = Date.now() + s * 1000
    while (Date.now() < end) {
      await B(() => { const H = window.__bastions; if (H.duelHeal) H.duelHeal(); H.setHealth(1); H.advanceSim(0.1, 1 / 60) })
      const m = await B(() => [window.__bastions.mixInfo().peak, window.__bastions.musicInfo().fight.heat])
      peak = Math.max(peak, m[0])
      hot = Math.max(hot, m[1])
      await new Promise((r) => setTimeout(r, 80))
    }
  }
  await real(9)
  say((await got(`finish:${EL}/me`)) >= 1, 'the fifth blow has its own ending', (await got(`finish:${EL}/me`)) || { ...(await B(() => window.__bastions.punchInfo())), sounds: (await info()).sounds })
  const f = await info()
  say(hot > 0.6 && (f.played.odaiko ?? 0) > 5 && (f.played[`voice-${EL}`] ?? 0) > 0, `the drums come in (heat ${hot})`, f.played)
  say(peak > 0.02 && peak < 0.99, `heard, never clipped (peak ${peak.toFixed(2)})`)
  // block, and a guard beaten down
  if (MODE === 'trial2') {
    await B(() => { const H = window.__bastions; H.hold({}); H.advanceSim(3); H.warp(0, 0); H.warpFoe(7, 0); H.duelHeal(); H.release(); H.stillFoes(0) })
    const thrown = { earth: 'slab-shot', water: 'ice-spikes', fire: 'fire-ball', air: 'air-volley' }[env.FOE || 'water']
    await page.keyboard.down('KeyK')
    for (let i = 0; i < 12 && !(await got(`break:${EL}/me`)); i++) await B((id) => { const H = window.__bastions; H.setHealth(1); H.trial2Force('foe', id, true); for (let k = 0; k < 16; k++) { H.advanceSim(0.1, 1 / 60); H.frameCost(1, false) } }, thrown)
    await page.keyboard.up('KeyK')
    say((await got(`block:${EL}`)) >= 1, 'the guard answers', await got(`block:${EL}`))
    say((await got(`break:${EL}/me`)) >= 1, 'and breaks')
    // up at the last moment
    for (let i = 0; i < 10 && !(await got(`parry:${EL}`)); i++) {
      await B((id) => { const H = window.__bastions; H.setHealth(1); H.advanceSim(4); H.trial2Force('foe', id, true) }, thrown)
      await B((s) => window.__bastions.advanceSim(s, 1 / 60), 0.5 + i * 0.07)
      await page.keyboard.down('KeyK')
      await B(() => { const H = window.__bastions; for (let k = 0; k < 14; k++) { H.advanceSim(1 / 60, 1 / 60); H.frameCost(1, false) } })
      await page.keyboard.up('KeyK')
    }
    say((await got(`parry:${EL}`)) >= 1, 'a parry throws it back')
  }
  if (pair) {
    await B(() => { const H = window.__bastions; H.release(); H.hold({}); H.setHealth(0.0001) ; for (let i = 0; i < 6; i++) H.hurtPlayer(500, 1); H.advanceSim(4) })
    const calm = await info()
    say(!calm.fighting && calm.heat < 0.15, 'between rounds it is calm', { heat: calm.heat, fighting: calm.fighting })
  }
  await B(() => document.getElementById('mute').click())
  await new Promise((r) => setTimeout(r, 1500))
  await B(() => { for (let i = 0; i < 12; i++) window.__bastions.mixInfo() })
  await new Promise((r) => setTimeout(r, 100))
  const still = await B(() => window.__bastions.mixInfo().peak)
  say(still < 0.001, 'mute is silence', String(still))
  say(errors.length === 0, 'the console is clean', errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})()

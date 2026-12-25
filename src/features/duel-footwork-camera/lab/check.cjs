// The footwork camera in the running game (a fresh `npm run dev`), PASS / FAIL.
// env: PORT (47321), N (1, 2, 3: fighters a side), SIZE (844x390), SIDE (fire), SECONDS (10), OUT=<folder> (pictures, on and off)
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const { PORT = 47321, N = '1', SIZE = '844x390', SIDE = 'fire', SECONDS = '10', OUT } = process.env
const [width, height] = SIZE.split('x').map(Number)
let bad = 0
const say = (line, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${N}v${N}`, SIZE, line, more) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: true, hasTouch: true })).newPage()
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (/footwork|switched off/.test(m.text())) errors.push(m.text().slice(0, 600)) })
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: false }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
  })
  await page.goto(`http://127.0.0.1:${PORT}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(async ([el, n]) => {
    window.cam = (await import('/src/features/duel-footwork-camera/register.ts')).default
    if (!window.cam.fight) throw new Error('not the plugin the game runs: start a fresh npm run dev')
    const team = (await import('/src/features/arena-team-modes/register.ts')).default
    document.querySelectorAll('.ebmn-root').forEach((e) => (e.hidden = true))
    team.doors.size = n
    team.doors.pending = n > 1
    void window.__bastions.startMode(el, { mode: 'duel', duel: { foe: el === 'water' ? 'earth' : 'water', rounds: 3, standoff: false, dojo: null } })
  }, [SIDE, Number(N)])
  await page.waitForFunction(() => ['intro', 'play'].includes(window.__bastions.state) && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(() => window.__bastions.skipIntro())
  await page.waitForFunction(() => { const { countT } = window.__bastions.flow(); return countT >= 3.5 || countT < 0 }, null, { polling: 100 })
  await page.waitForTimeout(1500)
  // (counted before anybody can have been knocked out)
  const foes = await page.evaluate(() => { window.cam.update({ mode: 'duel', phase: 'play', paused: false }, 1 / 60); window.__bastions.advanceSim(1 / 60); return window.cam.fight.foes.length })
  say('it sees every foe', foes === Number(N), String(foes))

  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    for (const on of [true, false]) {
      await page.evaluate((on) => { window.cam.enabled = on; window.__bastions.setHealth(1) }, on)
      await page.waitForTimeout(1200)
      await page.screenshot({ path: path.join(OUT, `${N}v${N}-${SIZE}-${on ? 'on' : 'off'}.jpg`), type: 'jpeg', quality: 88 })
    }
    await page.evaluate(() => { window.cam.enabled = true })
  }

  // the real keys, held: a heavy, and an elemental move. (The time goes by hand: frames are slow without a graphics card.)
  const pass = (seconds) => page.evaluate((seconds) => {
    let most = 0
    for (let i = 0; i < seconds * 60; i++) {
      window.__bastions.advanceSim(1 / 60)
      window.cam.update({ mode: 'duel', phase: 'play', paused: false }, 1 / 60)
      window.__bastions.camStep(1, 1 / 60)
      most = Math.max(most, window.cam.layer.info.push)
    }
    return { most, now: window.cam.layer.info.push }
  }, seconds)
  for (const [key, what] of [['l', 'a held heavy'], ['1', 'a charged move']]) {
    // (a blow that stuns ends a charge, and in a team fight one lands often: a few tries)
    let lean = { most: 0 }, back = { now: 1 }, tries = 0
    while (lean.most < 0.5 && tries++ < 5) {
      await page.evaluate(() => { window.__bastions.setHealth(1); window.__bastions.stillFoes(5) })
      await pass(0.5)
      await page.keyboard.down(key)
      lean = await pass(1.35)
      await page.keyboard.up(key)
      back = await pass(1.5)
    }
    say(`${what} leans in, and out again`, lean.most > 0.5 && back.now < 0.05, `${lean.most.toFixed(2)} ${back.now.toFixed(2)}, try ${tries}`)
  }

  // From here on the fight and the camera are stepped by hand, a sixtieth of a second at a time, in one go.
  const got = await page.evaluate((seconds) => {
    const b = window.__bastions
    const cam = window.cam
    const D = 1 / 60
    // (the plugin asks the real context for the phase; `update` only wants to know that nothing is paused)
    const now = { mode: 'duel', phase: 'play', paused: false }
    const out = { inside: 0, under: 9, frames: 0, moved: 0, jolt: 0, run: 0, foes: 0 }
    let last = null
    for (let i = 0; i < 60 * seconds; i++) {
      const t = i * D
      // about the ring, with a dash or a dodge every other second
      if (i % 120 === 0) b.act(i % 240 ? 'dash' : 'dodge')
      b.hold({ forward: Math.sin(t), strafe: Math.cos(t * 0.6), attack: false })
      if (i % 30 === 0) b.setHealth(1)
      b.advanceSim(D)
      cam.update(now, D)
      const was = cam.layer.info
      b.camStep(1, D)
      const k = cam.layer.info
      const jolt = last === null ? 0 : Math.abs(k.moved - last)
      if (jolt > out.jolt) {
        out.jolt = jolt
        out.at = [+t.toFixed(2), cam.fight.posts.length, last, b.camOffset(), cam.layer.mine, was, k]
      }
      last = k.moved
      out.moved = Math.max(out.moved, k.moved)
      out.run = Math.max(out.run, k.run)
      out.foes = Math.max(out.foes, cam.fight.foes.length)
      const c = b.snapshot().camera
      if (b.state !== 'play') break
      if (c.inside) out.inside++
      out.under = Math.min(out.under, c.aboveGround)
      out.frames++
    }
    b.release()
    return out
  }, Number(SECONDS))
  say('it is at work', got.moved > 0.2 && got.moved < 4, JSON.stringify(got))
  say('never inside a wall', got.inside === 0, String(got.inside))
  say('never under the ground', got.under > 0.4, String(got.under))
  say('no jumps of its own', got.jolt < 0.2, `${got.jolt.toFixed(3)} m a frame`)

  // backs to walls: big stones of the arena, looked at from all round
  const walls = await page.evaluate(() => {
    const b = window.__bastions
    const D = 1 / 60
    const now = { mode: 'duel', phase: 'play', paused: false }
    const { x, z } = b.snapshot().player
    const turn = () => { let n = 0; for (let i = 0; i < 90; i++) { window.cam.update(now, D); b.camStep(1, D, 26); if (b.snapshot().camera.inside) n++ } return n }
    let inside = 0, base = 0
    for (const w of b.wallSpots(10)) {
      b.warp(w.x, w.z)
      inside += turn()
      window.cam.enabled = false
      base += turn()
      window.cam.enabled = true
    }
    b.warp(x, z)
    return { inside, base }
  })
  say('backs to the walls: no worse than the game itself', walls.inside <= walls.base, JSON.stringify(walls))

  // a pinned camera is somebody else's
  const pin = await page.evaluate(() => {
    const b = window.__bastions
    b.pinCamera([3, 2, 3], [0, 1, 11])
    window.cam.update({ mode: 'duel', phase: 'play', paused: false }, 1 / 60)
    b.camStep(1)
    const p = b.debug().camera.position
    const d = Math.hypot(p.x - 3, p.z - 3)
    b.pinCamera(null)
    return d
  })
  say('a pinned camera is left alone', pin < 0.3, String(pin))
  say('no errors', !errors.length, errors.join(' | '))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

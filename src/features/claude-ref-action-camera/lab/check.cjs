// The action camera in the built game (npm run build first). PASS / FAIL.
// Frames are given to the game one by one, a sixtieth of a second each, and only drawn for a picture: a minute's fight is
// checked in seconds, on any machine.
// env: ROOT (dist), BASE (a build without this feature: the same run beside it), MODE (duel), SIDE (fire), SIZE (844x390), OUT=<folder>
const { chromium } = require('playwright')
const fs = require('fs')
const http = require('http')
const path = require('path')
const { ROOT = 'dist', BASE, MODE = 'duel', SIDE = 'fire', SIZE = '844x390', OUT } = process.env
const [width, height] = SIZE.split('x').map(Number)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', MODE, SIZE, what, more) }

async function play(browser, root, name) {
  const server = http.createServer((q, r) => {
    let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
    if (f.endsWith('/')) f += 'index.html'
    if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end()
    r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
    fs.createReadStream(f).pipe(r)
  })
  await new Promise((go) => server.listen(0, '127.0.0.1', go))
  const page = await (await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: true, hasTouch: true })).newPage()
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (/action camera|switched off|claude-ref/i.test(m.text())) errors.push(m.text().slice(0, 400)) })
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: false }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
    const real = window.requestAnimationFrame.bind(window)
    const waiting = []
    const lab = (window.lab = { hand: false, draw: true, t: 0 })
    window.requestAnimationFrame = (f) => (lab.hand ? waiting.push(f) : real((t) => (lab.hand ? waiting.push(f) : f((lab.t = t)))))
    lab.tick = (dt = 1 / 60) => { lab.t += dt * 1000; for (const f of waiting.splice(0)) f(lab.t) }
    lab.free = () => { lab.hand = false; for (const f of waiting.splice(0)) window.requestAnimationFrame(f) }
    const gl = WebGL2RenderingContext.prototype
    for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
      const own = gl[k]
      gl[k] = function (...a) { if (lab.draw) own.apply(this, a) }
    }
  })
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(([el, mode]) => {
    document.querySelectorAll('.ebmn-root').forEach((e) => (e.hidden = true))
    const duel = { foe: el === 'water' ? 'earth' : 'water', rounds: 3, standoff: false, dojo: null }
    void window.__bastions.startMode(el, { mode, ...(mode === 'siege' || mode === 'stand' ? {} : { duel }) })
  }, [SIDE, MODE])
  await page.waitForFunction(() => ['intro', 'play'].includes(window.__bastions.state) && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(() => {
    const b = window.__bastions
    b.skipIntro()
    window.lab.hand = true
    window.lab.draw = false
  })
  await page.waitForTimeout(300)
  /** `seconds` of the game with the sticks held so; what the camera did in each frame */
  const go = (seconds, stick = {}, more = {}) => page.evaluate(([seconds, stick, more]) => {
    const b = window.__bastions
    const { camera } = b.debug()
    const out = { fov: 0, roll: 0, off: 0, inside: 0, under: 9, jolt: 0, turn: 0, speed: 0, lean: 0 }
    let was = null
    b.hold({ forward: 0, strafe: 0, sprint: false, attack: false, ...stick })
    const n = Math.round(seconds * 60)
    for (let i = 0; i < n; i++) {
      if (more.still && i % 30 === 0) { b.stillFoes(2); b.setHealth(1) }
      if (more.wild) {
        const t = i / 60
        b.hold({ forward: Math.sin(t * 0.9), strafe: Math.cos(t * 0.6), sprint: t % 6 < 4, attack: false })
        if (i % 30 === 0) b.setHealth(1)
      }
      window.lab.tick()
      const s = b.snapshot()
      const e = camera.matrixWorld.elements
      // (how far the picture's right side dips, and the look by its angle)
      const now = { fov: camera.fov, roll: Math.asin(e[1]) * 180 / Math.PI, off: b.camOffset(), x: s.player?.x ?? 0, z: s.player?.z ?? 0 }
      if (s.camera.inside) out.inside++
      out.under = Math.min(out.under, s.camera.aboveGround)
      out.off = Math.max(out.off, now.off)
      if (was) {
        out.jolt = Math.max(out.jolt, Math.abs(now.fov - was.fov))
        out.turn = Math.max(out.turn, Math.abs(now.roll - was.roll))
        out.speed = Math.hypot(now.x - was.x, now.z - was.z) * 60
      }
      was = now
      out.fov = now.fov
      out.roll = now.roll
      if (Math.abs(now.roll) > Math.abs(out.lean)) out.lean = now.roll
    }
    out.state = b.state
    return out
  }, [seconds, stick, more])
  const shot = async (n) => {
    if (!OUT) return
    fs.mkdirSync(OUT, { recursive: true })
    await page.evaluate(() => { window.lab.draw = true; window.lab.tick() })
    // (drawn in this very frame, or the canvas is empty by the time the page is taken)
    const data = await page.evaluate(() => { window.lab.tick(); return window.__bastions.debug().renderer.domElement.toDataURL('image/jpeg', 0.88) })
    fs.writeFileSync(path.join(OUT, `${MODE}-${SIZE}-${name}-${n}.jpg`), Buffer.from(data.split(',')[1], 'base64'))
    await page.evaluate(() => { window.lab.draw = false })
  }
  const got = {}
  await go(5, {}, { still: true }) // (the count)
  got.stand = await go(2, {}, { still: true })
  await shot('stand')
  got.sprint = await go(1.6, { forward: 1, sprint: true }, { still: true })
  await shot('sprint')
  got.after = await go(2.5, {}, { still: true })
  got.right = await go(1.1, { strafe: 1, sprint: true }, { still: true })
  await shot('strafe')
  await go(1.5, {}, { still: true })
  got.left = await go(1.1, { strafe: -1, sprint: true }, { still: true })
  await go(2, {}, { still: true })
  const before = await go(0.2, {}, { still: true })
  await page.keyboard.down('1')
  got.held = await go(1.2, {}, { still: true })
  await shot('cast')
  await page.keyboard.up('1')
  got.held.from = before.fov
  await go(2, {}, { still: true })
  got.wild = await go(20, {}, { wild: true })
  // backs to walls, looked at from all round
  got.walls = await page.evaluate(() => {
    const b = window.__bastions
    b.release()
    let inside = 0
    let n = 0
    for (const w of b.wallSpots(8)) {
      b.warp(w.x, w.z)
      b.stillFoes(3)
      b.setHealth(1)
      for (let i = 0; i < 60; i++) {
        b.hold({ strafe: i % 40 < 20 ? 1 : -1, forward: 0, sprint: true })
        window.lab.tick()
        n++
        if (b.snapshot().camera.inside) inside++
      }
    }
    b.release()
    return { inside, n }
  })
  got.page = await page.evaluate(() => document.querySelectorAll('button').length)
  got.errors = errors
  server.close()
  return got
}

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const [on, off] = await Promise.all([play(browser, path.resolve(ROOT), 'on'), BASE ? play(browser, path.resolve(BASE), 'off') : null])
  await browser.close()
  const f = (r) => r && ['stand', 'sprint', 'after', 'right', 'left', 'held'].map((k) => `${k} ${r[k].fov.toFixed(1)}/${r[k].roll.toFixed(2)}`).join('  ')
  console.log('field of view / roll in degrees, with it   ', f(on), `at ${on.sprint.speed.toFixed(1)} m/s`)
  if (off) console.log('                                 without it', f(off))
  say('a sprint opens the view', on.sprint.fov - on.stand.fov > 2, `${(on.sprint.fov - on.stand.fov).toFixed(2)}${off ? `, without it ${(off.sprint.fov - off.stand.fov).toFixed(2)}` : ''}`)
  say('... and lets it go again', Math.abs(on.after.fov - on.stand.fov) < 0.4, on.after.fov.toFixed(2))
  // (the deepest lean: in a city they may well run into a house before the time is up)
  say('strafes bank, to both sides', on.right.lean < -0.8 && on.left.lean > 0.8 && Math.abs(on.right.lean) < 1.6 && Math.abs(on.left.lean) < 1.6, `${on.right.lean.toFixed(2)} ${on.left.lean.toFixed(2)}`)
  say('a held move closes the view in', on.held.from - on.held.fov > 2, `${on.held.from.toFixed(2)} -> ${on.held.fov.toFixed(2)}`)
  say('no jumps in a wild fight', on.wild.jolt < 0.6 && on.wild.turn < 1, `view ${on.wild.jolt.toFixed(2)}, roll ${on.wild.turn.toFixed(2)} degrees a frame${off ? ` (without it ${off.wild.jolt.toFixed(2)}, ${off.wild.turn.toFixed(2)})` : ''}`)
  say('never in a wall', on.wild.inside <= (off?.wild.inside ?? 0) && on.walls.inside <= (off?.walls.inside ?? 0), `${on.wild.inside}, backs to walls ${on.walls.inside} of ${on.walls.n}${off ? ` (without it ${off.wild.inside}, ${off.walls.inside})` : ''}`)
  say('never under the ground', on.wild.under > 0.4, `${on.wild.under}`)
  if (off) say('no button of its own', on.page === off.page, `${on.page} ${off.page}`)
  say('no errors', !on.errors.length, on.errors.join(' | '))
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

// Does a fighter who sets off push off a planted boot in the built game (npm run build first)? PASS / FAIL, about a minute, most
// of it loading (longer beside other work).   node src/features/first-step/lab/check.cjs
// env: EL (fire), FOE (earth), ROOT=<folder> (dist; a build from before shows what it was), OUT=<folder> for film strips from the
// side (a nudge ahead, a run) and the page as it is played at 844x390 and 390x844.
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { EL = 'fire', FOE = 'earth', ROOT = 'dist', OUT } = process.env
const root = path.resolve(__dirname, '../../../..', ROOT)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
/** metres they sprint in the first 50 frames, as before */
const FAR = { fire: 7.31, water: 7.12, earth: 6.34, air: 8.25 }
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (small while it loads and runs: drawing in software is what takes the time)
  const page = await browser.newPage({ viewport: { width: 240, height: 240 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(110000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene that is made: that is how the drawn skeleton is found)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    const H = () => window.__bastions
    const find = () => {
      const p = H().duelInfo().player
      let hips = null
      for (const s of scenes) s.traverse((o) => {
        if (hips || o.name !== 'pelvis') return
        for (let t = o; t; t = t.parent) if (!t.visible) return
        o.updateWorldMatrix(true, false)
        const e = o.matrixWorld.elements
        if (Math.hypot(e[12] - p.x, e[14] - p.z) < 0.8) hips = o
      })
      let top = hips
      while (!top.getObjectByName('ball_l')) top = top.parent
      return ['ball_l', 'ball_r', 'pelvis'].map((n) => top.getObjectByName(n))
    }
    /** They stand; from frame 0 the stick is pushed for `held` frames. `each` is called after every frame. */
    window.__go = (forward, strafe, held, end, { sprint, each, light = -1 } = {}) => {
      const b = H()
      b.hold({ yaw: 0 })
      b.stillFoes(999, true)
      b.duelHeal()
      b.setHealth(1)
      b.warp(7, -14)
      b.warpFoe(7, 20)
      b.playOut(1.5, 1 / 30)
      const bones = find()
      const rows = []
      for (let i = 0; i < end; i++) {
        const on = i < held
        b.hold({ yaw: 0, forward: on ? forward : 0, strafe: on ? strafe : 0, sprint: on && sprint, attack: i >= light && i < light + 3 && light >= 0 })
        b.playOut(1 / 60 - 1e-5, 1 / 60)
        const p = b.duelInfo().player
        const at = bones.map((o) => { o.updateWorldMatrix(true, false); const e = o.matrixWorld.elements; return [e[12], e[13], e[14]] })
        rows.push({ x: p.x, z: p.z, at })
        each?.(i, p, at[2])
      }
      b.hold({ yaw: 0 })
      // metres the boots go along the floor, no higher than 3 cm and faster than half a metre a second
      const floor = Math.min(...rows.flatMap((r) => [r.at[0][1], r.at[1][1]]))
      const by = (i, k) => Math.hypot(rows[i].at[k][0] - rows[i - 1].at[k][0], rows[i].at[k][2] - rows[i - 1].at[k][2])
      let drag = 0
      for (let i = 1; i < rows.length; i++) for (const k of [0, 1]) if (by(i, k) > 0.5 / 60 && Math.min(rows[i].at[k][1], rows[i - 1].at[k][1]) < floor + 0.03) drag += by(i, k)
      let jolt = 0
      for (let i = 2; i < rows.length; i++) for (const k of [0, 1]) jolt = Math.max(jolt, Math.hypot(...[0, 1, 2].map((n) => rows[i].at[k][n] - 2 * rows[i - 1].at[k][n] + rows[i - 2].at[k][n])))
      const gone = (k) => rows.findIndex((r) => Math.hypot(r.at[k][0] - rows[0].at[k][0], r.at[k][2] - rows[0].at[k][2]) > 0.03)
      return { drag: drag * 100, jolt: jolt * 100, far: Math.hypot(rows.at(-1).x - rows[0].x, rows.at(-1).z - rows[0].z), back: gone(rows[0].at[0][2] < rows[0].at[1][2] ? 0 : 1) }
    }
  })
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await B(([el, foe]) => void window.__bastions.startMode(el, { mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 3, standoff: false, dojo: null } }), [EL, FOE])
  await page.waitForFunction(() => window.__bastions.duelInfo().active && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await B(async () => {
    const H = window.__bastions
    for (let i = 0; i < 60; i++) {
      if (H.snapshot().state === 'play' && !H.flow().countdown && H.duelInfo().phase === 'fight') break
      H.skipIntro()
      H.advanceSim(0.2)
      await new Promise((r) => requestAnimationFrame(r))
    }
    H.filmLook(true)
    H.freezeSim(true)
  })
  const ways = { ahead: [1, 0], back: [-1, 0], left: [0, -1], right: [0, 1] }
  const nudges = await B((ways) => Object.entries(ways).map(([name, [f, s]]) => [name, window.__go(f, s, 6, 45)]), ways)
  const mean = nudges.reduce((n, [, r]) => n + r.drag, 0) / nudges.length
  say('a nudge of the stick is stepped, not skated', mean < 20, `the boots are dragged ${mean.toFixed(0)} cm: ${nudges.map(([n, r]) => `${n} ${r.drag.toFixed(0)}`).join(', ')}`)
  say('it goes as far as ever', nudges.every(([, r]) => Math.abs(r.far - 0.35) < 0.03), nudges.map(([, r]) => r.far.toFixed(2)).join(' '))
  const worst = Math.max(...nudges.map(([, r]) => r.jolt))
  say('no boot is flung about', worst < 16, `${worst.toFixed(0)} cm in a frame at most`)
  const run = await B(() => window.__go(1, 0, 99, 50))
  say('a run is pushed off the back boot', run.back >= 9, `it leaves its spot after ${run.back} frames`)
  const sprint = await B(() => window.__go(1, 0, 99, 50, { sprint: true }))
  say('and so is a sprint, as fast as ever', sprint.back >= 6 && Math.abs(sprint.far - FAR[EL]) < 0.03, `after ${sprint.back} frames; ${sprint.far.toFixed(2)} m in 50 frames`)
  const blow = await B(() => Math.max(...[2, 5, 8, 12].map((light) => window.__go(1, 0, 60, 45, { light }).jolt)))
  say('a blow in the middle of the step has the body at once', blow < 30, `${blow.toFixed(0)} cm in a frame at most`)
  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    const strip = (held, sprint, frames) => B(([held, sprint, frames]) => {
      const H = window.__bastions
      const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0]
      const [w, h] = [170, 210]
      const sheet = document.createElement('canvas')
      sheet.width = w * frames.length
      sheet.height = h
      const g = sheet.getContext('2d')
      window.__go(1, 0, held, frames.at(-1) + 1, { sprint, each: (i, p, hips) => {
        const n = frames.indexOf(i)
        if (n < 0) return
        // (beside where they began: the ground stands still, so a boot that stays is seen to)
        const y = H.groundHere(p.x, p.z).h + 0.95
        const z = held > 20 ? hips[2] : -13.8
        H.pinCamera([p.x + 2.5, y, z], [p.x, y - 0.1, z])
        H.frameCost(1, false, H.filmClock())
        const s = Math.min(c.width / w, c.height / h)
        g.drawImage(c, (c.width - w * s) / 2, (c.height - h * s) / 2, w * s, h * s, w * n, 0, w - 2, h - 2)
      } })
      H.pinCamera(null)
      return sheet.toDataURL('image/jpeg', 0.92)
    }, [held, sprint, frames])
    const save = (name, url) => fs.writeFileSync(path.join(OUT, name), Buffer.from(url.split(',')[1], 'base64'))
    save('nudge.jpg', await strip(6, false, [0, 3, 6, 9, 12, 16, 20, 24, 30]))
    save('run.jpg', await strip(99, false, [0, 2, 4, 6, 8, 10, 12, 14, 16]))
    for (const [width, height] of [[844, 390], [390, 844]]) {
      // (now and then the browser is not ready to be resized)
      for (let k = 0; ; k++) {
        try { await page.setViewportSize({ width, height }); break } catch (e) { if (k > 4) throw e }
        await page.waitForTimeout(400)
      }
      // (the last stretch in the game's own frames: the camera has to come after the warp, and `filmLook` draws none)
      await B(async () => {
        const H = window.__bastions
        window.__go(1, 0, 0, 2)
        H.warpFoe(7, -8)
        H.filmLook(false)
        H.freezeSim(false)
        for (let i = 0; i < 6; i++) await new Promise((r) => requestAnimationFrame(r))
        H.hold({ yaw: 0, forward: 1 })
        for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r))
        H.freezeSim(true)
        await new Promise((r) => requestAnimationFrame(r))
      })
      await page.screenshot({ path: path.join(OUT, `page-${width}x${height}.jpg`), type: 'jpeg', quality: 88 })
      await B(() => window.__bastions.filmLook(true))
    }
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })

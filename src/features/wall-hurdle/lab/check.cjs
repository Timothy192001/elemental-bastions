// The hero over a low wall in the built game (npm run build first), measured on the bones that are drawn: Last Stand's
// field of ruins, a run-up at the nearest wall that can be crossed. PASS / FAIL, about a minute, most of it the game loading.
//   node src/features/wall-hurdle/lab/check.cjs
// env: ROOT=<folder> (dist; with BEFORE=1 a build without the feature, which only prints), EL: water | fire | earth | air,
//   VIEW=WxH (844x390), JOG=1 without the sprint, WALL=x,z near which wall (else six),
//   ROWS=1 every tick, OUT=<folder> for pictures (FILM=x,z near which wall, SIDE=-1 from the other side):
//   the crossing from the side, and the page as the player sees it
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
const el = env.EL || 'fire'
const [width, height] = (env.VIEW || '844x390').split('x').map(Number)
const name = `${el}${env.JOG ? '-jog' : ''}-${width}x${height}${env.BEFORE ? '-before' : ''}`
let bad = 0
const say = (what, ok, more = '') => {
  if (!ok && !env.BEFORE) bad++
  console.log(env.BEFORE ? 'WAS ' : ok ? 'PASS' : 'FAIL', `${name}: ${what}`, more)
}

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a small picture while nobody looks: the software renderer is slow)
  const page = await (await browser.newContext({ viewport: { width: 211, height: 98 }, serviceWorkers: 'block', isMobile: true, hasTouch: true })).newPage()
  page.setDefaultTimeout(150000)
  const size = (width, height) => page.setViewportSize({ width, height })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((sprint) => {
    // (a match asks for the full screen, and then the page's size cannot be set)
    Element.prototype.requestFullscreen = () => Promise.resolve()
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    // (three.js tells its developer tools of each scene that is made: that is how the drawn skeletons are found)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    const H = () => window.__bastions
    const NAMES = ['pelvis', 'thigh_l', 'calf_l', 'foot_l', 'ball_l', 'thigh_r', 'calf_r', 'foot_r', 'ball_r', 'Head', 'neck_01', 'spine_01', 'hand_l', 'hand_r']
    let bones = null
    let last = ''
    let spot = null
    const place = () => { const p = H().punchInfo(); return { x: p.x, z: p.z, y: H().traverseInfo().y } }
    const find = () => {
      const p = place()
      let hips = null
      for (const s of scenes) s.traverse((o) => {
        if (hips || o.name !== 'pelvis') return
        for (let t = o; t; t = t.parent) if (!t.visible) return
        o.updateWorldMatrix(true, false)
        const e = o.matrixWorld.elements
        if (Math.hypot(e[12] - p.x, e[14] - p.z) < 0.6) hips = o
      })
      bones = hips && NAMES.map((n) => (n === 'pelvis' ? hips : hips.getObjectByName(n)))
      return !!bones
    }
    const tick = () => { last = JSON.stringify(H().playOut(1 / 60 - 1e-5, 1 / 60)[0]) }
    const look = () => {
      const p = place()
      const g = H().groundHere(p.x, p.z).h
      const at = {}
      bones.forEach((b, i) => { if (!b) return; b.updateWorldMatrix(true, false); const e = b.matrixWorld.elements; at[NAMES[i]] = [e[12], e[13] - g, e[14]] })
      return { ...p, g, vaulting: H().traverseInfo().vaulting, at }
    }
    /** At the start of the run-up, on their feet, everybody else out of the way. */
    window.__set = (at) => {
      H().filmLook(true)
      // (the same wall whoever plays; a crossing that is still on would carry them off again)
      if (at || !spot) spot = H().vaultSpot(...(at ?? [0, 0]))
      for (let i = 0; i < 90 && H().traverseInfo().vaulting; i++) tick()
      if (!spot) return 'no wall'
      H().setHealth(1)
      H().hold({ yaw: spot.yaw })
      H().warp(spot.sx, spot.sz)
      H().stillFoes(60, true)
      H().playOut(0.4, 1 / 60)
      H().hold({ yaw: spot.yaw, forward: 1, sprint })
      return find() ? spot : 'no bones'
    }
    /** Each tick of the crossing, as the drawn bones have it. */
    window.__cross = () => {
      const rows = []
      const [ux, uz] = [Math.sin(spot.yaw), Math.cos(spot.yaw)]
      let after = 0
      for (let i = 0; i < 160 && after < 24; i++) {
        tick()
        const l = look()
        if (l.vaulting || rows.some((r) => r.vaulting)) { if (!l.vaulting) after++ }
        const pitch = (a, b) => Math.atan2((l.at[b][0] - l.at[a][0]) * ux + (l.at[b][2] - l.at[a][2]) * uz, l.at[a][1] - l.at[b][1]) * 57.3
        const along = (b) => (l.at[b][0] - spot.o.x) * ux + (l.at[b][2] - spot.o.z) * uz
        rows.push({
          vaulting: l.vaulting, y: l.y, hips: along('pelvis'), hipsY: l.at.pelvis[1],
          thighs: [pitch('thigh_l', 'calf_l'), pitch('thigh_r', 'calf_r')], shins: [pitch('calf_l', 'foot_l'), pitch('calf_r', 'foot_r')],
          feet: ['ball_l', 'ball_r', 'foot_l', 'foot_r'].map((b) => [along(b), l.at[b][1]]), lean: pitch('neck_01', 'pelvis'), last,
        })
      }
      return { rows, wall: spot.o }
    }
    const canvas = () => [...document.querySelectorAll('canvas')].sort((x, y) => y.width * y.height - x.width * x.height)[0]
    window.__strip = (shots, every, before, w, h, side) => {
      const out = document.createElement('canvas')
      out.width = w * shots
      out.height = h
      const [ux, uz] = [Math.sin(spot.yaw), Math.cos(spot.yaw)]
      // (what is before the wall is seen in time: the crossing is played once to know when it begins)
      let n = 0
      for (; n < 160 && !H().traverseInfo().vaulting; n++) tick()
      window.__set()
      const g = H().groundHere(spot.o.x, spot.o.z).h
      const film = () => {
        const p = place()
        H().pinCamera([p.x - uz * side * 3.6, g + 1.6 + p.y * 0.7, p.z + ux * side * 3.6], [p.x, g + 1.05 + p.y * 0.7, p.z])
      }
      for (let i = 0; i < n - before; i++) { film(); tick() }
      for (let k = 0; k < shots; k++) {
        film()
        H().frameCost(1, false, H().filmClock())
        out.getContext('2d').drawImage(canvas(), 0, 0, canvas().width, canvas().height, k * w, 0, w, h)
        for (let j = 0; j < every; j++) { film(); tick() }
      }
      H().pinCamera(null)
      return out.toDataURL('image/jpeg', 0.92)
    }
    window.__until = (ticks) => { for (let i = 0; i < 160 && !H().traverseInfo().vaulting; i++) tick(); for (let i = 0; i < ticks; i++) tick() }
  }, !env.JOG)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  const B = (f, a) => page.evaluate(f, a)
  await B((e) => { window.__bastions.startMode(e, { mode: 'stand', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false }) }, el)
  await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(async () => {
    const H = window.__bastions
    H.skipIntro()
    for (let i = 0; i < 80 && (H.snapshot().state !== 'play' || H.flow().countdown); i++) {
      H.skipIntro()
      H.advanceSim(0.2)
      await new Promise((r) => requestAnimationFrame(r))
    }
    H.filmLook(true)
  })
  await size(width, height)
  await page.waitForTimeout(300)
  // one after another. Where a taller wall beside the low one holds the hero back and lets them go on the far side (the game's
  // own doing) there is no way over to measure, only how they look
  const walls = env.WALL ? [env.WALL.split(',').map(Number)] : [[-69, -63], [54, 52], [31, -63], [22, -30], [-40, 20]]
  let [whole, pushed] = [0, 0]
  for (const at of walls) {
    const spot = await B((a) => window.__set(a), at)
    if (!spot.o) { say(`a wall near ${at}`, false, spot); continue }
    const r = await B(() => window.__cross())
    if (env.ROWS) for (const q of r.rows) console.log(q.vaulting ? 'V' : ' ', q.y.toFixed(2), 'hips', q.hips.toFixed(2), q.hipsY.toFixed(2), 'thighs', q.thighs.map((v) => v.toFixed(0)).join(' '), 'shins', q.shins.map((v) => v.toFixed(0)).join(' '), 'feet', q.feet.map((f) => f.map((v) => v.toFixed(2)).join(',')).join(' '), 'lean', q.lean.toFixed(0), q.last.slice(0, 60))
    const first = r.rows.findIndex((q) => q.vaulting)
    // (they may be over the next one before the last ticks are through)
    const end = r.rows.findIndex((q, i) => i > first && !q.vaulting)
    const over = r.rows.slice(Math.max(first, 0), end < 0 ? r.rows.length : end)
    if (first < 0 || end < 0) { console.log(`     ${name}: ${at} was not crossed`); continue }
    const shoved = over.some((q, i) => i && (q.hips - over[i - 1].hips > 0.3 || (i > 1 && q.hips - over[i - 1].hips < 0.02)))
    // (and from where the hero stands in the wall already it is another one they cross)
    const free = !shoved && over[0].hips < -(r.wall.r + 0.45)
    if (free) whole++
    else pushed++
    const room = Math.min(...over.flatMap((q) => q.feet.filter((f) => Math.abs(f[0]) < r.wall.r).map((f) => f[1] - r.wall.h)))
    const still = over.filter((q, i) => i && [0, 1].every((s) => Math.abs(q.thighs[s] - over[i - 1].thighs[s]) < 0.6 && Math.abs(q.shins[s] - over[i - 1].shins[s]) < 0.6)).length
    const lead = Math.max(...over.map((q) => Math.max(...[0, 1].map((s) => Math.min(q.thighs[s], q.shins[s])))))
    const lean = Math.max(...over.map((q) => -q.lean))
    const feet = r.rows[first + over.length].feet.slice(0, 2).map((f) => f[1])
    const what = `${r.wall.h.toFixed(2)} m high at ${r.wall.x.toFixed(0)},${r.wall.z.toFixed(0)}${free ? '' : ' (no free way)'}:`
    if (free) say(`${what} both feet clear it`, room > 0.08, `${(room * 100).toFixed(0)} cm of room, hips up to ${Math.max(...over.map((q) => q.hipsY)).toFixed(2)} m`)
    say(`${what} a leg goes out over it, the chest comes down`, lead > 55 && lean > 34 && lean < 65, `${lead.toFixed(0)} and ${lean.toFixed(0)} degrees`)
    say(`${what} the legs never freeze`, still < 2, `${still} ticks of ${over.length}`)
    say(`${what} lands on one foot, the other knee up`, Math.abs(feet[0] - feet[1]) > 0.15 && Math.min(...feet) < 0.16, feet.map((v) => v.toFixed(2)).join(' / '))
  }
  say('walls were crossed', whole > 0 && whole + pushed > (env.WALL ? 0 : 2))
  console.log(`     ${name}: ${whole} walls crossed on a free way, ${pushed} without one`)
  if (env.OUT) {
    fs.mkdirSync(env.OUT, { recursive: true })
    await size(260, 260)
    await B((a) => window.__set(a), env.FILM?.split(',').map(Number) ?? walls[0])
    fs.writeFileSync(path.join(env.OUT, `${name}-strip.jpg`), Buffer.from((await B((side) => window.__strip(12, 3, 5, 260, 260, side), +(env.SIDE || 1))).split(',')[1], 'base64'))
    await size(width, height)
    await B(() => { window.__set(); window.__until(10); window.__bastions.freezeSim(true) })
    await B(async () => { for (let i = 0; i < 2; i++) await new Promise((r) => requestAnimationFrame(r)); window.__bastions.frameCost(1, false, window.__bastions.filmClock()) })
    await page.screenshot({ path: path.join(env.OUT, `${name}-page.jpg`), type: 'jpeg', quality: 88 })
  }
  say('no errors', !errors.length, [...new Set(errors)].join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })

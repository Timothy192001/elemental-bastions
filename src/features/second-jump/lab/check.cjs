// The second jump, on the spot and out of a run, in the built game (npm run build first): the player of a duel, measured on the
// bones that are drawn. PASS / FAIL, about a minute, most of it the game loading.
//   node src/features/second-jump/lab/check.cjs
// env: ROOT=<folder> (dist; with BEFORE=1 a build without the feature, which only prints), SIDE fire | water | earth | air,
//   VIEW=WxH (844x390), OUT=<folder> for pictures: a strip from the side and the page as it is played, at the top of the jump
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
const side = env.SIDE || 'fire'
const [width, height] = (env.VIEW || '844x390').split('x').map(Number)
const name = `${side}-${width}x${height}${env.BEFORE ? '-before' : ''}`
let bad = 0
const say = (what, ok, more = '') => {
  if (!ok && !env.BEFORE) bad++
  console.log(env.BEFORE ? 'WAS ' : ok ? 'PASS' : 'FAIL', `${name}: ${what}`, more)
}

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width: 230, height: 260 }, serviceWorkers: 'block', isMobile: true, hasTouch: true })).newPage()
  page.setDefaultTimeout(100000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene that is made: that is how the drawn skeletons are found)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    const NAMES = ['neck_01', 'hand_l', 'hand_r', 'thigh_l', 'thigh_r', 'calf_l', 'calf_r', 'ball_l', 'ball_r']
    /** the joints of the player, in the world */
    const joints = () => {
      const at = window.__bastions.snapshot().player
      let hips = null
      for (const s of scenes) s.traverse((o) => {
        if (hips || o.name !== 'pelvis') return
        for (let t = o; t; t = t.parent) if (!t.visible) return
        const e = o.matrixWorld.elements
        if (Math.hypot(e[12] - at.x, e[14] - at.z) < 0.7) hips = o
      })
      if (!hips) return null
      const out = {}
      for (const n of NAMES) { const b = hips.getObjectByName(n); b.updateWorldMatrix(true, false); out[n] = [...b.matrixWorld.elements].slice(12, 15) }
      return out
    }
    /** the second jump with the stick `forward`, tick by tick: the knee in front (degrees from hanging), how far the thighs are
     *  apart, how far the hands are apart, the lower foot over the ground. The figure faces +Z. */
    window.__jump = (forward) => {
      const H = window.__bastions
      H.hold({ yaw: 0, forward })
      if (forward) H.playOut(0.5, 1 / 60)
      H.act('jump')
      H.playOut(0.3, 1 / 60)
      H.act('jump')
      const rows = []
      for (let i = 0; i < 66; i++) {
        H.playOut(1 / 60 - 1e-5, 1 / 60)
        const j = joints()
        if (!j) return null
        const knee = (s) => (Math.atan2(j[`calf_${s}`][2] - j[`thigh_${s}`][2], j[`thigh_${s}`][1] - j[`calf_${s}`][1]) * 180) / Math.PI
        const p = H.snapshot().player
        rows.push({ knee: Math.max(knee('l'), knee('r')), split: Math.abs(knee('l') - knee('r')), hands: Math.hypot(j.hand_l[0] - j.hand_r[0], j.hand_l[2] - j.hand_r[2]), foot: Math.min(j.ball_l[1], j.ball_r[1]) - H.groundHere(p.x, p.z).h })
      }
      H.hold({ yaw: 0 })
      return rows
    }
  }, { earth: 'stone', water: 'tide', fire: 'flame', air: 'gale' }[side])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  const B = (f, a) => page.evaluate(f, a)
  await B((el) => {
    window.__bastions.startMode(el, { mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe: el === 'water' ? 'earth' : 'water', rounds: 3, standoff: false, dojo: null } })
  }, side)
  await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(async () => {
    const H = window.__bastions
    H.skipIntro()
    H.freezeSim(true)
    for (let i = 0; i < 80; i++) {
      const d = H.duelInfo()
      if (H.snapshot().state === 'play' && !H.flow().countdown && d.phase === 'fight' && !d.standoff) break
      H.skipIntro()
      H.advanceSim(0.2)
      await new Promise((r) => requestAnimationFrame(r))
    }
    H.freezeSim(false)
    H.filmLook(true)
    window.__ready = async () => {
      // (some features go by the frames that are drawn)
      H.filmLook(false)
      H.hold({ yaw: 0 })
      for (let i = 0; i < 6; i++) await new Promise((r) => requestAnimationFrame(r))
      H.filmLook(true)
      H.stillFoes(999, true)
      H.duelHeal()
      // (room to run: past the foe the figure would turn round to them)
      H.warp(0, -12)
      H.warpFoe(0, 14)
      H.hold({ yaw: 0 })
      H.playOut(1.2, 1 / 60)
    }
  })
  for (const [what, forward] of [['on the spot', 0], ['out of a run', 1]]) {
    await B(() => window.__ready())
    const rows = await B((f) => window.__jump(f), forward)
    if (!rows) { say(`${what}: the body is found`, false); continue }
    const air = rows.filter((r) => r.foot > 0.35)
    // (the first ticks are still the first jump's, on their way into the second)
    const hands = Math.max(...air.slice(9).map((r) => r.hands))
    const top = air.reduce((a, r) => (r.foot > a.foot ? r : a))
    const last = air.at(-1).knee
    const low = Math.min(...rows.slice(-20).map((r) => r.foot))
    say(`${what}: the arms are not flung out`, hands < 0.95, `hands at most ${(hands * 100).toFixed(0)} cm apart`)
    say(`${what}: a knee drives up`, top.knee > 65 && top.split > (forward ? 85 : 55), `${top.knee.toFixed(0)} deg at the top, the thighs ${top.split.toFixed(0)} apart`)
    say(`${what}: the legs reach for the ground`, last < 42, `knee in front at ${last.toFixed(0)} deg just before it`)
    say(`${what}: up and down again`, air.length > 25 && low < 0.1, `${air.length} ticks in the air`)
  }
  if (env.OUT) {
    fs.mkdirSync(env.OUT, { recursive: true })
    await B(() => window.__ready())
    const strip = await B(() => {
      const H = window.__bastions
      const c = [...document.querySelectorAll('canvas')].sort((x, y) => y.width * y.height - x.width * x.height)[0]
      const out = document.createElement('canvas')
      out.width = 230 * 9
      out.height = 260
      H.hold({ yaw: 0 })
      H.act('jump')
      H.playOut(0.3, 1 / 60)
      H.act('jump')
      for (let i = 0; i < 9; i++) {
        H.playOut(5 / 60 - 1e-5, 1 / 60)
        const p = H.snapshot().player
        const y = Math.max(H.groundHere(p.x, p.z).h, p.y)
        H.pinCamera([p.x + 2.5, y + 1.3, p.z + 1.6], [p.x, y + 1.15, p.z])
        H.frameCost(1, false, H.filmClock())
        out.getContext('2d').drawImage(c, 0, 0, c.width, c.height, i * 230, 0, 230, 260)
      }
      H.pinCamera(null)
      return out.toDataURL('image/jpeg', 0.92)
    })
    fs.writeFileSync(path.join(env.OUT, `${name}-strip.jpg`), Buffer.from(strip.split(',')[1], 'base64'))
    await page.setViewportSize({ width, height })
    await B(() => window.__ready())
    await B(async () => {
      const H = window.__bastions
      H.hold({ yaw: 0, forward: 1 })
      H.playOut(0.5, 1 / 60)
      H.act('jump')
      H.playOut(0.3, 1 / 60)
      H.act('jump')
      H.playOut(21 / 60, 1 / 60)
      H.freezeSim(true)
      H.frameCost(1, false, H.filmClock())
    })
    await page.screenshot({ path: path.join(env.OUT, `${name}-page.jpg`), type: 'jpeg', quality: 88 })
  }
  say('no errors', !errors.length, [...new Set(errors)].join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })

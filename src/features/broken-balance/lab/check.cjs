// A broken Balance in the built game (npm run build first), in a duel, measured on the bones that are drawn: the opponent's
// arms hang while they cannot act, and the player's blows are seen again after a break of their own. PASS / FAIL, about a minute.
//   node src/features/broken-balance/lab/check.cjs
// env: ROOT=<folder> (dist; with BEFORE=1 a build without the feature, which only prints), SIDE and FOE earth | water | fire | air,
//   VIEW=WxH (844x390), OUT=<folder> for pictures: the break from the side, and the page as it is played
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
const foe = env.FOE || (side === 'earth' ? 'water' : 'earth')
const [width, height] = (env.VIEW || '844x390').split('x').map(Number)
const name = `${side}-${foe}-${width}x${height}${env.BEFORE ? '-before' : ''}`
let bad = 0
const say = (what, ok, more = '') => {
  if (!ok && !env.BEFORE) bad++
  console.log(env.BEFORE ? 'WAS ' : ok ? 'PASS' : 'FAIL', `${name}: ${what}`, more)
}

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width: 250, height: 250 }, serviceWorkers: 'block', isMobile: true, hasTouch: true })).newPage()
  page.setDefaultTimeout(150000)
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
    /** joints of whoever stands at `at`, metres over the ground; null while they are not drawn (the hero blinks after a stun) */
    window.__joints = (at) => {
      const H = window.__bastions
      let hips = null
      let near = 1.2
      for (const s of scenes) s.traverse((o) => {
        if (o.name !== 'pelvis') return
        for (let t = o; t; t = t.parent) if (!t.visible) return
        o.updateWorldMatrix(true, false)
        const e = o.matrixWorld.elements
        const d = Math.hypot(e[12] - at.x, e[14] - at.z)
        if (d < near) { near = d; hips = o }
      })
      if (!hips) return null
      const y = H.groundHere(at.x, at.z).h
      return Object.fromEntries(['pelvis', 'Head', 'hand_l', 'hand_r'].map((n) => {
        const b = n === 'pelvis' ? hips : hips.getObjectByName(n)
        b.updateWorldMatrix(true, false)
        const e = b.matrixWorld.elements
        return [n, [e[12], e[13] - y, e[14]]]
      }))
    }
    window.__tick = () => window.__bastions.playOut(1 / 60 - 1e-5, 1 / 60)
    window.__ready = async (gap) => {
      const H = window.__bastions
      // (some features go by the frames that are drawn)
      H.filmLook(false)
      H.pinCamera(null)
      H.hold({ yaw: 0 })
      for (let i = 0; i < 6; i++) await new Promise((r) => requestAnimationFrame(r))
      H.filmLook(true)
      H.stillFoes(999, true)
      H.duelHeal()
      H.warp(6, -14)
      H.warpFoe(6, -14 + gap)
      H.playOut(2.5, 1 / 60)
    }
    /** a blow from the front that breaks the foe's Balance; `shots`: pictures from the side, at these ticks */
    window.__break = (shots) => {
      const H = window.__bastions
      const { id } = H.duelInfo().foe
      const c = [...document.querySelectorAll('canvas')].sort((x, y) => y.width * y.height - x.width * x.height)[0]
      const sheet = document.createElement('canvas')
      sheet.width = 200 * shots.length
      sheet.height = 250
      H.labStrike(id, H.element ?? 'fire', false, 3)
      const got = { broke: H.labBreak(id), guard: [], head: [], strip: '' }
      for (let i = 0; i < 160; i++) {
        window.__tick()
        const at = H.duelInfo().foe
        const j = window.__joints(at)
        if (j) {
          got.guard.push(Math.max(j.hand_l[1], j.hand_r[1]) - j.pelvis[1])
          got.head.push(j.Head[1])
        }
        const n = shots.indexOf(i)
        if (n < 0) continue
        const y = H.groundHere(at.x, at.z).h
        H.pinCamera([at.x + 2.6, y + 1.15, at.z - 1.5], [at.x, y + 0.9, at.z])
        H.frameCost(1, false, H.filmClock())
        sheet.getContext('2d').drawImage(c, c.width * 0.1, 0, c.width * 0.8, c.height, n * 200, 0, 200, 250)
      }
      H.pinCamera(null)
      if (shots.length) got.strip = sheet.toDataURL('image/jpeg', 0.92)
      return got
    }
    /** the player strikes, right after a break of their own or fresh: how far ahead of the hips a hand gets (cm), and
     *  whether the game says they struck */
    window.__blow = (broken) => {
      const H = window.__bastions
      const { id } = H.duelInfo().player ?? H.snapshot().player
      const broke = broken && H.labBreak(id)
      for (let i = 0; i < 78; i++) { H.hold({ yaw: 0 }); window.__tick() }
      let far = 0
      let struck = 0
      for (let i = 0; i < 60; i++) {
        H.hold({ yaw: 0, attack: i % 12 < 3 })
        window.__tick()
        if (H.punchInfo().step >= 0) struck++
        const j = window.__joints(H.snapshot().player)
        if (j) far = Math.max(far, (j.hand_l[2] - j.pelvis[2]) * 100, (j.hand_r[2] - j.pelvis[2]) * 100)
      }
      H.hold({ yaw: 0 })
      return { broke, struck, far }
    }
  }, { earth: 'stone', water: 'tide', fire: 'flame', air: 'gale' }[side])
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([el, foe]) => void window.__bastions.startMode(el, { mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 3, standoff: false, dojo: null } }), [side, foe])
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
  })
  if (env.OUT) fs.mkdirSync(env.OUT, { recursive: true })
  const cm = (m) => `${Math.round(m * 100)} cm`

  await B(() => window.__ready(2.2))
  const r = await B((shots) => window.__break(shots), env.OUT ? [2, 14, 30, 50, 75, 100, 118, 128, 145] : [])
  const held = r.guard.slice(30, 100)
  say('the Balance breaks', r.broke)
  say('their hands hang at the hips while they cannot act', Math.max(...held) < 0.15, `the higher one ${cm(Math.min(...held))} to ${cm(Math.max(...held))} over the hips`)
  say('once down they stay down', Math.max(...r.head.slice(30, 100)) - Math.min(...r.head.slice(30, 100)) < 0.12, `head ${cm(Math.min(...r.head.slice(30, 100)))} to ${cm(Math.max(...r.head.slice(30, 100)))}`)
  say('and have their guard back after it', r.guard.at(-1) > 0.12, cm(r.guard.at(-1)))
  if (env.OUT) fs.writeFileSync(path.join(env.OUT, `${name}.jpg`), Buffer.from(r.strip.split(',')[1], 'base64'))

  // (told by `hold`, every other row of presses counts as a button that is still held, break or no break: then once more)
  const blow = async (broken) => {
    for (let n = 0; ; n++) {
      await B(() => window.__ready(1.6))
      const r = await B((b) => window.__blow(b), broken)
      if (r.struck > 0 || n === 2) return r
    }
  }
  const well = await blow(false)
  const back = await blow(true)
  say('after a break of your own your blows are seen', back.broke && back.struck > 20 && well.struck > 20 && back.far > well.far - 8,
    `hand ${Math.round(back.far)} cm ahead of the hips, ${Math.round(well.far)} for a fighter who was not broken; striking in ${back.struck} and ${well.struck} of 60 ticks`)

  if (env.OUT) {
    await page.setViewportSize({ width, height })
    await B(() => window.__ready(2.2))
    await B(() => {
      const H = window.__bastions
      const { id } = H.duelInfo().foe
      H.labStrike(id, 'fire', false, 3)
      H.labBreak(id)
      H.playOut(1.1, 1 / 60)
      H.freezeSim(true)
      H.frameCost(1, false, H.filmClock())
    })
    await page.screenshot({ path: path.join(env.OUT, `${name}-page.jpg`), type: 'jpeg', quality: 88 })
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 500)); process.exit(1) })

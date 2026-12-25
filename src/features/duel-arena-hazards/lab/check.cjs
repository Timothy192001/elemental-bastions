// The floor's reactions in the built game (npm run build first): PASS / FAIL and pictures.
// env: ELEMENT (fire), FOE (earth), MODE (duel), SIZE=2 / 3 (a team duel, through the menu), QUALITY (low), PHONE=1 (844x390 touch),
// UPRIGHT=1 (390x844), TIME (a time of day), OUT=<folder>, ROOT (dist)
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
const element = env.ELEMENT || 'fire'
const foe = env.FOE || 'earth'
const mode = env.MODE || 'duel'
const team = Number(env.SIZE || 1)
const KIND = { fire: 0, water: 1, earth: 2, air: 3 }
const touch = !!(env.PHONE || env.UPRIGHT)
const size = env.UPRIGHT ? { width: 390, height: 844 } : env.PHONE ? { width: 844, height: 390 } : { width: 960, height: 600 }
const name = `${mode}${team > 1 ? team : ''}-${element}-${foe}`
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${name}: ${what}`, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: size, serviceWorkers: 'block', ...(touch ? { isMobile: true, hasTouch: true } : {}) })
  const page = await ctx.newPage()
  page.setDefaultTimeout(170000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || (/THREE\./.test(m.text()) && !/KHR_parallel|already non-indexed/.test(m.text()))) errors.push(m.text().slice(0, 900)) })
  await page.addInitScript((q) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
    // our own clock: frames as long as we say
    const raf = window.requestAnimationFrame.bind(window)
    let [t, was] = [0, 0]
    window.pace = null
    window.requestAnimationFrame = (go) => raf((now) => { if (now !== was) t = window.pace === null ? now : t + window.pace; was = now; go(t) })
    // (three.js tells whoever listens here of every scene it makes)
    window.scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) window.scenes.push(e.detail) })
    window.drawn = []
    window.floor = () => {
      let spots = null, motes = null
      for (const s of window.scenes) s.traverse((o) => {
        if (o.name === 'arena-floor-spots') spots = o
        if (o.name === 'arena-floor-motes') motes = o
      })
      if (!spots) return null
      for (const o of [spots, motes]) if (!o.told) { o.told = true; o.onAfterRender = () => void window.drawn.push(o.name) }
      const a = spots.geometry.attributes.aSpot
      const kinds = [0, 0, 0, 0]
      for (let i = 0; i < spots.count; i++) if (a.getY(i) > 0) kinds[a.getZ(i)]++
      return { on: spots.visible, count: spots.count, kinds }
    }
  }, env.QUALITY || 'low')
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  const floor = () => page.evaluate(() => window.floor())
  const frames = (n, s = 1 / 30) => page.evaluate(([k, s]) => new Promise((go) => {
    window.pace = s * 1000
    const f = () => { if (k-- > 0) requestAnimationFrame(f); else { window.pace = 0; go() } }
    requestAnimationFrame(f)
  }), [n, s])
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${name}-${n}.jpg`), type: 'jpeg', quality: 90 })
  }
  say('nothing in the menu', !(await floor()))

  if (team > 1) {
    await page.evaluate(() => window.__bastions.menuMode('duel'))
    await page.evaluate(() => document.querySelector('.ebq-start').click())
    await page.waitForSelector(`.ebtm-card[data-size="${team}"]`, { state: 'attached' })
    await page.evaluate((n) => document.querySelector(`.ebtm-card[data-size="${n}"]`).click(), team)
  } else {
    const map = { duel: 'ruined-plain', trial: 'drowned-field', trial2: 'tide-meadow' }[mode]
    await page.evaluate(([e, mode, map, foe]) => { void window.__bastions.startMode(e, { mode, map, duel: { foe, rounds: 3, standoff: false, dojo: null } }) }, [element, mode, map, foe])
  }
  await page.waitForFunction(() => { const i = window.__bastions.loadInfo(); return !i.up && !i.hold && window.__bastions.duelInfo().active }, null, { polling: 300 })
  await page.evaluate((time) => {
    const h = window.__bastions
    if (time) h.timeOfDay(time)
    h.skipIntro()
  }, env.TIME)
  await page.waitForFunction(() => window.__bastions.state === 'play', null, { polling: 100 })
  await page.evaluate(() => { const h = window.__bastions; h.stillFoes(999); h.freezeSim(true); for (let i = 0; i < 40 && h.duelInfo().phase !== 'fight'; i++) h.advanceSim(0.25) })
  await frames(12)
  let f = await floor()
  say('there before the first clash, and asleep', f && !f.on && f.count === 0, JSON.stringify(f))
  const buttons = () => page.evaluate(() => document.querySelectorAll('button').length)
  const programs = () => page.evaluate(() => window.__bastions.programList().filter((p) => /arena-floor/.test(JSON.stringify(p))).length)
  const all = () => page.evaluate(() => window.__bastions.programList().length)
  const [b0, p0, o0] = [await buttons(), await all(), await programs()]
  const trail = [p0]
  // the two stand by each other and trade a blow; then the camera looks at the floor between them
  const kinds = await page.evaluate(() => {
    const h = window.__bastions
    const { player: p } = h.duelInfo()
    const w = h.warpFoe(p.x + 2.6, p.z)
    h.pinCamera([p.x + 1.3, 4.6, p.z + 6.5], [p.x + 1.3, 0.2, p.z + 0.2])
    return { mine: h.snapshot().element, theirs: h.fighterSpots().find((s) => s.id === w.id).f, foe: w.id }
  })
  await frames(6)
  trail.push(await all())
  await page.evaluate((id) => { const h = window.__bastions; h.labStrike(id, null, false, 14); h.hurtPlayer(14, 0) }, kinds.foe)
  await frames(5)
  trail.push(await all())
  f = await floor()
  const [m, t] = [f?.kinds[KIND[kinds.mine]], f?.kinds[KIND[kinds.theirs]]]
  say('the floor answers in both elements, as much in one as in the other', f?.on && m > 0 && m === t && f.count === m + t, JSON.stringify([kinds, f]))
  await frames(12)
  await page.evaluate(() => { window.drawn = []; window.pictures = 0; const s = window.scenes.find((s) => s.getObjectByName('arena-floor-spots')); const was = s.onAfterRender; s.onAfterRender = (...a) => { window.pictures++; was.apply(s, a) } })
  await frames(4)
  const drawn = await page.evaluate(() => ({ spots: window.drawn.filter((n) => /spots/.test(n)).length, motes: window.drawn.filter((n) => /motes/.test(n)).length, pictures: window.pictures }))
  say('two draw calls a picture', drawn.pictures > 3 && drawn.spots === drawn.pictures && drawn.motes === drawn.pictures, JSON.stringify(drawn))
  await shot('screen')
  await page.evaluate(() => { const { player: p } = window.__bastions.duelInfo(); window.__bastions.pinCamera([p.x + 1.3, 2.9, p.z + 4.2], [p.x + 1.3, 0, p.z + 0.4]) })
  const css = await page.addStyleTag({ content: '#hud, #hud *, body > button, #touch, .ebe, [class^=ebhf] { visibility: hidden !important }' })
  await frames(1)
  await shot('early')
  await frames(24)
  await shot('late')
  await css.evaluate((e) => e.remove())
  trail.push(await all())
  say('no program of ours is made by a clash', (await programs()) === o0, `${o0} -> ${await programs()}; the game's: ${trail.join(' -> ')}`)
  say('no button added', (await buttons()) === b0)
  await frames(45, 0.1)
  f = await floor()
  say('asleep again, and nothing is drawn', f && !f.on && f.count === 0, JSON.stringify(f))
  await page.evaluate(() => { window.pace = null; window.__bastions.freezeSim(false); window.__bastions.pauseAction('quit') })
  await page.waitForFunction(() => window.__bastions.state === 'menu')
  await frames(3)
  say('gone with the match', !(await floor()))
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 5).join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

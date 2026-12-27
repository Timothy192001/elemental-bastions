// Guard timing in the built game (npm run build first): PASS / FAIL and pictures of the bar.
// env: MODE duel | trial2, SIDE earth | water | fire | air, VIEW=WxH, OUT=<folder>, TRIES=1 (each try)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { env } = process
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
const mode = env.MODE || 'duel'
const side = env.SIDE || 'fire'
const [width, height] = (env.VIEW || '844x390').split('x').map(Number)
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', mode, side, `${width}x${height}`, what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: true, hasTouch: true, deviceScaleFactor: env.OUT ? 2 : 1 })).newPage()
  page.setDefaultTimeout(240000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || m.text().includes('ov75')) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(() => {
    // (three.js tells its developer tools of every scene it makes: the way to the field without a hook)
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__scenes = []
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => e.detail.isScene && window.__scenes.push(e.detail))
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', autoBlock: false }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'tide', resources: { gold: 250, essence: 50 } }))
  })
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  const foe = side === 'water' ? 'earth' : 'water'
  await page.evaluate(([el, mode, foe]) => void window.__bastions.startMode(el, { mode, map: 'ruined-plain', teams: 'ffa', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', duel: { foe, rounds: 5, standoff: false, dojo: null } }), [side, mode, foe])
  await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.evaluate(async () => {
    const H = window.__bastions
    for (let i = 0; i < 300; i++) {
      if (H.snapshot().state === 'play' && !H.flow().countdown && H.duelInfo().phase === 'fight') break
      H.skipIntro()
      await new Promise((r) => setTimeout(r, 100))
    }
    H.freezeSim(true)
  })
  const buttons = () => page.evaluate(() => [...document.querySelectorAll('button,[role=button]')].filter((b) => b.getClientRects().length && getComputedStyle(b).visibility !== 'hidden').map((b) => b.id || b.className.split(' ').slice(0, 2).join('.')))
  const before = await buttons()

  /** A blow of the foe's is on its way; Block goes down so long after it was begun, until a parry, a block or a hit is counted. */
  const meet = (wait, shot) => page.evaluate(async ([wait, shot]) => {
    const H = window.__bastions
    const step = (s) => { for (let t = 0; t < s - 1e-6; t += 1 / 60) H.advanceSim(1 / 60 - 1e-6, 1 / 60) }
    H.hold({})
    H.healFoes?.()
    H.setHealth(1)
    step(1.2)
    let swung = false
    for (let i = 0; i < 2400 && !swung; i++) {
      const p = H.snapshot().player
      const f = H.nearestFoe()
      if (i % 20 === 0 && f && Math.hypot(f.x - p.x, f.z - p.z) > 2.2) H.warpFoe(p.x + Math.sin(p.yaw) * 1.7, p.z + Math.cos(p.yaw) * 1.7)
      H.setHealth(1)
      const was = H.punchInfo().foes?.map?.((o) => o.step).join() ?? ''
      const swings = H.botSkill().swings
      step(1 / 60)
      swung = H.botSkill().swings > swings || (H.punchInfo().foes?.map?.((o) => o.step).join() ?? '') !== was
      if (i % 200 === 0) await new Promise((r) => setTimeout(r))
    }
    const sum = () => ({ parried: H.mixInfo().sounds['hit:parried/me'] ?? 0, blocked: H.mixInfo().sounds['hit:blocked/me'] ?? 0, perfect: Math.max(0, ...H.fightInfo().last.filter((e) => e.kind === 'perfect-parry').map((e) => e.t)), hp: H.snapshot().player.hp })
    const a = sum()
    step(wait)
    H.hold({ block: true })
    let how = 'nothing'
    let after = 0
    for (; after < 0.6 && how === 'nothing'; after += 1 / 60) {
      step(1 / 60)
      const b = sum()
      how = b.parried > a.parried ? (b.perfect > a.perfect ? 'perfect' : 'parried') : b.blocked > a.blocked ? 'blocked' : b.hp < a.hp - 1 ? 'hit' : 'nothing'
    }
    step(1 / 60)
    if (!shot) H.hold({})
    return { swung, how, after: +after.toFixed(3) }
  }, [wait, shot])
  // what the feature shows, by its mesh in the field
  const shown = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => {
    const m = window.__scenes.map((s) => s.getObjectByName('guard-timing')).find(Boolean)
    if (!m) return r(null)
    const u = m.material.uniforms
    r({ on: m.visible, lead: +u.uPress.value.x.toFixed(3), word: ['', 'EARLY', 'LATE'][u.uPress.value.y + 1], window: +u.uTime.value.z.toFixed(3), perfect: +u.uTime.value.w.toFixed(3) })
  }))))
  // (a picture takes longer than the bar is up: it is held at its full strength meanwhile)
  const hold = (on) => page.evaluate((on) => {
    const m = window.__scenes.map((s) => s.getObjectByName('guard-timing')).find(Boolean)
    const press = m.material.uniforms.uPress.value
    if (on) {
      Object.defineProperty(m, 'visible', { configurable: true, get: () => true, set() {} })
      Object.defineProperty(press, 'z', { configurable: true, get: () => 1, set() {} })
    } else {
      for (const [o, k, v] of [[m, 'visible', false], [press, 'z', 0]]) Object.defineProperty(o, k, { configurable: true, writable: true, enumerable: true, value: v })
    }
  }, on)
  const seen = {}
  const pictures = env.OUT ? env.OUT : null
  if (pictures) fs.mkdirSync(pictures, { recursive: true })
  const waits = [0, 0.3, 0.1, 0.35, 0.2, 0.05, 0.25, 0.15, 0.4]
  for (let i = 0; i < 60 && !(seen.parried && seen.blocked && seen.late && (seen.perfect || mode === 'trial2')); i++) {
    // (the last one is gone first: only frames take it away, and none are drawn while a blow is waited for)
    for (let k = 0; k < 60 && (await shown())?.on; k++);
    const r = await meet(waits[i % waits.length], !!pictures)
    const bar = await shown()
    if (env.TRIES) console.log(JSON.stringify({ wait: waits[i % waits.length], ...r, bar }))
    if (r.how === 'hit') r.how = bar?.on && bar.word === 'LATE' ? 'late' : 'nothing'
    if (seen[r.how] || r.how === 'nothing' || (r.how === 'blocked' && !bar?.on)) continue
    seen[r.how] = { ...r, bar }
    if (!pictures) continue
    await hold(true)
    await page.screenshot({ path: path.join(pictures, `${mode}-${side}-${width}-${r.how}.png`) })
    await hold(false)
  }
  for (const how of mode === 'trial2' ? ['parried', 'blocked', 'late'] : ['perfect', 'parried', 'blocked', 'late']) {
    const s = seen[how]
    say(`${how}: the bar tells it`, !!s?.bar?.on && (how === 'late' ? s.bar.lead < 0 && s.bar.lead > -0.121 : how === 'blocked' ? s.bar.word === 'EARLY' && s.bar.lead > s.bar.window - 0.031 : !s.bar.word && s.bar.lead <= s.bar.window + 1e-3 && (how !== 'perfect' || s.bar.lead <= s.bar.perfect + 1e-3)), JSON.stringify(s))
  }
  const more = (await buttons()).filter((b) => !before.includes(b))
  // (the game's own Challenge and Break Free, and Trial 2's gauge of the ultimate, come and go)
  say('no button more', more.every((b) => b === 'ebb-challenge' || b === 'ebe-free' || b.startsWith('ebus-gauge')), more.join())
  say('no errors', !errors.length, errors.slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

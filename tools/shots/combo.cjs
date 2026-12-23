// The punch and kick chains (combo.ts) and the element behind every blow (strike-visuals.ts). For each element, in each mode:
//   Punch held on a foe in front: the five blows in order, kicks where the chain has them, every blow with its marks, the
//   foe hurt, the counter up and clear of the other buttons; let go and it starts again; the foe's own chain; and no
//   shader made during the match.
// env: ROOT (dist), PORT (47700), MODES=trial2,siege (or conquest, depth, stand, duel, trial, assault), ELS=earth,water,fire,air,
//   PHONE=1 (844x390 touch), QUALITY (low), SECOND=1 (the bender's other side: Stone, Ice, Lightning, Sky),
//   SHOTS=<folder>: one picture of each blow as it lands, from the side
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')

const env = process.env
const root = path.resolve(__dirname, '../..', env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.webmanifest': 'application/manifest+json' }
const MAPS = { siege: 'bastions', conquest: 'bastions', depth: 'bastions', stand: 'ruined-plain', assault: 'hollow-citadel', duel: 'ruined-plain', trial: 'drowned-field', trial2: 'tide-meadow' }
const PAIRS = ['duel', 'trial', 'trial2']
const KICKS = { earth: [2, 3], water: [2, 3], fire: [2, 3, 4], air: [1, 3, 4] }
let bad = 0
const say = (ok, tag, what, more = '') => {
  if (!ok) bad++
  console.log(`${ok ? 'PASS' : 'FAIL'} ${tag}: ${what} ${typeof more === 'string' ? more : JSON.stringify(more)}`)
}

;(async () => {
  const server = await new Promise((r) => {
    const s = http.createServer((req, res) => {
      let file = path.join(root, decodeURIComponent(req.url.split('?')[0]))
      if (file.endsWith('/')) file += 'index.html'
      if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end() }
      res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' })
      res.end(fs.readFileSync(file))
    }).listen(Number(env.PORT || 47700), '127.0.0.1', () => r(s))
  })
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const phone = !!env.PHONE
  const viewport = phone ? { width: 844, height: 390 } : { width: 1280, height: 800 }
  const page = await (await browser.newContext(phone ? { viewport, isMobile: true, hasTouch: true } : { viewport })).newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message + ' ' + (e.stack || '').split('\n').slice(1, 3).join(' ')))
  page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(m.text().slice(0, 200)) })
  await page.addInitScript((q) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q, comboAssist: false })) // (Combo assist, a phone's default, puts a suitable ender in the fifth blow's place)
  }, env.QUALITY || 'low')
  // (small while nothing is looked at: the drawing is done in software)
  const tiny = { width: 320, height: 180 }
  const cdp = await page.context().newCDPSession(page)
  const size = (v) => cdp.send('Emulation.setDeviceMetricsOverride', { ...v, deviceScaleFactor: 1, mobile: phone })
  await size(tiny)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up && window.__bastions.warmed(), null, { timeout: 300000, polling: 200 })
  const B = (f, a) => page.evaluate(f, a)
  const t0 = Date.now()
  const clock = (what) => { if (env.VERBOSE) console.log(`     ${((Date.now() - t0) / 1000).toFixed(1)} s ${what}`) }
// (the page's own frame loop is stopped once a match is up: each software-drawn frame takes a second, so only those looked at are drawn)
  const frames = (n) => B((n) => window.__bastions.frameCost(n, false), n)
  // the page's own loop for a moment: it writes the HUD
  const live = () => B(() => new Promise((r) => { window.__bastions.filmLook(false); let i = 0; const f = () => { if (++i < 4) return void requestAnimationFrame(f); window.__bastions.filmLook(true); r() }; requestAnimationFrame(f) }))
  if (env.SHOTS) fs.mkdirSync(env.SHOTS, { recursive: true })

  for (const mode of (env.MODES || 'trial2,siege').split(',')) for (const el of (env.ELS || 'earth,water,fire,air').split(',')) {
    const tag = `${mode}-${el}${env.SECOND ? '-second' : ''}${phone ? '-phone' : ''}`
    const pair = PAIRS.includes(mode)
    await size(tiny)
    // (as a player would: out to the menu, then the next match)
    await B(() => { const b = window.__bastions; b.filmLook(false); b.freezeSim(false); if (b.snapshot().state !== 'menu') { b.pause(true); b.pauseAction('quit') } })
    await page.waitForFunction(() => window.__bastions.snapshot().state === 'menu', null, { timeout: 60000, polling: 100 })
    await B(([mode, map, el]) => window.__bastions.startMode(el, { mode, map, bender: 'element', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe: el === 'water' ? 'earth' : 'water', rounds: 3, standoff: false, dojo: null } }), [mode, MAPS[mode], el])
    await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { timeout: 600000, polling: 200 })
    clock('loaded')
    await B(() => { window.__bastions.skipIntro(); window.__bastions.freezeSim(true) })
    await B(() => new Promise((r) => { let i = 0; const f = () => (++i > 2 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f) }))
    await B((pair) => {
      const b = window.__bastions
      b.skipIntro()
      if (pair) b.trial2Hold?.(true)
      b.stillFoes(90)
      for (let i = 0; i < 40 && (i < 6 || (b.duelInfo().active && b.duelInfo().phase !== 'fight')); i++) { b.setHealth(1); b.advanceSim(0.25) }
      if (!b.nearestFoe()) b.standWave(1)
      for (let i = 0; i < 20 && !b.nearestFoe(); i++) { b.setHealth(1); b.advanceSim(0.5) }
      b.filmLook(true)
      b.stillFoes(90)
    }, pair)
    await frames(3)
    clock('ready ' + (await B(() => window.__bastions.programList().length)))
    // a foe 1.5 m ahead on open ground
    const at = await B((pair) => {
      const b = window.__bastions
      const p = b.punchInfo()
      const yaw = 0.7
      const foe = b.warpFoe(...(pair ? [p.x, p.z] : [30, 12]))
      const f = b.nearestFoe() ?? foe
      b.warp(f.x - Math.sin(yaw) * 1.5, f.z - Math.cos(yaw) * 1.5)
      b.hold({ yaw })
      b.advanceSim(0.1)
      return { ...f, yaw }
    }, pair)
    if (env.SECOND) await B((el) => { const b = window.__bastions; b.trial2Press({ earth: 'earth-block', water: 'ice-wall', fire: 'fire-static', air: 'air-wall' }[el]); b.advanceSim(3) }, el)
    const side = (yaw) => {
      // from the side, on the middle of the two
      const b = window.__bastions, p = b.punchInfo(), f = b.nearestFoe() ?? p
      const x = (p.x + f.x) / 2, z = (p.z + f.z) / 2, d = 4.6
      const cx = x - Math.cos(yaw) * d, cz = z + Math.sin(yaw) * d
      b.pinCamera([cx, 1.7, cz], [x, 1.1, z])
    }
    await frames(2)
    const before = await B(() => window.__bastions.programList())
    if (env.SHOTS) await size(viewport)
    clock('placed ' + (await B(() => window.__bastions.programList().length)))
    // Punch held down, tick by tick
    // (a foe that is let go of now and then strikes back and breaks the chain: once more, then)
    let blows = []
    let counter = null
    for (let go = 0; go < 3 && blows.map((b) => b.step).join('') !== '01234'; go++) {
    if (go) await B((a) => { const b = window.__bastions; b.hold({ yaw: a.yaw }); b.stillFoes(90); for (let i = 0; i < 10; i++) { b.setHealth(1); b.advanceSim(0.25) } }, at)
    blows = []
    while (blows.length < 5) {
      const got = await B((a) => {
        const b = window.__bastions
        const sum = (n) => Object.values(n.strikes.made.blows).reduce((x, y) => x + y, 0) - n.strikes.made.others
        let was = b.punchInfo()
        for (let i = 0; i < 90; i++) {
          b.setHealth(1)
          b.healFoes()
          const f = b.nearestFoe()
          // (one that steps or is knocked out of the chain is put back)
          if (f && Math.hypot(f.x - was.x - Math.sin(a.yaw) * 1.2, f.z - was.z - Math.cos(a.yaw) * 1.2) > 0.6) b.warpFoe(was.x + Math.sin(a.yaw) * 1.4, was.z + Math.cos(a.yaw) * 1.4)
          b.hold({ yaw: a.yaw, attack: true })
          b.advanceSim(1 / 60)
          const now = b.punchInfo()
          if (sum(now) > sum(was) && now.step >= 0) return { step: now.step, kick: now.kick, marks: now.strikes.made.marks - was.strikes.made.marks, dust: now.particles, count: now.count.hits, foe: (() => { const f = b.nearestFoe(); return f ? `${Math.hypot(f.x - now.x, f.z - now.z).toFixed(1)}m ${Math.round(f.hp)}` : '-' })() }
          was = now
        }
        return null
      }, at)
      if (!got) break
      blows.push(got)
      clock(`blow ${got.step}`)
      await frames(1)
      got.clip = await B(() => window.__bastions.punchInfo().clip) // (the clip is picked as the body is drawn)
      if (env.SHOTS) {
        await B((a) => { const b = window.__bastions; b.hold({ yaw: a.yaw, attack: true }); b.advanceSim(0.04) }, at)
        await B(side, at.yaw)
        await frames(2)
        await page.screenshot({ path: path.join(env.SHOTS, `${tag}-${got.step}.jpg`), quality: 84, timeout: 180000 })
      }
    }
    }
    await size(viewport)
    await live()
    counter = await B(() => {
      const c = document.getElementById('ebco')
      if (!c) return null
      const r = c.getBoundingClientRect()
      const hit = []
      for (const sel of ['#vitals', '#topbar', '.ebm-minimap', '.ebc-feed', '#btn-attack', '#btn-jump', '#mute', '#btn-pause', '#ebf-call', '#ebd-hud', '#ebb-target', '.ebe-hud button', '#ebr-cards']) for (const e of document.querySelectorAll(sel)) {
        const q = e.getBoundingClientRect(), s = getComputedStyle(e)
        if (q.width > 2 && q.height > 2 && s.display !== 'none' && s.visibility !== 'hidden' && +s.opacity > 0.05 && q.left < r.right - 1 && q.right > r.left + 1 && q.top < r.bottom - 1 && q.bottom > r.top + 1) hit.push(sel)
      }
      return { text: c.textContent, box: [r.left, r.top, r.right, r.bottom].map(Math.round), on: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, hit, shown: getComputedStyle(c).display !== 'none' && +getComputedStyle(c).opacity > 0.1 }
    })
    // (Combat Depth: a foe whose Balance breaks on the way is finished with an Ending Strike instead)
    const steps = blows.map((b) => b.step).join('')
    const ended = mode === 'depth' && steps.startsWith('0123')
    say(steps === '01234' || ended, tag, 'five blows in order', blows.map((b) => `${b.step}${b.kick ? 'K' : 'P'} ${b.clip}`).join(' | '))
    say(JSON.stringify(blows.filter((b) => b.kick).map((b) => b.step)) === JSON.stringify(KICKS[el]), tag, 'kicks where the chain has them')
    say(blows.length === 5 && blows.every((b) => b.marks >= 1 && b.dust > 0), tag, 'the element behind every blow', blows.map((b) => `${b.marks} marks, ${b.dust} particles`).join(' | '))
    say(Math.max(...blows.map((b) => b.count), 0) >= 4, tag, 'the counter counts', blows.map((b) => `${b.count} (${b.foe})`).join(' '))
    say(counter?.shown && counter.on && !counter.hit.length, tag, 'the counter shows, clear of the rest', counter)
    clock('counted')
    const dealt = await B(() => Math.round(window.__bastions.punchInfo().count.damage))
    say(dealt > 0, tag, 'the foe is hurt', String(dealt))
    if (env.SHOTS) { await B(() => window.__bastions.pinCamera(null)); await live(); await page.screenshot({ path: path.join(env.SHOTS, `${tag}-hud.jpg`), quality: 84, timeout: 180000 }) }
    await size(tiny)
    // let go, and it starts again with the first
    const again = await B((a) => { const b = window.__bastions; b.hold({ yaw: a.yaw }); b.advanceSim(2.4); const gone = b.punchInfo().count.over >= 0; b.hold({ yaw: a.yaw, attack: true }); b.advanceSim(0.1); const s = b.punchInfo().step; b.hold({ yaw: a.yaw }); b.advanceSim(1); return { gone, step: s } }, at)
    say(again.step === 0 && again.gone, tag, 'let go, it starts again', again)
    clock('foes ' + (await B(() => window.__bastions.programList().length)))
    // the foes' chains
    const foes = await B(([pair]) => {
      const b = window.__bastions
      b.hold({})
      b.stillFoes(0)
      if (pair) b.trial2Hold?.(false)
      const seen = new Set()
      const m0 = b.punchInfo().strikes.made.others
      for (let i = 0; i < 60 * 60 && !([...seen].some((q) => q > 0) && i > 300 && b.punchInfo().strikes.made.others > m0); i++) {
        b.setHealth(1)
        b.healFoes()
        if (i % 120 === 0) { const f = b.nearestFoe(), p = b.punchInfo(); if (f && Math.hypot(f.x - p.x, f.z - p.z) > 3.5) b.warp(f.x - 1.4, f.z) }
        b.advanceSim(1 / 60)
        for (const f of b.punchInfo().foes) seen.add(f.step)
      }
      return { steps: [...seen].sort(), blows: b.punchInfo().strikes.made.others - m0 }
    }, [pair])
    say(foes.steps.some((s) => s > 0) && foes.blows > 0, tag, 'the others chain too, with their element', foes)
    const list = await B(() => window.__bastions.programList())
    const late = list.filter((n) => !before.includes(n))
    say(!late.length, tag, 'no shader made in the match', late.map((n) => n.slice(0, 90)))
  }
  say(!errors.length, 'page', 'no errors', errors.slice(0, 4))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', String(e).slice(0, 600)); process.exit(1) })

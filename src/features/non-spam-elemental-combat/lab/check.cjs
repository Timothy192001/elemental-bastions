// The feature in the built game (npm run build first): PASS / FAIL and pictures. Several can run side by side.
// env: MODE=duel / trial / trial2 / depth, SIDE=earth / fire / water / air, PHONE=1 (844x390), UPRIGHT=1 (390x844),
//   QUALITY (low), OUT=<folder>, ROOT (dist)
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
const mode = env.MODE || 'duel'
const side = env.SIDE || 'fire'
const faction = { earth: 'stone', water: 'tide', fire: 'flame', air: 'gale' }
const foe = side === 'fire' ? 'water' : 'fire'
const touch = !!(env.PHONE || env.UPRIGHT)
const size = env.UPRIGHT ? { width: 390, height: 844 } : env.PHONE ? { width: 844, height: 390 } : { width: 960, height: 600 }
const t0 = Date.now()
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(((Date.now() - t0) / 1000).toFixed(0).padStart(3), ok ? 'PASS' : 'FAIL', `${mode} ${side}: ${what}`, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: size, serviceWorkers: 'block', ...(touch ? { isMobile: true, hasTouch: true } : {}) })
  const page = await ctx.newPage()
  page.setDefaultTimeout(170000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 400)) })
  await page.addInitScript(([f, q]) => {
    // our own clock: a thirtieth a drawn frame, however long one takes to draw here
    const raf = window.requestAnimationFrame.bind(window)
    let [t, was] = [0, 0]
    window.pace = null
    window.requestAnimationFrame = (go) => raf((now) => {
      if (now !== was) t = window.pace === null ? now : t + window.pace
      was = now
      go(t)
    })
    // programs made, and which of them is the ring's (by its own attribute)
    const gl = WebGL2RenderingContext.prototype
    window.gl = { made: 0, mine: 0 }
    const link = gl.linkProgram
    gl.linkProgram = function (p) { window.gl.made++; if (this.getAttachedShaders(p).some((x) => /aHot/.test(this.getShaderSource(x)))) window.gl.mine++; return link.call(this, p) }
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q, comboAssist: false }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, [faction[side], env.QUALITY || 'low'])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  const map = { duel: 'ruined-plain', trial: 'drowned-field', trial2: 'tide-meadow' }[mode]
  await page.evaluate(([e, m, map, foe]) => { void window.__bastions.startMode(e, { mode: m, ...(map ? { map, duel: { foe, rounds: 3, standoff: false, dojo: null } } : {}) }) }, [side, mode, map, foe])
  await page.waitForFunction(() => { const i = window.__bastions.loadInfo(); return !i.up && !i.hold }, null, { polling: 300 })
  await page.evaluate(async (m) => {
    const h = window.__bastions
    window.pace = 1000 / 30
    h.freezeSim(true); h.autoBlock(false)
    // through the fly-in, the count and "Round 1" (they pass in drawn frames)
    const on = () => h.snapshot().state === 'play' && !h.flow().countdown && (m === 'depth' || (h.duelInfo().phase === 'fight' && !(h.combatInfo().player.stunT > 0)))
    for (let i = 0; i < 90 && !on(); i++) { h.skipIntro(); h.advanceSim(0.1); await new Promise((r) => requestAnimationFrame(r)) }
    if (m === 'depth') { h.labQuiet(); h.clearFoes?.() } else h.stillFoes(999)
    if (m === 'trial2') h.trial2Hold(true)
    window.T = 1 / 60
    /** `ticks` ticks; press(i, step, t) says whether Punch is down. What the foe lost, blow by blow. */
    window.play = async (ticks, press, block) => {
      const out = { steps: [], lost: [], low: 1e9, stamina: [] }
      h.healFoes?.()
      let [step, t, hp] = [-1, 0, h.nearestFoe()?.hp ?? 0]
      for (let i = 0; i < ticks; i++) {
        h.hold({ attack: !!press(i, step, t), block: !!block?.(i), yaw: window.yaw ?? 0 })
        h.advanceSim(window.T, window.T)
        // (the game keeps part of its rules in the drawn frame)
        if (i % 2) await new Promise((r) => requestAnimationFrame(r))
        const s = h.punchInfo().step
        // (nobody is shoved out of reach)
        if (s !== step && window.keep) { const p = h.snapshot().player; h.warpFoe(p.x + Math.sin(window.yaw) * 1.5, p.z + Math.cos(window.yaw) * 1.5) }
        if (s !== step) { if (s >= 0) out.steps.push([s, i]); t = 0 } else t += window.T
        step = s
        const now = h.nearestFoe()?.hp ?? 0
        if (now < hp - 0.5) out.lost.push([i, +(hp - now).toFixed(1)])
        hp = now
        // (nobody goes down in the middle of it)
        if (hp < 90) { h.healFoes?.(); hp = h.nearestFoe()?.hp ?? 0 }
        h.setHealth(1)
      }
      h.hold({ yaw: window.yaw ?? 0 })
      return out
    }
    window.near = (d = 1.5) => {
      const p = h.snapshot().player
      window.yaw = 0
      window.keep = true
      h.warpFoe(p.x, p.z + d); h.healFoes?.(); h.setHealth(1); h.hold({ yaw: 0 })
    }
  }, mode)
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    await page.screenshot({ path: path.join(env.OUT, `${mode}-${side}-${n}${env.UPRIGHT ? '-upright' : touch ? '-phone' : ''}.jpg`), type: 'jpeg', quality: 88 })
  }
  const B = (f, a) => page.evaluate(f, a)
  if (mode === 'depth') await B((e) => { const h = window.__bastions; h.spawnDummy(e, 'stand', 1.5, 400, 'samurai'); h.advanceSim(0.3) }, foe)
  const made = await B(() => ({ ...window.gl }))
  say('the ring\'s program is made behind the loading screen', made.mine > 0, JSON.stringify(made))

  // one press as each blow lands
  const HIT = { earth: [0.24, 0.26, 0.28, 0.32, 0.46], fire: [0.16, 0.16, 0.2, 0.23, 0.34], air: [0.16, 0.2, 0.16, 0.26, 0.26], water: [0.2, 0.2, 0.27, 0.24, 0.36] }[side]
  await B(() => window.near())
  const timed = await B((HIT) => { let last = -2, n = 0; return play(110, (i, s, t) => { if (i === 0) return true; if (s >= 0 && s !== last && t >= HIT[s] + 0.03 && n < 2) { last = s; n++; return true } return false }) }, HIT)
  const dmg = (r) => r.lost.map((l) => l[1]).join('/')
  say('three presses in time are three blows', timed.steps.length === 3, JSON.stringify(timed.steps) + ' ' + dmg(timed))
  await B(() => { window.__bastions.healFoes(); window.__bastions.advanceSim(1.6); window.near() })
  // the same, stopped as the third lands
  await B(([HIT, ticks]) => { let last = -2, n = 0; return play(ticks, (i, s, t) => { if (i === 0) return true; if (s >= 0 && s !== last && t >= HIT[s] + 0.03 && n < 2) { last = s; n++; return true } return false }) }, [HIT, (timed.steps[2]?.[1] ?? 50) + Math.round(HIT[timed.steps[2]?.[0] ?? 2] * 60) + 3])
  await shot('1-flow')
  await B(() => { window.__bastions.healFoes(); window.__bastions.advanceSim(1.6); window.near() })
  // hammered: ten presses a second
  const mashed = await B(() => play(170, (i) => i % 6 < 3))
  // (like for like: how long the second blow lasts; the first is thrown before the hands are hot)
  const second = (r) => { const i = r.steps.findIndex((l) => l[0] === 1); return i >= 0 && r.steps[i + 1] ? r.steps[i + 1][1] - r.steps[i][1] : 0 }
  say('hammering is slower', second(mashed) > second(timed) * 1.2, `the second blow ${second(timed)} against ${second(mashed)} ticks, ${JSON.stringify(mashed.steps)}`)
  const sum = (r) => r.lost.reduce((a, l) => a + l[1], 0)
  // (in depth the elements' reactions add blows of their own)
  if (mode !== 'depth') say('... and weaker, blow for blow', sum(mashed) / Math.max(1, mashed.steps.length) < (sum(timed) / timed.steps.length) * 0.8, `${dmg(timed)} against ${dmg(mashed)}`)
  await shot('2-mashed')

  // held
  await B(() => { window.__bastions.healFoes(); window.__bastions.advanceSim(2.5); window.near(2) })
  const stamina = () => B(() => window.__bastions.trial2Info()?.me?.stamina ?? null)
  const before = await stamina()
  const holding = await B(() => play(55, () => true))
  await B(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const bar = await B(() => document.querySelector('.ebch')?.classList.contains('on') ?? false)
  say('held: one blow, then the stance and its bar', holding.steps.length === 1 && bar, `${JSON.stringify(holding.steps)} bar ${bar}`)
  await shot('3-charging')
  await B(() => play(45, () => true))
  const after = await stamina()
  say('the charge drinks stamina', before === null || after < before - 15, `${before} -> ${after}`)
  await B(() => { const h = window.__bastions, p = h.snapshot().player; h.warpFoe(p.x, p.z + 2) })
  const let_ = await B(() => play(16, () => false))
  await shot('4-released')
  const rest = await B(() => play(60, (i) => i === 2))
  // (against the chain's plain blow: the fifth of a chain is a finisher, and may be harder still)
  say('let go: worth more than one and a half plain blows', sum(let_) > 1.5 * timed.lost[0][1], `${dmg(let_)} then ${dmg(rest)}`)

  if (mode === 'depth') {
    // a guard stops a strike, and not a guard-break
    await B((e) => { const h = window.__bastions; h.advanceSim(2); window.keep = false; h.clearFoes?.(); h.spawnDummy(e, 'block', 1.6, 400, 'samurai'); h.advanceSim(0.6); h.combatLog(true) }, foe)
    await B(() => play(30, (i) => i === 0))
    const light = await B(() => window.__bastions.combatLog(true).map((e) => e.kind))
    say('a guard beats a strike', light.includes('blocked') || light.includes('parried'), light.join())
    await B(() => play(85, () => true))
    const broke = await B(async () => { const a = await play(30, () => false); return { lost: a.lost, log: window.__bastions.combatLog(true).map((e) => e.kind), stun: window.__bastions.combatInfo().target?.stunT } })
    say('a guard-break beats a guard', broke.lost.length > 0 && broke.log.includes('hit'), JSON.stringify(broke))
    await shot('5-broken')
  }
  const end = await B(() => ({ ...window.gl }))
  say('no program was made for it in the fight', end.mine === made.mine, `${end.made - made.made} of others`)
  say('no errors', errors.length === 0, errors.slice(0, 3).join(' | '))
  if (env.DEBUG) console.log(JSON.stringify(await B(() => { const f = window.__ns?.now?.fight; return f && { made: f.made, level: f.flow.level, heat: f.flow.heat, held: f.held.phase } })))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(2) })

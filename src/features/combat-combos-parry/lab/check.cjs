// The feature in the built game (npm run build first): PASS / FAIL and pictures. Runs of several modes can go side by side.
// env: MODE=duel / trial / trial2 / siege, SIDE=fire / water / earth / air, PHONE=1 (844x390), UPRIGHT=1 (390x844), QUALITY (low), OUT=<folder>, ROOT (dist)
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
const quality = env.QUALITY || 'low'
const faction = { earth: 'stone', water: 'tide', fire: 'flame', air: 'gale' }
const foe = side === 'fire' ? 'earth' : 'fire'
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
    // our own clock, a sixtieth a frame however long one takes to draw here
    const raf = window.requestAnimationFrame.bind(window)
    let [t, was] = [0, 0]
    window.pace = null
    window.requestAnimationFrame = (go) => raf((now) => {
      if (now !== was) t = window.pace === null ? now : t + window.pace
      was = now
      go(t)
    })
    // our draws, known by the shader's own attributes
    const gl = WebGL2RenderingContext.prototype
    window.gl = { ours: 0, made: 0, mine: 0 }
    const link = gl.linkProgram
    gl.linkProgram = function (p) { window.gl.made++; if (this.getAttachedShaders(p).some((x) => /aWay/.test(this.getShaderSource(x)))) window.gl.mine++; return link.call(this, p) }
    const mine = new WeakMap()
    let now = null
    const use = gl.useProgram
    gl.useProgram = function (p) { now = p; return use.call(this, p) }
    const draw = gl.drawElementsInstanced
    gl.drawElementsInstanced = function (...a) {
      if (now && !mine.has(now)) mine.set(now, this.getAttribLocation(now, 'aWay') >= 0 && this.getAttribLocation(now, 'aTurn') >= 0)
      if (now && mine.get(now)) window.gl.ours++
      return draw.apply(this, a)
    }
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q, comboAssist: false }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, [faction[side], quality])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  if (mode === 'siege') await page.evaluate(([a, b]) => { void window.__bastions.startSiege('attacker', a, b) }, [faction[side], faction[foe]])
  else {
    const map = { duel: 'ruined-plain', trial: 'drowned-field', trial2: 'tide-meadow' }[mode]
    await page.evaluate(([e, m, map, foe]) => { void window.__bastions.startMode(e, { mode: m, map, duel: { foe, rounds: 3, standoff: false, dojo: null } }) }, [side, mode, map, foe])
  }
  await page.waitForFunction(() => { const i = window.__bastions.loadInfo(); return !i.up && !i.hold }, null, { polling: 300 })
  /** frames drawn; our draws in the busiest */
  const frames = (n) => page.evaluate((k) => new Promise((go) => { let most = 0; window.gl.ours = 0; const f = () => { most = Math.max(most, window.gl.ours); window.gl.ours = 0; if (k-- > 0) requestAnimationFrame(f); else go(most) }; requestAnimationFrame(f) }), n)
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${mode}-${side}-${n}${env.UPRIGHT ? '-upright' : touch ? '-phone' : ''}.jpg`), type: 'jpeg', quality: 88 })
  }
  await page.evaluate(() => { window.pace = 1000 / 60 })
  // the fight is on, its clock is ours, the foe stands in front
  if (mode === 'siege') await page.waitForFunction(() => { const h = window.__bastions; h.siegeSkip(); h.skipIntro(); return h.snapshot().state === 'play' }, null, { polling: 100 })
  await page.evaluate((m) => {
    const h = window.__bastions
    h.skipIntro(); h.freezeSim(true); h.autoBlock(false)
    if (m !== 'siege') for (let i = 0; i < 120 && (h.duelInfo().phase !== 'fight' || h.combatInfo().player.stunT > 0); i++) h.advanceSim(0.1)
    else h.advanceSim(1)
    if (m !== 'siege') h.stillFoes(999)
  }, mode)
  const place = () => page.evaluate((m) => {
    const h = window.__bastions
    if (m === 'siege') return
    const { player: p } = h.duelInfo()
    h.warpFoe(p.x, p.z + 1.5); h.hold({ yaw: 0 }); h.healFoes?.()
  }, mode)
  await place()
  say('nothing is drawn before a blow', (await frames(3)) === 0)

  // a parry: Block goes down just as a blow comes in from in front
  if (mode === 'duel' || mode === 'trial') {
    // (the foe is the game's own, let go; nobody's blow may end the round)
    await place()
    await page.evaluate(() => { const h = window.__bastions; h.combatLog(true); h.stillFoes(0) })
    const got = await page.evaluate((foe) => {
      const h = window.__bastions
      const parries = () => h.combatLog().filter((e) => e.kind === 'parried' && e.on === h.duelInfo().player.id).length
      // Block goes down a tenth of a second before the foe's blow lands (combo.ts; a first one is shown longer: duel-pace.ts)
      const at = { fire: [0.16, 0.16, 0.2, 0.23, 0.34], earth: [0.24, 0.26, 0.28, 0.32, 0.46] }[foe]
      let [step, t] = [-1, 0]
      for (let i = 0; i < 3000; i++) {
        if (i % 60 === 0) h.setHealth(1)
        const s = h.punchInfo().foes[0]?.step ?? -1
        t = s === step ? t + 1 / 60 : 0
        step = s
        h.hold({ block: s >= 0 && t > at[s] - 0.1 + (s ? 0 : 0.11), yaw: 0 })
        h.advanceSim(1 / 60, 1 / 60)
        if (parries()) break
      }
      const n = parries()
      h.hold({ yaw: 0 })
      h.advanceSim(1 / 60, 1 / 60)
      return n
    }, foe)
    const flash = await frames(1)
    await shot('1-parry')
    const steps = await page.evaluate(() => {
      const h = window.__bastions
      const seen = []
      for (let i = 0; i < 90; i++) {
        h.hold({ attack: i > 4, yaw: 0 })
        h.advanceSim(1 / 60, 1 / 60)
        const s = h.punchInfo().step
        if (s >= 0 && s !== seen[seen.length - 1]) seen.push(s)
      }
      h.hold({ yaw: 0 })
      return seen
    })
    say('a parry is seen', got > 0 && flash === 1, `${got} ${flash}`)
    say('and the counter goes on into the finisher', steps[0] === 1 && steps[1] === 4, steps.join())
    await page.evaluate(() => { window.__bastions.stillFoes(999); window.__bastions.advanceSim(1) })
    await frames(45)
    await place()
  }

  // Punch held through a chain (the next one waits for a drawn frame: the game's own rule against mashing): which blows of the game's five begin
  const chain = await page.evaluate(() => {
    const h = window.__bastions
    const seen = []
    h.hold({ attack: true, yaw: 0 })
    for (let i = 0; i < 420 && !seen.includes(4) && seen.length < 5; i++) {
      h.advanceSim(1 / 60, 1 / 60)
      const s = h.punchInfo().step
      if (s >= 0 && s !== seen[seen.length - 1]) seen.push(s)
    }
    h.hold({ yaw: 0 })
    return seen
  })
  say('opener, link, finisher', chain.join() === '0,1,4', chain.join())
  await page.evaluate(() => window.__bastions.advanceSim(1))

  // the same, looked at: up to just after the finisher has landed
  await place()
  const programs = await page.evaluate(() => ({ ...window.gl }))
  const to = (step, after) => page.evaluate(([step, after]) => {
    const h = window.__bastions
    h.hold({ attack: true, yaw: 0 })
    let n = 0
    for (let i = 0; i < 200; i++) {
      h.advanceSim(1 / 60, 1 / 60)
      if (h.punchInfo().step === step && ++n >= after * 60) break
    }
    h.hold({ yaw: 0 })
    return h.punchInfo().step
  }, [step, after])
  const HIT = { fire: 0.34, water: 0.36, earth: 0.46, air: 0.26 }[side]
  await to(1, { fire: 0.16, water: 0.2, earth: 0.26, air: 0.2 }[side] + 0.03)
  const link = await frames(1)
  await shot('2-link')
  await to(4, HIT + 0.03)
  const end = await frames(1)
  await shot('3-finisher')
  if (mode !== 'siege') say('the link and the finisher are seen, in one draw', link === 1 && end === 1, `${link} ${end}`)
  else say('the finisher is seen, in one draw', end === 1, `${link} ${end}`)
  const made = await page.evaluate(() => ({ ...window.gl }))
  say('our program was there before', made.mine === programs.mine, `(all others made meanwhile: ${made.made - programs.made})`)
  await page.evaluate(() => window.__bastions.advanceSim(1))
  await frames(45)
  say('and gone again', (await frames(3)) === 0)

  say('no new buttons', (await page.evaluate(() => document.querySelectorAll('[id*=combos-parry],[class*=combos-parry]').length)) === 0)
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 5).join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

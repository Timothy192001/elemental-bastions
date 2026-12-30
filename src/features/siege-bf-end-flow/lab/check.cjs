// A whole attack siege in the built game, at both phone sizes: the walk-up, the battlefield, the walls, the breach, the streets,
// the keep and the result, in that order, with no word on the page that counts batches and no beat it stands still in.
// npm run build, then OUT=<dir outside the repo> node src/features/siege-bf-end-flow/lab/check.cjs
// SIZES=844x390,390x844  EL=flame FOE=stone  IDLE=1 (give no order: the captains have to lead)
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
const sizes = (env.SIZES || '844x390,390x844').split(',').map((s) => s.split('x').map(Number))
const el = env.EL || 'flame'
const foe = env.FOE || 'stone'
const origin = 'http://127.0.0.1'
let bad = 0
let width = 0
let height = 0
const t0 = Date.now()
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${Math.round((Date.now() - t0) / 1000)}s ${width}x${height}`, what, typeof more === 'string' ? more : JSON.stringify(more)) }

;(async () => {
  const args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-crashpad-for-testing']
  let browser
  try {
    browser = await chromium.launch({ executablePath: env.CHROME_PATH, args })
  } catch (e) {
    console.warn('Trying bundled Chromium', e.message.slice(0, 80))
    browser = await chromium.launch({ args: [...args, '--no-zygote', '--single-process', '--in-process-gpu'] })
  }
  for (const size of sizes) {
    ;[width, height] = size
    const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
    // Load the production build directly, including on machines that cannot listen on a port.
    await ctx.route('**/*', async (route) => {
      const url = new URL(route.request().url())
      if (url.origin !== origin) return route.abort()
      const file = path.resolve(root, '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname))
      if (!file.startsWith(root + path.sep) || !fs.statSync(file, { throwIfNoEntry: false })?.isFile()) return route.fulfill({ status: 404 })
      return route.fulfill({ path: file })
    })
    const page = await ctx.newPage()
    page.setDefaultTimeout(300000)
    const errors = []
    page.on('pageerror', (e) => { console.error(e.message); errors.push(e.message) })
    page.on('console', (m) => { if (/siege-bf-end-flow|followers stay|THREE.WebGLProgram/.test(m.text())) errors.push(m.text().slice(0, 300)) })
    await page.addInitScript((faction) => {
      try {
        localStorage.setItem('eb_tutorial_seen', '1')
        localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
        localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction, resources: { gold: 250, essence: 50 } }))
      } catch (err) { console.warn(err) }
    }, el)
    const B = (f, a) => page.evaluate(f, a)
    const frames = (n) => B((k) => new Promise((d) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : d()); f() }), n)
    const shot = async (n) => { if (env.OUT) { fs.mkdirSync(env.OUT, { recursive: true }); await page.screenshot({ path: path.join(env.OUT, `end-flow-${width}x${height}-${n}.png`) }) } }
    /** what the watch says; with `words`, also every visible text on the page that counts batches */
    const look = (words) => B((words) => {
      const b = window.__bastions
      const info = b.siegeInfo()
      const w = info && info.followers.find((q) => q.id === 'siege-bf-end-flow')
      const counted = []
      if (words) for (const t of document.body.innerText.split('\n')) {
        if (/\bwaves?\b/i.test(t)) counted.push(t.slice(0, 80))
      }
      const line = document.querySelector('.ebfl-line')
      const r = line && line.getBoundingClientRect()
      return { beat: w ? w.beat : null, order: w ? w.order : [], at: w ? w.at : null, stepped: w ? w.stepped : null, phase: info ? info.phase : null, state: document.body.dataset.state, counted, line: line ? { text: line.textContent, kind: line.dataset.kind, top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right) } : null, result: info ? info.result && { winner: info.result.winner, reason: info.result.reason } : null }
    }, !!words)
    /** the hero keeps with the foremost of the army, as a player would, and strikes what is in reach */
    const keepUp = () => B(() => {
      const b = window.__bastions
      const m = b.siegeMatch()
      if (!m || m.result) return
      const h = m.hero
      if (!h || !h.up) return
      let tx = null, tz = null
      if (m.stage === 'outer') {
        let best = -Infinity
        for (const q of m.bands.values()) if (q.q.side === 'attack' && q.q.members.length && q.proxy.z > best) { best = q.proxy.z; tx = q.proxy.x; tz = q.proxy.z - 3 }
      } else if (m.stage === 'inner') {
        let near = Infinity
        for (const t of m.heroTargets('attacker')) { const d = Math.hypot(t.x - h.x, t.z - h.z); if (d < near) { near = d; tx = t.x; tz = t.z - 2.2 } }
      }
      if (tx !== null && Math.hypot(tx - h.x, tz - h.z) > 6) b.warp(tx, tz)
      for (const t of m.heroTargets('attacker')) if (Math.hypot(t.x - h.x, t.z - h.z) - t.r < 2.6) { m.strikeAt('attacker', t.id, 30, 1, h.x, h.z); break }
    })
    const sim = (s) => B((s) => window.__bastions.advanceSim(s, 1 / 15), s)

    await page.goto(origin)
    await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 250 })
    console.log('Game ready', width, height)
    await B(([e, f]) => void window.__bastions.startSiege('attacker', e, f), [el, foe])
    await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 250 })
    await frames(20)
    let now = await look(true)
    say('the walk-up comes first', now.beat === 'intro' && now.phase === 'intro_cutscene' && !now.counted.length, now)
    await shot('0-intro')
    await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 250 })
    await B(() => window.__bastions.freezeSim(true))
    await sim(0.5)
    await frames(8)
    now = await look(true)
    say('the battle is joined', now.beat === 'field' && !!now.line && now.line.kind === 'start' && !now.counted.length, now)
    await shot('1-field')
    if (!env.IDLE) await B(() => window.__bastions.siegeMatch().command({ command: 'attack-wall' }))

    const seen = new Set(['intro', 'field'])
    let guard = 0
    while (guard++ < 700) {
      await keepUp()
      await sim(1)
      now = await look()
      if (now.beat && !seen.has(now.beat)) {
        seen.add(now.beat)
        // (its line, rendered)
        await frames(6)
        const at = await look(true)
        if (at.counted.length) say('no word that counts batches during the battle', false, at.counted)
        const inView = !at.line || (at.line.top >= 0 && at.line.bottom <= height && at.line.left >= 0 && at.line.right <= width)
        say(`beat ${now.beat}`, inView && (!!at.line || now.beat === 'result'), at.line || at.beat)
        await shot(`${seen.size - 1}-${now.beat}`)
      }
      if (now.result || now.state !== 'play') break
    }
    say('the siege came to a result without standing still', !!now.result, { guard, beat: now.beat, at: now.at, stepped: now.stepped })
    const order = (await look()).order
    const expected = 'intro,field,walls,breach,streets,keep,result'
    say('every beat in order', order.join() === expected && [...seen].join() === expected, order)
    // the ending plays in real frames
    await B(() => window.__bastions.freezeSim(false))
    await page.waitForFunction(() => document.body.dataset.state === 'ended', null, { polling: 100, timeout: 60000 }).catch(() => {})
    await frames(30)
    now = await look(true)
    say('the end card is up', now.state === 'ended', now.state)
    say('no word that counts batches on the end card', !now.counted.length, now.counted)
    const card = await B(() => ({ kicker: document.getElementById('endkicker')?.textContent, title: document.getElementById('endtitle')?.textContent, body: document.getElementById('endbody')?.textContent, rows: [...document.querySelectorAll('#endstats dl .stat')].map((d) => d.textContent), facts: [...document.querySelectorAll('.ebps-facts li')].map((d) => d.textContent) }))
    say('the end card tells the battle', /keep|attack|time/i.test(card.title || '') && (card.rows || []).length === 6, card)
    // buttons on the card: in view and big enough to press
    const buttons = await B(() => [...document.querySelectorAll('#end button')].filter((b) => b.checkVisibility()).map((b) => { const r = b.getBoundingClientRect(); return { t: b.textContent.trim(), top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height), w: Math.round(r.width) } }))
    say('its buttons are in view, 44 px or more', buttons.length > 0 && buttons.every((b) => b.top >= 0 && b.bottom <= height + 1 && b.h >= 44), buttons)
    await shot('9-end-card')
    say('no errors', !errors.length, errors.slice(0, 5))
    await ctx.close()
  }
  await browser.close()
  console.log(bad ? `${bad} FAILED` : 'ALL PASSED')
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

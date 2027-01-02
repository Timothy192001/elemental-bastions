// One continuous front in the built game, at the War Gate as a player gets there. PASS / FAIL.
//   PART=attack (default): no wave wording on the page at any time, no horn but the breach's and the win's, both armies on
//     the field from the first second, soldiers fighting all along, the front read per lane, reserves after the breach
//     walking in, an end card without waves.
//   PART=defend: the defence is as it was ("Wave 1 of 3" is still said).
//   PART=raid: the city raid is as it was (its waves are called).
// env: ROOT (dist), SIZE (844x390; 390x844), OUT=<folder for pictures, outside the repo>, CHROME_PATH, TACTIC (charge)
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(process.cwd(), env.ROOT || 'dist')
const part = env.PART || 'attack'
const size = env.SIZE || '844x390'
const [width, height] = size.split('x').map(Number)
const touch = Math.min(width, height) < 700
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.mjs': 'text/javascript' }
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${part} ${size}`, what, more) }
;(async () => {
  const browser = await chromium.launch({
    executablePath: env.CHROME_PATH || undefined,
    args: ['--disable-crashpad-for-testing', '--disable-breakpad', '--no-zygote', '--single-process', '--ozone-platform=headless', '--in-process-gpu', '--disable-gpu-compositing', '--disable-frame-rate-limit', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'],
  })
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: touch, hasTouch: touch, deviceScaleFactor: Number(env.DPR || 1) })
  const page = await ctx.newPage()
  page.setDefaultTimeout(240000)
  const errors = []
  page.on('pageerror', (e) => { if (!/reading 'isReady'/.test(e.message)) errors.push(e.message) })
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  page.on('console', (m) => { if (/siege-bf-continuous-front/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
    // The gate needs a trained army before it enables Attack.
    localStorage.setItem('elemental-bases-progress-v1', JSON.stringify({
      version: 1, wallet: { gold: 420, essence: 80, shards: 0 }, levels: {},
      rosters: { flame: { capacity: 30, troops: { vanguard: { 1: 8 }, shieldbearer: { 1: 6 }, ranged: { 1: 6 } }, fallen: {} } },
      at: Date.now(),
    }))
    // Every line with a wave in it that comes on the page, shown or not, and whether it was to be seen.
    window.__waves = []
    window.__watch = false
    const WAVE = /\bwaves?\b/i
    const seen = (e) => !!e && e.isConnected && e.checkVisibility({ opacityProperty: true, visibilityProperty: true })
    const note = (e, text) => {
      if (!window.__watch || !text || !WAVE.test(text)) return
      const el = e.nodeType === 1 ? e : e.parentElement
      if (!el || el.closest('script,style,noscript')) return
      const line = text.trim().replace(/\s+/g, ' ').slice(0, 90)
      const where = `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : ''}`
      const at = performance.now()
      window.__waves.push({ line, where, shown: seen(el) })
      // shown a moment later, when its own fade has begun?
      setTimeout(() => { if (seen(el)) { const w = window.__waves.find((x) => x.line === line && x.where === where && !x.shown); if (w) { w.shown = true; w.late = Math.round(performance.now() - at) } } }, 400)
    }
    new MutationObserver((all) => {
      for (const m of all) {
        if (m.type === 'characterData') note(m.target, m.target.textContent)
        for (const n of m.addedNodes) note(n, n.textContent)
      }
    }).observe(document, { childList: true, subtree: true, characterData: true })
    // and what stands on the page now and then (text set before the watch began, or put in by attributes)
    setInterval(() => {
      if (!window.__watch) return
      const t = document.body.innerText
      if (!WAVE.test(t)) return
      for (const l of t.split('\n')) if (WAVE.test(l)) window.__waves.push({ line: l.trim().slice(0, 90), where: 'innerText', shown: true })
    }, 250)
  })
  // Route the production files locally, even when the sandbox disallows loopback sockets.
  const origin = 'http://127.0.0.1:47321/'
  await page.route(origin + '**', async route => {
    const url = new URL(route.request().url())
    const f = path.resolve(root, '.' + (url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname)))
    if (!f.startsWith(root + path.sep) || !fs.statSync(f, { throwIfNoEntry: false })?.isFile()) return route.fulfill({ status: 404 })
    await route.fulfill({ path: f, contentType: types[path.extname(f)] })
  })
  await page.goto(origin)
  console.log('loading', part, size)
  const status = setInterval(async () => {
    const state = await page.evaluate(() => [document.body.dataset.state, document.body.innerText.slice(0, 280)]).catch(() => null)
    console.log('screen', JSON.stringify(state), errors.slice(0, 3))
  }, 20000)
  status.unref()
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 300 })
  const until = (f, arg) => page.waitForFunction(f, arg ?? null, { polling: 80 })
  const settle = (ms = 300) => page.waitForTimeout(ms)
  const press = async (q) => { console.log('press', q); await page.waitForSelector(`${q}:visible`); await page.click(q) }
  const frames = (n) => page.evaluate((k) => new Promise((done) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : done()); f() }), n)
  const shot = async (n) => {
    console.log('capture', part, n)
    if (part === 'attack') {
      const boxes = await page.evaluate(() => {
        const controls = '#ebe-touch:not([hidden]) button, #btn-attack, #btn-jump, .ebod-open, #btn-pause, .ebsg-status, .ebsg-map, .ebe-stam, #vitals, #ebf-call, #ebw-bar, .ebps-wave, #end .ebps-facts, #end button'
        return [...document.querySelectorAll(controls)].filter(e => e.checkVisibility({ opacityProperty: true, visibilityProperty: true })).map(e => {
          const r = e.getBoundingClientRect()
          return [e.id || e.className, r.left, r.top, r.right, r.bottom, getComputedStyle(e).borderRadius === '50%']
        }).filter(r => r[3] > r[1])
      })
      const issues = []
      for (const [i, a] of boxes.entries()) {
        if (a[1] < 0 || a[2] < 0 || a[3] > width || a[4] > height) issues.push(a[0] + ' clipped')
        for (const b of boxes.slice(i + 1)) {
          if (Math.min(a[3], b[3]) <= Math.max(a[1], b[1]) + 1 || Math.min(a[4], b[4]) <= Math.max(a[2], b[2]) + 1) continue
          if (a[5] && b[5]) {
            const x = a[1] + a[3] - b[1] - b[3], y = a[2] + a[4] - b[2] - b[4]
            if (Math.sqrt(x * x + y * y) >= a[3] - a[1] + b[3] - b[1]) continue
          }
          issues.push(a[0] + ' / ' + b[0])
        }
      }
      console.log(boxes.length, 'HUD boxes', issues)
      if (env.OUT) {
        fs.mkdirSync(env.OUT, { recursive: true })
        fs.writeFileSync(path.join(env.OUT, n + '-' + size + '.json'), JSON.stringify(boxes))
      }
    }
    if (!env.OUT || (env.LATE && n !== '4-inside' && n !== '5-end')) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await frames(1)
    await page.screenshot({ path: path.join(env.OUT, `${part}-${n}-${size}.jpg`), type: 'jpeg', quality: 86 })
  }
  const waves = () => page.evaluate(() => {
    const u = new Map()
    for (const w of window.__waves) { const k = `${w.where}: ${w.line}`; u.set(k, (u.get(k) || false) || w.shown) }
    return [...u].map(([k, s]) => `${s ? 'SHOWN' : 'hidden'} ${k}`)
  })
  const horns = () => page.evaluate(() => { const s = window.__bastions.mixInfo().sounds; return (s['event:horn'] || 0) + (s['event:conch'] || 0) })

  async function begin(side) {
    if (env.DIRECT) {
      await page.evaluate(s => { void window.__bastions.startSiege(s, 'flame', 'stone') }, side === 'attack' ? 'attacker' : 'defender')
    } else {
      await page.evaluate(() => window.__bastions.openBase('war-gate'))
      await page.waitForSelector(`.ebwg-${side} .ebwg-go:visible`)
      await page.evaluate(() => document.querySelector('.ebsr-pick[data-pick=rival]')?.click())
      await settle()
      await press(`.ebwg-${side} .ebwg-go`)
      if (env.TACTIC !== 'none' && await page.waitForSelector('.ebtk-way:visible', { timeout: 6000 }).catch(() => null)) await press(`.ebtk-way[data-tactic=${env.TACTIC || 'charge'}]`)
      if (side === 'attack' && await page.waitForSelector('.ebsp-go:visible', { timeout: 6000 }).catch(() => null)) await press('.ebsp-go')
      await press('.ebqs-ai')
    }
    await until(() => window.__bastions.siegeMatch())
    await page.evaluate(() => { window.__watch = true })
    await until(() => !window.__bastions.loadInfo().up)
    await until(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' })
  }
  /** Game time run as the frame loop runs it, the page painted on the way. */
  const run = async (s, sample = false) => {
    const beats = await page.evaluate(({ s, sample }) => {
      const b = window.__bastions
      const health = () => {
        let hp = 0
        for (const band of b.siegeMatch().bands.values()) for (const man of band.q.members) hp += man.hp
        return Math.round(hp)
      }
      const beats = []
      let was = health()
      b.filmLook(true)
      try {
        for (let t = 0; t < s; t += 5) {
          b.advanceSim(Math.min(5, s - t))
          if (sample) {
            const hp = health()
            beats.push(was - hp)
            was = hp
          }
        }
      } finally { b.filmLook(false) }
      return beats
    }, { s, sample })
    await frames(1)
    return beats
  }
  const info = () => page.evaluate(() => {
    const b = window.__bastions
    const i = b.siegeInfo()
    const m = b.siegeMatch()
    const f = (i.followers || []).find((q) => q.id === 'siege-bf-continuous-front') ?? null
    return { phase: m.phase, own: i.own, foes: i.foes, kills: i.kills, f }
  })

  if (part === 'raid') await raid()
  else await siege(part === 'defend' ? 'defend' : 'attack')
  say('no page errors', errors.length === 0, errors.join(' | '))
  await browser.close()
  process.exit(bad ? 1 : 0)

  async function siege(side) {
    await begin(side)
    if (side === 'defend') {
      await run(6)
      const w = await waves()
      say('a defence still says its first wave', w.some((l) => /SHOWN .*Wave 1 of 3/.test(l)), w.join(' | '))
      await shot('1-wave')
      await page.evaluate(() => { const m = window.__bastions.siegeMatch(); m.end('defender', 'troops-lost') })
      await until(() => document.body.dataset.state === 'ended')
      await settle(900)
      const t = await page.evaluate(() => document.querySelector('#end .sheet')?.innerText ?? '')
      say('and its end card still counts waves', /wave/i.test(t), t.replace(/\s+/g, ' ').slice(0, 200))
      await shot('2-end')
      return
    }
    await frames(2)
    const hornsAt0 = await horns()
    let v = await info()
    say('the front is read, three lanes', !!v.f && v.f.lanes?.length === 3, JSON.stringify(v.f))
    say('both armies stand on the field from the start', v.own.left > 0 && v.foes.left > 0, JSON.stringify([v.own, v.foes]))
    await shot('1-start')
    // the hero to the front, the army at the gate; the fighting is counted every five seconds
    await page.evaluate(() => { window.__bastions.siegeMatch().command({ command: 'attack-wall', target: 'gate' }) })
    // Personal kills exclude all the blows exchanged between squads.
    const beats = await run(30, true)
    v = await info()
    console.log('front after 30 s', JSON.stringify(v.f), JSON.stringify(beats))
    say('army health changes through the field fight', beats.filter((n) => n !== 0).length >= beats.length - 1, JSON.stringify(beats))
    say('the front has moved off the camp in some lane', v.f.lanes.some((l) => l.share > 0.02), JSON.stringify(v.f.lanes))
    console.log('camp calls', v.f.said)
    // to the front for the picture
    await page.evaluate(() => {
      const b = window.__bastions
      const l = b.siegeInfo().followers.find((q) => q.id === 'siege-bf-continuous-front').lanes[1]
      b.warp(0, l.front - 14)
    })
    await run(2)
    await shot('2-front')
    // the gate falls
    await page.evaluate(() => {
      const m = window.__bastions.siegeMatch()
      const i = m.walls.parts.findIndex((p) => p.id === 'war-gate')
      for (let n = 0; n < 4000 && m.walls.parts[i].hp > 0; n++) m.strikeAt('attacker', 110000 + i * 10, 20, 0, 0, 0, 0)
    })
    await run(3)
    v = await info()
    say('two seconds after the breach the fight is inside', v.phase === 'stage2_inner_citadel', v.phase)
    await shot('3-breach')
    await run(24)
    v = await info()
    console.log('inside after 24 s', JSON.stringify(v.f))
    say('the breach is told without waves', v.f.said.includes('breach'), JSON.stringify(v.f.said))
    say('reserves walk in through the breach', v.f.walkedIn > 0, `${v.f.walkedIn}`)
    await shot('4-inside')
    const hornsField = (await horns()) - hornsAt0
    say('no horn for a wave (one at most, for the breach)', hornsField <= 1, `${hornsField}`)
    await page.evaluate(() => { const m = window.__bastions.siegeMatch(); if (!m.result) m.end('attacker', 'core-destroyed') })
    await until(() => document.body.dataset.state === 'ended')
    await settle(1200)
    const t = await page.evaluate(() => document.querySelector('#end .sheet')?.innerText ?? '')
    console.log('end card:', t.replace(/\s+/g, ' ').slice(0, 300))
    say('the end card counts ground, not waves', /Ground taken/.test(t) && !/\bwaves?\b/i.test(t), t.replace(/\s+/g, ' ').slice(0, 200))
    const fits = await page.evaluate(() => {
      const label = document.querySelector('#end .ebps-facts li:nth-child(2) b')
      return !!label && label.clientWidth >= label.scrollWidth
    })
    say('ground fits its column', fits)
    await shot('5-end')
    const w = await waves()
    say('no wave wording on the page at any time in the attack', !w.some((l) => l.startsWith('SHOWN')), w.join(' | '))
    if (w.length) console.log('(hidden, never shown):', w.join(' | '))
  }

  async function raid() {
    await page.evaluate(() => { window.__bastions.openCity('flame', { quality: 'low' }) })
    await until(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) })
    await page.evaluate(() => {
      document.querySelector('.ebgd-hint button:last-of-type')?.click()
      void window.__bastions.cityDefend(true)
    })
    await page.waitForSelector('.ebwp-go')
    await page.evaluate(() => { window.__watch = true })
    await page.evaluate(() => document.querySelector('.ebwp-go').click())
    await until(() => window.__bastions.cityRaid())
    await page.evaluate(() => window.__bastions.cityHold(true))
    await page.evaluate(() => {
      for (let t = 0; t < 40; t += 0.5) window.__bastions.cityRun(0.5, true)
    })
    const raidNow = await page.evaluate(() => { const d = window.__bastions.cityRaid(); return { wave: d.raid.wave, phase: d.raid.phase } })
    const w = await waves()
    say('the raid still calls its waves', w.some((l) => l.startsWith('SHOWN')) || raidNow.wave >= 1, `${JSON.stringify(raidNow)} ${w.join(' | ')}`)
    await shot('1-raid')
  }
})().catch((e) => { console.error(e); process.exit(1) })

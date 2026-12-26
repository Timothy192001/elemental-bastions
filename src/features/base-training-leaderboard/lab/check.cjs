// The plaque in the built game (`npm run build` first): PASS / FAIL.
// env: PART (yard: pictures of it; duel: a 1v1 duel won; ladder: a bout won, then given up; siege: an Attack won; raid: walls
// held), SIZE (844x390; 390x844), FACTION (flame), EMPTY=1 (yard: nothing set yet), OUT=<folder> for pictures, ROOT (dist),
// QUALITY (low), TIME (midday)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
const touch = Math.min(width, height) < 700
const faction = env.FACTION || 'flame'
const part = env.PART || 'yard'
const KEY = 'eb_training_records_v1'
const FULL = { version: 1, duel: { seconds: 21.4, rounds: 3, by: 'flame' }, streak: { best: 7, now: 2 }, defend: { waves: 3, seconds: 372, by: 'stone' }, siege: { seconds: 251.5, foe: 'tide', by: 'gale' } }
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', part, `${width}x${height}`, what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: touch, hasTouch: touch, deviceScaleFactor: env.OUT ? 2 : 1 })).newPage()
  page.setDefaultTimeout(120000)
  const errors = []
  page.on('pageerror', (e) => { if (!/reading 'isReady'/.test(e.message)) errors.push(e.message) })
  page.on('console', (m) => { if (/training-leaderboard|switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(([f, key, full]) => {
    if (localStorage.getItem('eb_tutorial_seen')) return
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-onboarding-v1', JSON.stringify({ version: 1, over: true, done: ['siege'] }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('elemental-bases-progress-v1', JSON.stringify({ version: 1, wallet: { gold: 420, essence: 80, shards: 0 }, levels: {},
      rosters: { [f]: { capacity: 30, troops: { vanguard: { 1: 8 }, shieldbearer: { 1: 6 }, ranged: { 1: 6 } }, fallen: {} } }, at: Date.now() }))
    if (full) localStorage.setItem(key, JSON.stringify(full))
  }, [faction, KEY, part === 'yard' && !env.EMPTY ? FULL : null])
  const kept = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY)
  const until = (what) => page.waitForFunction(([k, w]) => JSON.parse(localStorage.getItem(k))?.[w], [KEY, what], { polling: 100 })
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${n}-${faction}-${width}x${height}.jpg`), type: 'jpeg', quality: 86 })
  }
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  const city = async () => {
    await page.evaluate(([f, quality, time]) => { window.__bastions.openCity(f, { quality, time }) }, [faction, env.QUALITY || 'low', env.TIME || 'midday'])
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  }
  const play = () => page.waitForFunction(() => { const b = window.__bastions; if (b.state === 'intro' && document.getElementById('boot').hidden) b.skipIntro(); return b.state === 'play' && document.getElementById('boot').hidden }, null, { polling: 100 })
  /** Rounds are won by felling the foe, on the game's own clock. */
  const duel = () => page.evaluate(async () => {
    const b = window.__bastions
    let sum = 0
    for (let i = 0; i < 400 && b.state === 'play'; i++) {
      const d = b.duelInfo()
      if (d.phase === 'fight' && d.t > 2) b.labStrike(d.foe.id, 'air', false, 1e5)
      b.advanceSim(0.25)
      const n = b.duelInfo()
      if (d.phase === 'fight' && n.phase === 'outro') sum += n.t
      await new Promise((r) => setTimeout(r, 60))
    }
    return sum
  })

  if (part === 'yard') {
    await city()
    const buttons = await page.$$eval('.ebct-root button', (l) => l.filter((b) => /record|best|streak/i.test(b.textContent)).length)
    say('no button of it', !buttons)
    // as the walk shows it: from the plaza, and from just before it
    const [x, z, yaw] = [13.2, -9.7, Math.atan2(-1, 0.45)]
    const at = (m) => [x + Math.sin(yaw) * m, z + Math.cos(yaw) * m]
    for (const [n, m] of [['far', 8], ['near', 2.2]]) {
      const [px, pz] = at(m)
      await page.evaluate(([a, b, c]) => { const g = window.__bastions; g.cityWarp(a, b, c); g.cityHold(true); g.cityRun(1.5, true) }, [px, pz, yaw + Math.PI])
      await shot(n)
    }
    await page.addStyleTag({ content: '.ebct-root > *:not(canvas), body > div:not(.ebct-root) { opacity: 0 !important }' })
    for (const [n, m, side] of [['front', width > height ? 3 : 5, 0], ['side', 4, 2.6]]) {
      const [px, pz] = at(m)
      await page.evaluate(([f, t]) => { const g = window.__bastions; g.cityView(f, t); g.cityRun(0.04, true) }, [[px + side * Math.cos(yaw), 1.75, pz - side * Math.sin(yaw)], [x, 1.55, z]])
      await shot(n)
    }
  }
  if (part === 'duel') {
    // (from the Arena's 1v1 door)
    await page.evaluate(() => { window.__bastions.openBase('arena') })
    await page.waitForSelector('.ebag-root:not([hidden]) .ebag-enter')
    await page.evaluate(() => { document.querySelectorAll('.ebag-door')[0].click(); document.querySelector('.ebag-enter').click() })
    await play()
    const sum = await duel()
    await until('duel')
    const { duel: d, streak } = await kept()
    say('the duel is kept, all its rounds', Math.abs(d.seconds - sum) < 0.35 && d.by === faction && streak.best === 0, JSON.stringify([d, +sum.toFixed(1)]))
  }
  if (part === 'ladder') {
    await page.evaluate(() => { window.__bastions.openBase('arena') })
    await page.waitForSelector('.ebag-root:not([hidden]) .eblt-toggle')
    await page.evaluate(() => { document.querySelector('.eblt-toggle').click(); document.querySelector('.eblt-go').click() })
    await play()
    await page.evaluate(() => window.__bastions.forceEnd('win'))
    await until('streak')
    let s = (await kept()).streak
    say('a bout won', s.now === 1 && s.best === 1, JSON.stringify(s))
    await page.waitForTimeout(700)
    await page.evaluate(() => document.getElementById('rematch').click())
    await page.waitForFunction(() => window.__bastions.state === 'play', null, { polling: 50 })
    await page.waitForTimeout(300)
    await page.evaluate(() => window.__bastions.pauseAction('quit'))
    await page.waitForFunction((k) => JSON.parse(localStorage.getItem(k)).streak.now === 0, KEY, { polling: 100 })
    s = (await kept()).streak
    say('given up: the streak is over, the best one stays', s.best === 1, JSON.stringify(s))
  }
  if (part === 'siege') {
    await page.evaluate((f) => { window.__bastions.startSiege('attacker', f, f === 'tide' ? 'stone' : 'tide') }, faction)
    await page.waitForFunction(() => { const b = window.__bastions; if (!b.siegeMatch()) return false; b.siegeSkip(); return b.state === 'play' }, null, { polling: 200 })
    const t = await page.evaluate(() => { const b = window.__bastions; b.advanceSim(5); const m = b.siegeMatch(); m.end('attacker', 'core-destroyed'); return m.result.stage1Time + m.result.stage2Time })
    await until('siege')
    const { siege } = await kept()
    say('the siege is kept', Math.abs(siege.seconds - t) < 0.06 && siege.by === faction, JSON.stringify([siege, t]))
  }
  if (part === 'raid') {
    await city()
    const waves = await page.evaluate(async (k) => {
      const b = window.__bastions
      await b.cityDefend(true)
      b.cityHold(true)
      const { raid } = b.cityRaid()
      const seen = new Set()
      for (let i = 0; i < 4000 && !raid.over; i++) {
        raid.sound()
        for (const r of raid.living) raid.hurt(r.id, { damage: 1e5 })
        const was = raid.phase
        b.cityRun(0.1, false)
        // (a frame of the page's own, for the features)
        if (raid.phase !== was || i % 20 === 19) await new Promise((r) => setTimeout(r, 250))
        seen.add(JSON.parse(localStorage.getItem(k))?.defend?.waves)
      }
      b.cityHold(false)
      return [raid.phase, raid.wave, ...seen]
    }, KEY)
    // (how many waves a raid has is not ours to say)
    await page.waitForFunction(([k, n]) => JSON.parse(localStorage.getItem(k))?.defend?.waves === n, [KEY, waves[1]], { polling: 100 })
    const { defend } = await kept()
    say('wave by wave, and the walls held', waves[0] === 'held' && waves.length > 4 && defend.seconds > 5 && defend.by === faction, JSON.stringify([waves, defend]))
    await shot('raid')
  }
  say('no errors', !errors.length, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

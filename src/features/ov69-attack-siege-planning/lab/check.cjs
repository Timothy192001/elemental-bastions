// The attack's staging in the built game (`npm run build` first), from the War Gate to the siege: PASS / FAIL.
// env: SIZE=844x390 (or any other), NOTCH=1 (a phone's safe areas), FACTION (flame), OUT=<folder> for pictures, ROOT (dist),
//      PART=panel | siege | rival (all), LANE=left | center | right (left), FORMATION=wall | wedge | split (split)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
const touch = Math.min(width, height) < 700
const faction = env.FACTION || 'flame'
const lane = env.LANE || 'left'
const formation = env.FORMATION || 'split'
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${width}x${height}${env.NOTCH ? ' notch' : ''}`, what, ok ? '' : more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: touch, hasTouch: touch, deviceScaleFactor: env.OUT ? 2 : 1 })
  const page = await ctx.newPage()
  page.setDefaultTimeout(90000)
  const errors = []
  // (three.js, when a place is left while its shaders are still being compiled: so without this feature too)
  page.on('pageerror', (e) => { if (!/reading 'isReady'/.test(e.message)) errors.push(e.message) })
  page.on('console', (m) => { if (/ov69|feature/.test(m.text()) && m.type() !== 'log') errors.push(m.text().slice(0, 300)) })
  if (env.NOTCH) {
    const insets = width > height ? { left: 47, right: 47, bottom: 21 } : { top: 47, bottom: 34 }
    await (await ctx.newCDPSession(page)).send('Emulation.setSafeAreaInsetsOverride', { insets })
  }
  await page.addInitScript((f) => {
    if (localStorage.getItem('eb_tutorial_seen')) return
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-onboarding-v1', JSON.stringify({ version: 1, over: true, done: ['siege'] }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('elemental-bases-progress-v1', JSON.stringify({ version: 1, wallet: { gold: 420, essence: 80, shards: 0 }, levels: {},
      rosters: { [f]: { capacity: 30, troops: { vanguard: { 1: 8 }, shieldbearer: { 1: 6 }, ranged: { 1: 6 } }, fallen: {} } }, at: Date.now() }))
  }, faction)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate((f) => { window.__bastions.openCity(f, { quality: 'low' }) }, faction)
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  await page.evaluate(() => window.__bastions.cityHold(true))
  const press = (q) => (touch ? page.tap(q) : page.click(q))
  const settle = (ms = 400) => page.waitForTimeout(ms)
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${width}x${height}${env.NOTCH ? '-notch' : ''}-${n}.png`) })
  }
  const only = (p) => !env.PART || env.PART === p
  const checked = () => page.evaluate(() => [...document.querySelectorAll('.ebsp [aria-checked=true]')].map((b) => b.dataset.lane || b.dataset.formation).join())

  /** every button big enough, on the page and clear of a notch, on top, its words inside it, off the others */
  const lies = () => page.evaluate(({ notch, wide }) => {
    const out = []
    const side = notch && wide ? 47 : 0
    const top = notch && !wide ? 47 : 0
    const under = notch ? (wide ? 21 : 34) : 0
    const all = [...document.querySelectorAll('.ebsp button')]
    if (all.length !== 8) out.push(`${all.length} buttons`)
    for (const b of all) {
      const r = b.getBoundingClientRect()
      const n = b.textContent.trim().slice(0, 14)
      if (r.width < 44 || r.height < 44) out.push(`small ${n}`)
      if (r.left < side || r.top < top || r.right > innerWidth - side || r.bottom > innerHeight - under) out.push(`off the page ${n}`)
      if (!b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) out.push(`covered ${n}`)
      if (b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1) out.push(`text runs out ${n}`)
      for (const t of b.querySelectorAll('b,span')) if (t.getBoundingClientRect().bottom > r.bottom + 0.5 || t.scrollWidth > t.clientWidth + 1) out.push(`text runs out ${n}`)
      for (const o of all) { const q = o.getBoundingClientRect(); if (o !== b && r.left < q.right && q.left < r.right && r.top < q.bottom && q.top < r.bottom) out.push(`${n} on ${o.textContent.trim().slice(0, 14)}`) }
    }
    const root = document.querySelector('.ebsp')
    if (root.scrollHeight > root.clientHeight + 1) out.push(`the page scrolls ${root.scrollHeight - root.clientHeight}`)
    return out.join('; ')
  }, { notch: !!env.NOTCH, wide: width > height })

  // ---- War Gate, Attack, tactic, the search ----
  const at = await page.evaluate(() => window.__bastions.cityPoints().find((p) => p[0] === 'War Gate'))
  /** at the gate, whom to attack, the tactic, and there it is */
  const open = async (whom, tactic = 'hold') => {
    await page.evaluate(([, x, z]) => { window.__bastions.cityWarp(x, z - 1.2, 0); window.__bastions.cityHold(true); window.__bastions.cityRun(0.3, true) }, at)
    await page.waitForSelector('.ebwk-prompt:visible')
    await press('.ebwk-prompt')
    await page.waitForSelector('.ebga-gate .ebsr')
    await settle()
    await press(`.ebsr-pick[data-pick=${whom}]`)
    await press('.ebga-way[data-go="attack"]')
    await page.waitForSelector('.ebtk')
    await settle()
    say(`${whom}: nothing of it before the tactic`, !await page.$('.ebsp'))
    if (touch) await press(`.ebtk-way[data-tactic="${tactic}"]`)
    // (the number block's: the row's 1 to 3 are the loadouts' at the gate)
    else await page.evaluate((n) => { document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: n, code: `Numpad${n}`, bubbles: true, cancelable: true })) }, tactic === 'charge' ? '1' : '2')
    await page.waitForSelector('.ebsp')
    await settle()
  }
  const noSiege = () => page.evaluate(() => !window.__bastions.siegeInfo() && window.__bastions.stage4Info().queue === 'closed')
  const leaveGate = async () => { await press('.ebwg-root:not([hidden]) .ebwg-cancel'); await settle(600) }

  if (only('panel')) {
    await open('gale')
    say('it asks before the siege', await noSiege())
    say(`whom: ${await page.innerText('.ebsp-foe')}`, /Outpost Skirmish: \d+ defenders, walls level \d+/.test(await page.innerText('.ebsp-foe')))
    const l = await lies()
    say('three roads, three formations, Back and Launch in reach', !l, l)
    say('Hold the Line opens it with the Shield Wall', /wall$/.test(await checked()), await checked())
    await shot('panel')
    for (const [q, words] of [['[data-lane="center"]', /Gate Road to the War Gate/], ['[data-formation="split"]', /Half by the Gate Road, half by the Low Gully/], ['[data-lane="left"]', /Half by the High Road, half by the Gate Road/], ['[data-formation="wedge"]', /High Road to the Left Wall/]]) {
      await press(`.ebsp ${q}`)
      const t = await page.innerText('.ebsp-foot p')
      say(`${q}: ${t}`, words.test(t))
    }
    await press('.ebsp [data-lane="center"]')
    await press('.ebsp [data-formation="split"]')
    const m = await lies()
    say('and still in reach', !m, m)
    await shot('panel-split')
    if (!touch) {
      await page.keyboard.press('q')
      await page.keyboard.press('s')
      say('keys Q and S', await checked() === 'left,wedge', await checked())
      await page.keyboard.press('Escape')
    } else await press('.ebsp-back')
    await settle()
    say('Back: the gate is still there, no siege', !await page.$('.ebsp') && await page.locator('.ebwg-attack .ebwg-go:visible').count() === 1 && await noSiege())
    say('its style sheet went too', !await page.evaluate(() => [...document.querySelectorAll('style')].some((s) => s.textContent.includes('.ebsp'))))
    await leaveGate()
  }

  if (only('rival')) {
    await open('rival', 'charge')
    say('Rival: it asks before the search', await noSiege() && await page.innerText('.ebsp-go') === 'Find a rival')
    const l = await lies()
    say('Rival: all in reach', !l, l)
    await press('.ebsp-go')
    await page.waitForSelector('.ebqs-ai:visible')
    say('then the search, with nothing over it', !await page.$('.ebsp'))
    await settle(600)
    if (!only('siege') || env.PART) {
      await press('.ebqs-ai')
      await page.waitForFunction(() => window.__bastions.siegeInfo(), null, { polling: 300, timeout: 200000 })
      const xs = await page.evaluate(() => { const m = window.__bastions.siegeMatch(); return [...m.bands.values()].filter((b) => b.q.side === 'attack' && b.q.members.length).map((b) => b.proxy.x - m.ground.field.lanes.right.line[0].x) })
      say('and the base found there is attacked by the plan', xs.length > 0 && xs.every((x) => Math.abs(x) < 9), xs.join())
    } else {
      await page.keyboard.press('Escape')
      await settle(600)
      await leaveGate()
    }
  }

  if (only('siege')) {
    await open('gale')
    await press(`.ebsp [data-lane="${lane}"]`)
    await press(`.ebsp [data-formation="${formation}"]`)
    await press('.ebsp-go')
    await settle(200)
    say('Launch: the panel is gone', !await page.$('.ebsp'))
    say('the plan is kept for the next time', await page.evaluate(() => localStorage.getItem('eb_attack_staging_v1')) === JSON.stringify({ lane, formation }))
    await page.waitForFunction(() => window.__bastions.siegeInfo() && document.getElementById('boot').hidden, null, { polling: 300, timeout: 200000 })
    // mouths of the roads, from the attackers' left to their right
    const mouth = await page.evaluate(() => { const { lanes } = window.__bastions.siegeMatch().ground.field; return { left: lanes.left.line[0].x, center: lanes.center.line[0].x, right: lanes.right.line[0].x } })
    const roads = formation === 'split' ? [lane, { left: 'center', center: 'right', right: 'center' }[lane]] : [lane]
    const squads = () => page.evaluate(() => {
      const m = window.__bastions.siegeMatch()
      return [...m.bands.values()].filter((b) => b.q.side === 'attack' && b.q.members.length).map((b) => ({ id: b.id, x: b.proxy.x, z: b.proxy.z, order: m.commander.orders.get(b.id)?.command, target: m.commander.orders.get(b.id)?.target?.id }))
    })
    let all = await squads()
    say(`the squads wait before ${roads.join(' and ')}`, all.length > 0 && all.every((s, i) => Math.abs(s.x - mouth[roads[i % roads.length]]) < 9), JSON.stringify({ all, mouth }))
    await page.waitForFunction(() => window.__bastions.snapshot().state === 'play', null, { polling: 100, timeout: 200000 })
    await shot('siege-muster')
    await page.evaluate(() => window.__bastions.siegeSkip())
    await page.evaluate(() => window.__bastions.advanceSim(1))
    all = await squads()
    const want = formation === 'wall' ? 'shield-march' : 'attack-wall'
    say('they have their orders as it starts', all.every((s) => s.order === want), JSON.stringify(all))
    const z = all.map((s) => s.z)
    await page.evaluate(() => window.__bastions.advanceSim(14))
    all = await squads()
    say('and are on their way', all.some((s, i) => s.z > z[i] + 10), JSON.stringify({ all, z }))
    say('nothing of it is left on the screen', !await page.$('.ebsp,[class*="ebsp-"]'))
    await shot('siege-on-the-road')
    // fought again: the same plan, no question
    await page.evaluate(() => { window.__first = window.__bastions.siegeMatch(); window.__first.end('defender', 'time') })
    await page.waitForFunction(() => { const b = document.getElementById('rematch'); return b.checkVisibility() && !b.disabled }, null, { polling: 200 })
    await settle(1500)
    await page.evaluate(() => document.getElementById('rematch').click())
    await page.waitForFunction(() => { const m = window.__bastions.siegeMatch(); return m && m !== window.__first && window.__bastions.snapshot().state === 'play' }, null, { polling: 200, timeout: 200000 })
    await page.evaluate(() => { window.__bastions.siegeSkip(); window.__bastions.advanceSim(1) })
    all = await squads()
    say('the rematch keeps the plan', all.length > 0 && all.every((s, i) => s.order === want && Math.abs(s.x - mouth[roads[i % roads.length]]) < 12), JSON.stringify(all))
  }
  say('no errors', !errors.length, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

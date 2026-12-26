// The ladder in the built game (`npm run build` first): PASS / FAIL.
// env: PART: board (the screen: boxes, keys, locks) | 1v1 | 2v2 | 3v3 (a bout won, its medal, a restart, a rematch lost, home),
// SIZE (844x390), FACTION (flame), OUT=<folder> for pictures, ROOT (dist)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { PART = 'board', SIZE = '844x390', FACTION = 'flame', OUT, ROOT = 'dist' } = process.env
const root = path.resolve(__dirname, '../../../..', ROOT)
const [width, height] = SIZE.split('x').map(Number)
const touch = Math.min(width, height) < 700
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', PART, SIZE, what, ok ? '' : more) }
const ALL = ['tide', 'stone', 'flame', 'gale'].flatMap((f) => ['1v1', '2v2', '3v3'].map((m) => `${f}-${m}`))
// which bout is fought, by part: one of the player's own house (a guest stands in) with FACTION=tide and PART=1v1
const AT = { board: 4, '1v1': 0, '2v2': 4, '3v3': 11 }[PART]

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: touch, hasTouch: touch })).newPage()
  page.setDefaultTimeout(45000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (/tournament-ladder|switched off/.test(m.text())) errors.push(m.text().slice(0, 400)) })
  await page.addInitScript(([f, won]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    if (!localStorage.getItem('eb_arena_ladder_v1')) localStorage.setItem('eb_arena_ladder_v1', JSON.stringify({ version: 1, won }))
  }, [FACTION, ALL.slice(0, AT)])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(() => document.querySelectorAll('.ebmn-root').forEach((e) => (e.hidden = true)))
  const press = (q) => (touch ? page.tap(q) : page.click(q))
  const shot = async (n) => {
    if (!OUT) return
    fs.mkdirSync(OUT, { recursive: true })
    await page.screenshot({ path: path.join(OUT, `${PART}-${n}-${SIZE}.jpg`), type: 'jpeg', quality: 85 })
  }
  const doors = async () => {
    await page.evaluate(() => { window.__bastions.openBase('arena') })
    await page.waitForSelector('.ebag-root:not([hidden]) .eblt-toggle')
  }
  const ladder = async () => { await press('.eblt-toggle'); await page.waitForSelector('.eblt-board', { state: 'visible' }) }
  const lies = () => page.evaluate(() => {
    const out = []
    const gate = document.querySelector('.ebag-root:not([hidden])')
    const all = [...gate.querySelectorAll('button,.eblt-say,.eblt-house,h2')].filter((b) => b.getClientRects().length)
    for (const b of all) {
      const r = b.getBoundingClientRect()
      const n = b.textContent.slice(0, 18) || b.className
      if (b.tagName === 'BUTTON' && (r.width < 43.5 || r.height < 43.5)) out.push(`small ${n} ${r.width}x${r.height}`)
      if (r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight) out.push(`off the page ${n} ${Math.round(r.top)}-${Math.round(r.bottom)}`)
      if (b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1) out.push(`text runs out ${n}`)
      for (const o of all) { const p = o.getBoundingClientRect(); if (o !== b && r.left < p.right - 0.5 && p.left < r.right - 0.5 && r.top < p.bottom - 0.5 && p.top < r.bottom - 0.5) out.push(`${n} on ${o.textContent.slice(0, 18)}`) }
    }
    return out.join('; ')
  })
  const text = (q) => page.evaluate((q) => document.querySelector(q)?.textContent ?? null, q)
  const picked = () => page.evaluate(() => ({ door: [...document.querySelectorAll('.ebag-door')].findIndex((d) => d.getAttribute('aria-checked') === 'true'), level: [...document.querySelectorAll('.ebag-level')].findIndex((d) => d.getAttribute('aria-checked') === 'true'), bout: document.querySelector('.eblt-bout[aria-checked=true]')?.dataset.bout }))
  const medals = () => page.evaluate(() => JSON.parse(localStorage.getItem('eb_arena_ladder_v1')).won.length)

  say('nothing of it on the menu', !(await page.$('[class*="eblt-"]')))
  await doors()
  let l = await lies()
  say('the doors with our button: all in reach', !l, l)
  await shot('doors')

  if (PART === 'board') {
    await page.evaluate(() => document.querySelectorAll('.ebag-door')[2].click())
    await ladder()
    for (const [i, id] of ALL.entries()) {
      await press(`[data-bout="${id}"]`)
      l = await lies()
      if (l) say(`${id}: all in reach`, false, l)
      if (i === 4 || i === 6 || i === 11) await shot(id)
    }
    say('every bout can be looked at', (await picked()).bout === ALL[11])
    await page.evaluate(() => document.querySelector('.eblt-go').click())
    say('a locked bout does not begin', await page.evaluate(() => !document.querySelector('.ebag-root').hidden && !window.__bastions.baseInfo().fight) && /^Locked/.test(await text('.eblt-note')))
    await press('[data-bout="flame-1v1"]')
    say('a guest stands in for the own house', /does not fight its own/.test(await text('.eblt-note')) && (await text('.eblt-names')).startsWith('Nagisa'), await text('.eblt-note'))
    await page.keyboard.press('Enter')
    say('Enter on a locked bout does nothing', await page.evaluate(() => !document.querySelector('.ebag-root').hidden))
    await page.keyboard.press('ArrowRight')
    say('arrows go along the ladder', (await picked()).bout === 'flame-2v2')
    const seen = []
    for (let i = 0; i < 4; i++) { await page.keyboard.press('Tab'); seen.push(await page.evaluate(() => document.activeElement.textContent)) }
    say('Tab goes round', seen.join() === 'Locked,Back to base,All doors,2v2', seen.join())
    await page.keyboard.press('Escape')
    const p = await picked()
    say('Escape: the doors again, as they were', p.door === 2 && await page.evaluate(() => !document.querySelector('.eblt-on') && !document.querySelector('.ebag-root').hidden), JSON.stringify(p))
    await page.keyboard.press('Enter')
    say('Enter on our button opens the ladder, not the 3v3 door', await page.evaluate(() => !!document.querySelector('.eblt-on') && !window.__bastions.baseInfo().fight))
    await press('.ebag-back:not(.eblt-toggle)')
    await doors()
    say('left from the ladder, the doors come up as doors', await page.evaluate(() => !document.querySelector('.eblt-on')) && (await picked()).door === 2)
  } else {
    const start = await picked()
    const up = () => page.waitForFunction(() => ['intro', 'play'].includes(window.__bastions.state) && document.getElementById('boot').hidden, null, { polling: 100 })
    const ended = () => page.waitForFunction(() => window.__bastions.state === 'ended' && document.getElementById('eblt-end'), null, { polling: 100 })
    await ladder()
    say('the next bout is picked', (await picked()).bout === ALL[AT])
    await press('.eblt-go')
    await up()
    await page.waitForSelector('.eblt-callout')
    const said = await text('.eblt-callout')
    const game = await page.evaluate(() => { const s = window.__bastions.snapshot(); return { mode: s.mode, foe: s.setup.duel.foe, level: s.setup.difficulty, config: window.__bastions.baseInfo().fight.what.config } })
    const [house, mode] = ALL[AT].split('-')
    const el = { tide: 'water', stone: 'earth', flame: 'fire', gale: 'air' }
    const foe = house === FACTION ? { tide: 'flame', flame: 'tide', stone: 'gale', gale: 'stone' }[house] : house
    const level = { tide: 'recruit', stone: 'samurai', flame: 'shogun', gale: 'master' }[house]
    say('the match is that bout', game.mode === 'duel' && game.foe === el[foe] && game.level === level && game.config.mode === mode, JSON.stringify(game))
    say('the challenger speaks', said.includes(mode), said)
    await page.waitForTimeout(300)
    await shot('intro')
    await page.evaluate(() => window.__bastions.skipIntro())
    await page.waitForFunction(() => window.__bastions.state === 'play')
    await page.waitForTimeout(400)
    await shot('count')
    const over = await page.evaluate(() => {
      const c = document.querySelector('.eblt-callout')?.getBoundingClientRect()
      if (!c) return 'gone too soon'
      return [...document.querySelectorAll('button,.ebd-side,.ebd-mid,#ebd-call,.ebtm-call,#ebf-count,.ebm-minimap')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 1 && getComputedStyle(e).visibility !== 'hidden' && +getComputedStyle(e).opacity > 0.05 && r.left < c.right - 1 && c.left < r.right - 1 && r.top < c.bottom - 1 && c.top < r.bottom - 1 }).map((e) => e.id || e.className).join()
    })
    say('the callout lies over nothing', !over, over) // (nor in the way of a thumb: it takes no touch)
    say('the enemies are as many as it says', await page.evaluate((n) => (n > 1 ? document.querySelectorAll('.ebtm-side.theirs .ebtm-bar').length === n : !document.body.classList.contains('ebtm-on')), Number(mode[0])))
    await page.evaluate(() => window.__bastions.forceEnd('win'))
    await ended()
    say('the medal is kept', (await medals()) === AT + 1)
    say('and told', /medal|Champion of/.test(await text('#eblt-end')), await text('#eblt-end'))
    console.log(' ', await text('#eblt-end'))
    await page.waitForTimeout(500)
    await shot('end')
    const hidden = await page.evaluate(() => { const e = document.getElementById('eblt-end').getBoundingClientRect(); return [...document.querySelectorAll('#end button')].filter((b) => { const r = b.getBoundingClientRect(); return r.width > 1 && r.left < e.right && e.left < r.right && r.top < e.bottom && e.top < r.bottom }).map((b) => b.id).join() })
    say('the end screen: no button on the line', !hidden, hidden)
    await page.evaluate(() => { localStorage.setItem('eb_arena_ladder_v1', JSON.stringify({ version: 1, won: JSON.parse(localStorage.getItem('eb_arena_ladder_v1')).won.slice(0, -1) })); document.getElementById('rematch').click() })
    await page.waitForFunction(() => window.__bastions.state === 'play', null, { polling: 50 })
    await page.waitForSelector('.eblt-callout')
    // Restart passes through 'ended' with the last match's victory still on the hidden end screen
    await page.evaluate(() => { window.__bastions.pause(true); window.__bastions.pauseAction('restart') })
    await page.waitForFunction(() => !document.getElementById('boot').hidden, null, { polling: 50 })
    await up()
    say('a restart wins no medal', (await medals()) === AT)
    await page.evaluate(() => { window.__bastions.skipIntro(); window.__bastions.forceEnd('lose') })
    await ended()
    say('a rematch lost wins none', (await medals()) === AT && /still to be won/.test(await text('#eblt-end')), await text('#eblt-end'))
    await page.evaluate(() => document.getElementById('rechoose').click())
    await page.waitForFunction(() => window.__bastions.state === 'menu')
    await page.waitForTimeout(500)
    await doors()
    const p = await picked()
    say('home: the doors as they were picked, the count in the button', p.door === start.door && p.level === start.level && (await text('.eblt-toggle')) === `Championship ${AT}/12`, JSON.stringify([start, p, await text('.eblt-toggle')]))
  }
  say('no errors', !errors.length, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error('FAIL', PART, SIZE, e.message); process.exit(1) })

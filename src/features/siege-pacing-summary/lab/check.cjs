// Attack and Defend from the first wave to the way home in the built game (`npm run build` first): PASS / FAIL.
// env: PART=attack | defend | campaign | raid (attack; about two minutes each, run them side by side), SIZE (844x390),
//      FACTION (flame), TACTIC=charge | none (charge), OUT=<folder> for pictures, ROOT (dist)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
const touch = Math.min(width, height) < 700
const faction = env.FACTION || 'flame'
const part = env.PART || 'attack'
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${part} ${width}x${height}`, what, ok ? '' : more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: touch, hasTouch: touch, deviceScaleFactor: env.OUT && touch ? 2 : 1 })).newPage()
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (/siege-pacing|feature/.test(m.text()) && m.type() !== 'log') errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((f) => {
    if (localStorage.getItem('eb_tutorial_seen')) return
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-onboarding-v1', JSON.stringify({ version: 1, over: true, done: ['siege'] }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('elemental-bases-progress-v1', JSON.stringify({ version: 1, wallet: { gold: 420, essence: 80, shards: 0 }, levels: {},
      rosters: { [f]: { capacity: 30, troops: { vanguard: { 1: 8 }, shieldbearer: { 1: 6 }, ranged: { 1: 6 } }, fallen: {} } }, at: Date.now() }))
  }, faction)
  const until = (f, arg) => page.waitForFunction(f, arg ?? null, { polling: 60 })
  const settle = (ms = 300) => page.waitForTimeout(ms)
  const press = async (q) => { await page.waitForSelector(`${q}:visible`); await (touch ? page.tap(q) : page.click(q)) }
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${part}-${n}-${width}x${height}.jpg`), type: 'jpeg', quality: 80 })
  }
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await until(() => window.__bastions && document.getElementById('boot').hidden)

  // every line about a wave from the frame it comes in to the frame it goes, what it lies on, and what else says the same
  // (for a picture it is held until the picture is taken)
  await page.evaluate((hold) => {
    const lines = (window.lines = [])
    const box = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom] }
    const words = (e) => { const r = document.createRange(); r.selectNodeContents(e); return box(r) }
    const meets = (a, b) => a[0] < b[2] - 1 && b[0] < a[2] - 1 && a[1] < b[3] - 1 && b[1] < a[3] - 1
    const shown = (e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true })
    new MutationObserver((all) => {
      for (const m of all) {
        for (const e of m.addedNodes) {
          if (!e.classList?.contains('ebps-wave')) continue
          const line = { text: `${e.firstChild.textContent}, ${e.lastChild.textContent}`, up: true, since: performance.now(), on: [], free: getComputedStyle(e).pointerEvents === 'none', buttons: e.querySelectorAll('button').length }
          lines.push(line)
          if (hold) for (const a of e.getAnimations()) { a.currentTime = 900; a.pause() }
          // (again and again while it is up: others come a moment later)
          const look = () => {
            if (!e.isConnected || !line.up) return
            setTimeout(look, 200)
            if (!shown(e)) return
            const at = [...e.childNodes].map(words)
            line.box = box(e).map(Math.round)
            for (const o of document.querySelectorAll('#hud *,#touch *,.ebod *,.ebsg-root *,#ebf-call span,#ebw-bar *,#btn-pause,.ebtk-word')) {
              // (the numbers that fly off whoever is struck pass over everything)
              if (o.childElementCount || o.closest('.ebc-num') || !shown(o) || !(o.textContent.trim() || o.closest('button'))) continue
              const b = o.closest('button') ? box(o.closest('button')) : words(o)
              const what = o.textContent.trim().slice(0, 40) || o.closest('button').className
              if (at.some((a) => meets(a, b)) && !line.on.includes(what)) line.on.push(what)
            }
          }
          setTimeout(look, 250)
        }
        for (const e of m.removedNodes) if (e.classList?.contains('ebps-wave')) { const line = lines.findLast((l) => l.up); if (line) { line.up = false; line.stood = Math.round(performance.now() - line.since) } }
      }
    }).observe(document.body, { childList: true })
  }, !!env.OUT)
  const heard = async (text, name, during) => {
    await until((t) => window.lines.some((l) => l.text.startsWith(t) && !l.used), text)
    await settle(500)
    const l = await page.evaluate((t) => { const l = window.lines.find((x) => x.text.startsWith(t) && !x.used); l.used = true; return { ...l } }, text)
    say(`"${l.text}": over nothing, in nobody's way`, l.free && !l.buttons && !l.on.length, JSON.stringify(l))
    await shot(name)
    await during?.()
    await page.evaluate(() => { for (const e of document.querySelectorAll('.ebps-wave')) for (const a of e.getAnimations()) a.play() })
  }
  /** The army's orders, while a line is up. */
  const drawer = async () => {
    if (!await page.$('.ebod-open:visible')) return
    await press('.ebod-open')
    await page.waitForSelector('.ebod-drawer:visible')
    await settle()
    const l = await page.evaluate(() => [...document.querySelectorAll('.ebod-drawer button')].filter((b) => b.checkVisibility()).filter((b) => { const r = b.getBoundingClientRect(); return !b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) }).map((b) => b.textContent).join())
    const seen = await page.evaluate(() => !!document.querySelector('.ebps-wave')?.checkVisibility({ visibilityProperty: true }))
    say(`the Orders drawer: every order in reach${touch ? ', and the line out of its way' : ''}`, !l && !(touch && seen), l)
    await shot('3-drawer')
    await press('.ebod-open')
  }
  /** The end card: all there, in sight, big enough to press, on top, nothing over another. */
  const card = (q, buttons, facts) => page.evaluate(([q, wanted, facts]) => {
    const out = []
    const el = document.querySelector(q)
    if (!el) return `no ${q}`
    const vis = (e) => e.getClientRects().length > 0
    const sheet = el.getBoundingClientRect()
    if (sheet.left < 0 || sheet.right > innerWidth || sheet.top < 0 || sheet.bottom > innerHeight) out.push(`off the page ${[sheet.left, sheet.top, sheet.right, sheet.bottom]}`)
    if (el.scrollWidth > el.clientWidth + 1) out.push('wider than its card')
    const all = [...el.querySelectorAll('button')].filter((b) => vis(b) && wanted.includes(b.textContent.replace(/ \(\d+\)$/, '')))
    const names = all.map((b) => b.textContent.replace(/ \(\d+\)$/, ''))
    if (names.join() !== wanted.join()) out.push(`buttons ${names.join()}`)
    for (const b of all) {
      const r = b.getBoundingClientRect()
      if (r.height < 43.5 || r.width < 90) out.push(`small ${b.textContent} ${r.width}x${r.height}`)
      if (r.bottom > innerHeight || r.top < 0) out.push(`off the page ${b.textContent}`)
      if (!b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) out.push(`covered ${b.textContent}`)
      if (b.scrollWidth > b.clientWidth + 1) out.push(`its words run out ${b.textContent}`)
    }
    const cells = [...el.querySelectorAll('.ebps-facts li, .ebcf-facts > div')]
    const has = cells.map((c) => (c.querySelector('dt') ? `${c.querySelector('dt').textContent}` : c.lastChild.textContent))
    for (const f of facts) if (!has.includes(f)) out.push(`no "${f}" in ${has.join()}`)
    for (const c of cells) {
      const r = c.getBoundingClientRect()
      if (r.top < sheet.top || r.bottom > sheet.bottom + 1) out.push(`out of sight ${c.textContent}`)
      if (c.scrollWidth > c.clientWidth + 1) out.push(`runs out ${c.textContent}`)
      for (const b of all) { const p = b.getBoundingClientRect(); if (r.left < p.right && p.left < r.right && r.top < p.bottom - 1 && p.top < r.bottom - 1) out.push(`${c.textContent} under ${b.textContent}`) }
    }
    return out.join('; ')
  }, [q, buttons, facts])
  const text = (q) => page.evaluate((q) => [...document.querySelectorAll(q)].map((e) => e.innerText.replace(/\s*\n\s*/g, ' ')).join(' | '), q)
  const leftOver = () => page.evaluate(() => [...document.querySelectorAll('.ebps-wave,.ebps-facts')].map((e) => e.className).join())

  if (part === 'raid') await raid()
  else await siege()
  say('no page errors', errors.length === 0, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)

  // ---- a base siege: against a rival (attack, defend) or one of the campaign's ----

  async function fight(last) {
    await until(() => window.__bastions.siegeMatch() && window.__bastions.siegeMatch() !== window.lastOne)
    await until(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' })
    await page.evaluate(() => { window.lastOne = window.__bastions.siegeMatch() })
    await heard('Wave 1 of 3', last ? '6-wave' : '1-wave')
    if (last) return
    const said = part === 'defend' ? ['The wall is lost', 'The Plaza is lost'] : ['Wave 1 cleared', 'Wave 2 cleared']
    // the gate all but falls (the page warns of it), then it falls
    await page.evaluate(() => {
      const b = window.__bastions
      const m = b.siegeMatch()
      b.advanceSim(3)
      const i = m.walls.parts.findIndex((p) => p.id === 'war-gate')
      window.gate = (left) => { for (let n = 0; n < 4000 && m.walls.parts[i].hp > left * m.walls.parts[i].maxHp; n++) m.strikeAt('attacker', 110000 + i * 10, 20, 0, 0, 0, 0) }
      window.gate(0.28)
    })
    await until(() => document.body.classList.contains('ebmo-warned'))
    await page.evaluate(() => { window.gate(0); window.__bastions.advanceSim(0.2) })
    await heard(said[0], '2-breach')
    await page.evaluate(() => window.__bastions.advanceSim(4))
    await heard('Wave 2 of 3', '3-inside', drawer)
    await page.evaluate(() => {
      const b = window.__bastions
      const m = b.siegeMatch()
      // (whoever holds the Plaza falls, their champion too)
      for (let i = 0; i < 60 && !m.inner.zones[1].taken; i++) {
        for (const t of [...m.heroTargets('attacker')]) if (!t.thing) m.strikeAt('attacker', t.id, 1e6, 0, t.x, t.z)
        b.advanceSim(1)
      }
    })
    await heard(said[1], '4-plaza')
    await heard('Wave 3 of 3', '5-citadel')
    // the hero strikes whatever is nearest, with real blows, until one has counted
    await page.evaluate((side) => {
      const b = window.__bastions
      for (let i = 0; i < 40 && !b.flow().stats.damage; i++) {
        const { player: p } = b.snapshot()
        const [t] = [...b.siegeMatch().heroTargets(side)].sort((m, n) => Math.hypot(m.x - p.x, m.z - p.z) - Math.hypot(n.x - p.x, n.z - p.z))
        if (t) {
          b.warp(t.x, t.z - t.r - 1)
          b.hold({ attack: true, yaw: 0 })
        }
        b.advanceSim(0.25)
      }
      b.release()
    }, part === 'defend' ? 'defender' : 'attacker')
  }
  /** The damage on the card is what the game counted of the hero's own blows. */
  async function honest(q) {
    const real = await page.evaluate(() => Math.round(window.__bastions.flow().stats.damage))
    const told = await text(q)
    say('its damage is the hero\u2019s own, as the game counted it', real > 0 && told.includes(real.toLocaleString('en-US')), `${told}, ${real}`)
  }
  /** Ends it, and waits for the end screen and a press that counts. */
  async function over(winner) {
    await page.evaluate((w) => { const m = window.__bastions.siegeMatch(); if (!m.result) m.end(w, w === 'attacker' ? 'core-destroyed' : 'troops-lost') }, winner)
    await until(() => document.body.dataset.state === 'ended')
    await settle(900)
  }

  async function siege() {
    const side = part === 'defend' ? 'defend' : 'attack'
    const [me, foe] = side === 'attack' ? ['attacker', 'defender'] : ['defender', 'attacker']
    await page.evaluate(() => window.__bastions.openBase('war-gate'))
    await page.waitForSelector(`.ebwg-${side} .ebwg-go:visible`)
    if (part !== 'campaign') await page.evaluate(() => document.querySelector('.ebsr-pick[data-pick=rival]')?.click())
    await settle()
    await press(`.ebwg-${side} .ebwg-go`)
    if (env.TACTIC !== 'none' && await page.waitForSelector('.ebtk-way:visible', { timeout: 6000 }).catch(() => null)) await press(`.ebtk-way[data-tactic=${env.TACTIC || 'charge'}]`)
    if (part !== 'campaign') await press('.ebqs-ai')
    await fight(false)
    const purse = () => page.evaluate(() => { const p = window.__bastions.baseInfo().profile; return { gold: p.wallet.gold, trophies: p.rating.rating } })
    const before = await purse()

    await over(me)
    const won = [side === 'attack' ? 'Waves cleared' : 'Waves held', 'Damage dealt', 'Time']
    if (part === 'campaign') {
      await page.waitForSelector('.ebcf-card:visible')
      const l = await card('.ebcf-card', ['Return to your city', 'Rematch', 'Full report'], won)
      say('the campaign\u2019s summary: damage, waves and time, a rematch and the way home, all in sight', !l, l)
      await honest('.ebcf-card .ebcf-facts')
      await shot('6-end')
      await settle(500)
      await press('.ebcf-acts button:nth-child(2)')
    } else {
      const l = await card('#end .sheet', ['Rematch', 'Return to Base'], won)
      say('won: damage, waves and time in sight, Rematch and Return to Base in reach', !l, `${l} (${await text('#end .sheet')})`)
      await honest('#end .ebps-facts')
      say('nothing else says it again', !await page.evaluate(() => [...document.querySelectorAll('.ebbc-summary,.ebtk-word,#resetup')].some((e) => e.checkVisibility({ visibilityProperty: true }))))
      say('all three waves', /3 of 3/.test(await text('#end .ebps-facts')) === (side === 'attack'), await text('#end .ebps-facts'))
      await shot('6-end')
      await press('#rematch')
    }
    await until(() => window.__bastions.siegeMatch() !== window.lastOne)
    say('Rematch: at once, without the loading screen', await page.evaluate(() => document.getElementById('boot').hidden && document.getElementById('end').hidden && !document.querySelector('.ebcf-card')))
    const paid = await purse()
    say('the first was paid', paid.gold > before.gold && (part === 'campaign') === (paid.trophies === before.trophies), JSON.stringify([before, paid]))
    await fight(true)
    say('the page of the first is gone', !/facts/.test(await leftOver()), await leftOver())
    const kind = await page.evaluate(() => window.__bastions.baseInfo().fight?.what.kind ?? null)
    say('the second is the same kind of fight', kind === (part === 'campaign' ? null : 'siege'), String(kind))

    await over(foe)
    if (part === 'campaign') {
      await page.waitForSelector('.ebcf-card:visible')
      const l = await card('.ebcf-card', ['Return to your city', 'Rematch', 'Full report'], won)
      say('lost, the campaign\u2019s summary again', !l, l)
      say('and nothing in it of what the first one won', !/won/i.test(await text('.ebcf-card')), await text('.ebcf-card'))
      await shot('7-lost')
      await page.getByRole('button', { name: 'Full report' }).click()
      await settle(600)
    }
    const l = await card('#end .sheet', part === 'campaign' ? ['Rematch'] : ['Rematch', 'Return to Base'], won)
    say('lost: the same three and the same two', !l, `${l} (${await text('#end .sheet')})`)
    say('no wave of it', /0 of 3/.test(await text('#end .ebps-facts')), await text('#end .ebps-facts'))
    await shot('8-end')
    const again = await purse()
    say('and it counts like the first', part === 'campaign' ? again.trophies === paid.trophies : again.trophies < paid.trophies, JSON.stringify([paid, again]))
    await press('#rechoose')
    if (part === 'campaign') await until(() => window.__bastions.cityInfo()?.ready || !document.querySelector('.ebst-root')?.hidden)
    else {
      await until(() => window.__bastions.baseInfo().open)
      say('Return to Base: there', !(await page.evaluate(() => window.__bastions.baseInfo().fight)))
    }
    say('nothing of it is left on the page', !await leftOver() && await page.evaluate(() => document.getElementById('rematch').textContent !== 'Rematch'), await leftOver())
    await shot('9-home')
    const long = await page.evaluate(() => window.lines.filter((l) => l.up).map((l) => l.text))
    say('every line went by itself', !long.length, long.join())
  }

  // ---- a raid on the walkable city ----

  async function raid() {
    await page.evaluate((f) => { window.__bastions.openCity(f, { quality: 'low' }) }, faction)
    await until(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) })
    await page.evaluate(() => { void window.__bastions.cityDefend(true) })
    await until(() => window.__bastions.cityRaid())
    await settle(1500)
    /** One wave comes and falls, then the raid is over. */
    const play = async (end) => {
      await page.evaluate(() => { const c = window.__bastions.cityRaid(); window.lastOne = c; c.raid.sound() })
      await until(() => window.__bastions.cityRaid().raid.raiders.length > 2)
      await settle(700)
      const most = await page.evaluate(() => { const { raid } = window.__bastions.cityRaid(); raid.owed.length = 0; const n = raid.raiders.reduce((s, o) => s + o.most, 0); for (const o of [...raid.raiders]) raid.hurt(o.id, { damage: 1e6 }); return n })
      await until(() => window.__bastions.cityRaid().raid.phase !== 'wave')
      await page.evaluate((e) => window.__bastions.cityRaid().raid[e](), end)
      // (the card waits for the hero's closing pose)
      await until(() => document.querySelector('.ebvs-end .ebps-facts') && !document.querySelector('.ebhv-wait'))
      await settle(900)
      return most
    }
    const most = await play('lose')
    let l = await card('.ebvs-end>div', ['Rematch', 'Return to Base'], ['Damage by all', 'Waves cleared', 'Time'])
    say('the raid\u2019s scorecard: damage, waves and time, Rematch and Return to Base, all in sight', !l, l)
    const facts = await text('.ebvs-end .ebps-facts li')
    say('the health of the whole wave, one wave of it', facts.startsWith(most.toLocaleString('en-US')) && /1 of \d/.test(facts), `${facts}, ${most}`)
    await shot('5-end')
    await press('.ebvs-end [data-end=again]')
    await until(() => window.__bastions.cityRaid() && !document.querySelector('.ebvs-end:not([hidden])'))
    say('Rematch: the next raid, the card gone', !await leftOver(), await leftOver())
    await play('lose')
    l = await card('.ebvs-end>div', ['Rematch', 'Return to Base'], ['Damage by all', 'Waves cleared', 'Time'])
    say('its card once more, with its own numbers', !l && await page.evaluate(() => document.querySelectorAll('.ebvs-end:not([hidden]) .ebps-facts').length) === 1, l)
    await press('.ebvs-end [data-end=leave]')
    await until(() => window.__bastions.cityInfo() && !window.__bastions.cityInfo().defense)
    say('Return to Base: the city', !await leftOver(), await leftOver())
    await shot('8-home')
    say('no line about a wave from here: the raid has its own', !await page.evaluate(() => window.lines.length))
  }
})().catch((e) => { console.error(e); process.exit(1) })

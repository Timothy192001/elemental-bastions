// The rampart crew in the built game (`npm run build` first): PASS / FAIL. Its button lies on nothing by the wall, at a
// cannon and out in the field; order, sparks, rings, mended health, no shader made after the order; gone with the raid.
// env: SIZE=844x390 (or any other), NOTCH=1 (a phone's safe areas), FACTION (tide), QUALITY (low), OUT=<folder>, ROOT (dist)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
const touch = Math.min(width, height) < 700
const faction = env.FACTION || 'tide'
const quality = env.QUALITY || 'low'
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${faction} ${width}x${height}${env.NOTCH ? ' notch' : ''}`, what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: touch, hasTouch: touch })
  const page = await ctx.newPage()
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /repair-crew|switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  if (env.NOTCH) {
    const insets = width > height ? { left: 47, right: 47, bottom: 21 } : { top: 47, bottom: 34 }
    await (await ctx.newCDPSession(page)).send('Emulation.setSafeAreaInsetsOverride', { insets })
  }
  await page.addInitScript(([f, q]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q, reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, [faction, quality])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(([f, q]) => { window.__bastions.openCity(f, { quality: q, time: 'goldenHour' }) }, [faction, quality])
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  await page.evaluate(() => window.__bastions.cityDefend(true))
  await page.waitForSelector('.ebwp-go', { timeout: 15000 }).then((b) => b.click()).catch(() => {})
  await page.waitForSelector('.ebtc-open')
  await page.waitForSelector('.ebrc-pill', { state: 'attached' })
  await page.waitForFunction(() => document.querySelector('.ebsx-row button:not([hidden])') && document.querySelector('.ebus-gauge'), null, { polling: 200 }).catch(() => say('the raid has its other buttons', false))
  await page.evaluate(() => window.__bastions.cityHold(true))
  const crew = () => page.evaluate(() => {
    const g = window.__bastions.cityRaid().group.getObjectByName('rampart-crew')
    if (!g) return null
    const n = (k) => g.getObjectByName(k).geometry.instanceCount
    return { men: g.getObjectByName('repair-crew-body').count, sparks: n('rampart-crew-sparks'), rings: n('rampart-crew-rings') }
  })
  /** Runs in small steps, a page frame after each, so that the crew keeps up as it does in play. */
  const run = (s, draw = false) => page.evaluate(async ([s, draw]) => {
    for (let t = 0; t < s - 1e-6; t += 0.1) {
      // (the pause before the last wave is kept open: with nobody to defend it, the raid would end under the check)
      const { raid } = window.__bastions.cityRaid()
      if (raid.phase === 'rest') raid.left = 60
      window.__bastions.cityRun(0.1, draw)
      await new Promise((r) => requestAnimationFrame(r))
    }
    window.__bastions.cityRun(0.01, true)
  }, [s, draw])
  const settle = () => page.waitForTimeout(300)
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${faction}-${width}x${height}${env.NOTCH ? '-notch' : ''}-${n}.png`) })
  }
  const hurt = (id, share) => page.evaluate(([id, share]) => { const p = window.__bastions.cityRaid().city.walls.parts.find((q) => q.id === id); p.hp = p.maxHp * share }, [id, share])
  const health = (id) => page.evaluate((id) => { const p = window.__bastions.cityRaid().city.walls.parts.find((q) => q.id === id); return p.hp / p.maxHp }, id)
  // (forced: Playwright waits for what is `aria-disabled` to be enabled)
  const tap = (sel) => page[touch ? 'tap' : 'click'](sel, { force: true })
  const lies = () => page.evaluate(() => {
    const seen = (e) => { const r = e.getBoundingClientRect(); return e.getClientRects().length && r.width > 1 && r.height > 1 && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).opacity !== '0' }
    const cut = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5
    const m = document.querySelector('.ebrc-pill')
    if (!seen(m)) return 'it is not there'
    const r = m.getBoundingClientRect()
    const out = []
    if (r.width < 44 || r.height < 44) out.push(`small: ${r.width}x${r.height}`)
    if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) out.push('off the page')
    if (!m.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) out.push('covered')
    for (const t of m.querySelectorAll('.ebtc-name, .ebtc-state')) {
      const q = t.getBoundingClientRect()
      if (q.width && (q.right > r.right + 0.5 || q.bottom > r.bottom + 0.5 || t.scrollWidth > r.width)) out.push(`text runs out: ${t.textContent}`)
    }
    for (const o of document.querySelectorAll('.ebct-root button, .ebcw-state, .ebcw-note, .ebwd-name, .ebwd-flag, .ebwd-say, .ebut > *, .ebut-say, .ebsx-say, .ebus-root *, .ebus-gauge *, .ebsb-root, .ebs-settings-button'))
      if (o !== m && !m.contains(o) && seen(o) && cut(r, o.getBoundingClientRect())) out.push(`on ${o.className} "${o.textContent.trim().slice(0, 18)}"`)
    return [...new Set(out)].join('; ')
  })
  const place = async (where) => {
    await settle()
    say(`${where}: nothing of it while the drawer is shut`, !await page.isVisible('.ebrc-pill'))
    await tap('.ebtc-open')
    await settle()
    const l = await lies()
    say(`${where}: lies on nothing`, !l, l)
    await shot(where)
    await page.keyboard.press('Escape')
    await settle()
  }

  say('four of them stand ready on the wall', (await crew())?.men === 4, JSON.stringify(await crew()))
  await place('wall')
  await page.evaluate(() => { window.__bastions.cityWarp(12, 43.4, 0, 7); window.__bastions.cityRun(0.2, true) })
  await place('cannon')
  await page.keyboard.press('KeyE')
  await run(0.5)
  await place('gunner')
  await page.keyboard.press('KeyE')
  // the state card at its tallest, and the champion's bar
  await page.evaluate(() => { const d = window.__bastions.cityRaid(); d.raid.wave = 4; d.raid.phase = 'rest'; d.raid.left = 60; d.health = 60; window.__bastions.cityWarp(4, 56, 0, 0); window.__bastions.cityRun(0.2, true) })
  await place('field')

  // ---- the order
  await page.evaluate(() => { window.__bastions.cityWarp(9.6, 40.4, -0.18, 7); window.__bastions.cityRun(0.1, true) })
  // (the ground crews stay in, so that what is mended is ours)
  await page.evaluate(() => { const c = window.__bastions.cityRaid().city; c.between = false; c.endWave = () => {} })
  await tap('.ebtc-open')
  await settle()
  say('with a whole wall it says so', /OK/.test(await page.innerText('.ebrc-pill')))
  await tap('.ebrc-pill')
  await settle()
  say('and refuses, the drawer still open', await page.isVisible('.ebrc-pill'))
  await hurt('front-right-1', 0.3)
  await hurt('front-left-1', 0.4)
  await run(0.1)
  // (it shuts by itself after a while)
  if (!await page.isVisible('.ebrc-pill')) await tap('.ebtc-open')
  await settle()
  say('damage shows on it', await page.locator('.ebrc-pill .ebtc-pips:visible').count() === 1)
  const programs = () => page.evaluate(() => window.__bastions.cityInfo().programs)
  await page.evaluate(() => window.__bastions.cityView([11.9, 8.9, 40.4], [9.2, 8.2, 42.1]))
  await run(0.1)
  const before = await programs()
  await tap('.ebrc-pill')
  await settle()
  say('given, and the drawer shuts', !await page.isVisible('.ebrc-pill'))
  await page.evaluate(() => window.__bastions.cityView([20, 9.4, 38], [24, 8, 40.4]))
  await run(0.7, true)
  await shot('run')
  await page.evaluate(() => window.__bastions.cityView([11.9, 8.9, 40.4], [9.2, 8.2, 42.1]))
  let sparks = 0
  let rings = 0
  for (let i = 0; i < 9; i++) {
    await run(0.8)
    const c = await crew()
    sparks = Math.max(sparks, c.sparks)
    rings = Math.max(rings, c.rings)
    if (i === 5) await shot('work')
  }
  say('sparks and a ring for each section', sparks > 0 && rings === 2, `${sparks} sparks, ${rings} rings`)
  // counted is not seen: the same frame with the sparks and without them
  const seen = await page.evaluate(async () => {
    const mesh = window.__bastions.cityRaid().group.getObjectByName('rampart-crew-sparks')
    const canvas = document.querySelector('.ebct-root canvas')
    const look = () => {
      window.__bastions.cityRun(1e-4, true)
      const c = document.createElement('canvas')
      ;[c.width, c.height] = [canvas.width, canvas.height]
      const g = c.getContext('2d')
      g.drawImage(canvas, 0, 0)
      return g.getImageData(0, 0, c.width, c.height).data
    }
    // (of the pair in view: the other is at the wall's far end)
    const near = () => { const g = mesh.geometry; let n = 0; for (let i = 0; i < g.instanceCount; i++) if (g.attributes.aAt.getX(i) > 0) n++; return n }
    for (let i = 0; i < 80 && near() < 5; i++) {
      window.__bastions.cityRun(0.03)
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    }
    mesh.visible = false
    const a = look()
    mesh.visible = true
    const b = look()
    const picture = canvas.toDataURL('image/png')
    // (motes and flags move by themselves: what is not the same twice without the sparks does not count)
    mesh.visible = false
    const c = look()
    mesh.visible = true
    const off = (p, q, i) => Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2])
    let n = 0
    for (let i = 0; i < a.length; i += 4) if (off(a, c, i) < 12 && off(a, b, i) > 50) n++
    return { n, picture }
  })
  say('the sparks can be seen', seen.n > 8, `${seen.n} pixels`)
  if (env.OUT) fs.writeFileSync(path.join(env.OUT, `${faction}-${width}x${height}${env.NOTCH ? '-notch' : ''}-sparks.png`), Buffer.from(seen.picture.split(',')[1], 'base64'))
  await page.evaluate(() => window.__bastions.cityView(null))
  await run(0.1)
  await shot('mending')
  await tap('.ebtc-open')
  await settle()
  say('the button counts', /\d%/.test(await page.innerText('.ebrc-pill')), JSON.stringify(await page.innerText('.ebrc-pill .ebtc-state')))
  await page.keyboard.press('Escape')
  await run(4)
  say('both sections are mended', Math.abs(await health('front-right-1') - 0.65) < 0.02 && Math.abs(await health('front-left-1') - 0.75) < 0.02, `${await health('front-right-1')} ${await health('front-left-1')}`)
  say('no shader was made after the order', await programs() === before, `${before} -> ${await programs()}`)
  await run(20)
  const c = await crew()
  say('they are back, and no ring is left', c.men === 4 && !c.rings && !c.sparks, JSON.stringify(c))
  await hurt('front-left-3', 0.3)
  await page.keyboard.press('Digit6')
  await run(8)
  say('key 6 sends them too', await health('front-left-3') > 0.35, String(await health('front-left-3')))
  if (!touch) {
    await run(34)
    await hurt('front-left-2', 0.3)
    await page.hover('.ebtc-open')
    await page.mouse.down()
    await settle()
    await page.hover('.ebrc-pill', { force: true })
    await page.mouse.up()
    await run(9)
    say('and so does press, slide, let go', await health('front-left-2') > 0.35, String(await health('front-left-2')))
  }
  await page.evaluate(() => window.__bastions.cityDefend(false))
  await page.waitForFunction(() => !document.querySelector('.ebrc-pill'))
  say('gone with the raid', true)
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 5).join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error('FAIL', e.message); process.exit(1) })

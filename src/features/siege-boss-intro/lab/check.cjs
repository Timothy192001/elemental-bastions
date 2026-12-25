// The champion's arrival in the built game (`npm run build` first): PASS / FAIL. The horn, the banner for 2.5 s and the bar
// with its calls; nothing of it lies on anything else of the raid's page, on the wall, at a cannon and out in the field.
// env: SIZE=844x390 (or any other), NOTCH=1 (a phone's safe areas), FACTION (tide: the city's; its raiders bring the
// champion), OUT=<folder> for pictures, ROOT (dist). HORN=1: only the four horns, rendered and measured.
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const repo = path.resolve(__dirname, '../../../..')
const root = path.resolve(repo, env.ROOT || 'dist')
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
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
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', env.HORN ? 'horn' : `${width}x${height}${env.NOTCH ? ' notch' : ''}`, what, ok ? '' : more) }

async function horns(browser) {
  const { outputFiles } = require(path.join(repo, 'node_modules/esbuild')).buildSync({ entryPoints: [path.join(__dirname, '../horn.ts')], bundle: true, format: 'iife', globalName: 'horn', write: false })
  const page = await browser.newPage()
  await page.addScriptTag({ content: outputFiles[0].text })
  for (const f of ['stone', 'tide', 'flame', 'gale']) {
    const r = await page.evaluate(async (f) => {
      const ctx = new OfflineAudioContext(1, 44100 * 3, 44100)
      const out = ctx.createGain()
      out.connect(ctx.destination)
      horn.blow(ctx, out, horn.hornOf(f), 0)
      const d = (await ctx.startRendering()).getChannelData(0)
      let peak = 0
      let sum = 0
      let end = 0
      let broken = 0
      for (let i = 0; i < d.length; i++) {
        const a = Math.abs(d[i])
        if (!Number.isFinite(a)) broken++
        peak = Math.max(peak, a)
        sum += a * a
        if (a > 0.01) end = i / 44100
      }
      return { peak, rms: Math.sqrt(sum / (44100 * 2.5)), end, broken }
    }, f)
    const text = `peak ${r.peak.toFixed(2)}, rms ${r.rms.toFixed(3)}, heard for ${r.end.toFixed(2)} s`
    say(`${f}: ${text}`, !r.broken && r.peak > 0.2 && r.peak * 0.42 < 0.9 && r.end > 2 && r.end < 2.7, text)
  }
}

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  if (env.HORN) {
    await horns(browser)
    await browser.close()
    process.exit(bad ? 1 : 0)
  }
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: touch, hasTouch: touch })
  const page = await ctx.newPage()
  page.setDefaultTimeout(40000)
  const errors = []
  // (three.js, when a raid is left while its shaders are still being compiled: so without this feature too)
  page.on('pageerror', (e) => { if (!/reading 'isReady'/.test(e.message)) errors.push(e.message) })
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)) })
  if (env.NOTCH) {
    const insets = width > height ? { left: 47, right: 47, bottom: 21 } : { top: 47, bottom: 34 }
    await (await ctx.newCDPSession(page)).send('Emulation.setSafeAreaInsetsOverride', { insets })
  }
  const city = env.FACTION || 'tide'
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    // how much is heard, whoever's AudioContext it is; and when the banner came and went
    window.__starts = 0
    const { start } = OscillatorNode.prototype
    OscillatorNode.prototype.start = function (...a) { window.__starts++; return start.apply(this, a) }
    window.__seen = {}
    new MutationObserver(() => {
      const on = !!document.querySelector('.ebbi-banner')
      const s = window.__seen
      if (on && !s.from) s.from = performance.now()
      if (!on && s.from && !s.to) s.to = performance.now()
    }).observe(document, { childList: true, subtree: true })
  }, city)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate((f) => { window.__bastions.openCity(f, { quality: 'low' }) }, city)
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  await page.evaluate(() => window.__bastions.cityDefend(true))
  await page.waitForSelector('.ebwp-go')
  await page[touch ? 'tap' : 'click']('.ebwp-go')
  await page.waitForFunction(() => document.querySelector('.ebsx-row') && document.querySelector('.ebus-gauge'), null, { polling: 200 })
  await page.evaluate(() => window.__bastions.cityHold(true))
  const run = (s) => page.evaluate((s) => window.__bastions.cityRun(s, true), s)
  const warp = (...a) => page.evaluate((a) => { window.__bastions.cityWarp(...a); window.__bastions.cityRun(0.2, true) }, a)
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${width}x${height}${env.NOTCH ? '-notch' : ''}-${n}.png`) })
  }
  /** What of ours lies on something else, runs out of its box or off the page. `mine`: selectors of whole boxes. */
  const lies = (mine) => page.evaluate((mine) => {
    const seen = (e) => {
      const r = e.getBoundingClientRect()
      if (!e.getClientRects().length || r.width <= 1 || r.height <= 1) return false
      for (let p = e; p; p = p.parentElement) { const s = getComputedStyle(p); if (s.visibility === 'hidden' || s.opacity === '0') return false }
      return true
    }
    const box = (e) => e.getBoundingClientRect()
    const cut = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5
    const name = (e) => `${e.className || e.tagName} "${e.textContent.trim().slice(0, 18)}" ${Object.values(box(e).toJSON()).slice(0, 4).map(Math.round)}`
    const own = [...document.querySelectorAll(mine)].filter(seen)
    const out = own.length ? [] : ['nothing there']
    const rest = [...document.querySelectorAll('button, .ebcw-state, .ebcw-note, .ebwd-banner *, .ebwd-gun, .ebwd-say, .ebsx-say, .ebut-say, .ebut > *, .ebus-gauge *, .ebsb-root, .ebtl-toast')].filter((e) => seen(e) && !e.closest('.ebbi'))
    for (const m of own) {
      const r = box(m)
      if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) out.push(`off the page ${name(m)}`)
      for (const o of rest) if (cut(r, box(o))) out.push(`${name(m)} on ${name(o)}`)
    }
    for (const t of document.querySelectorAll('.ebbi-who, .ebbi-call, .ebbi-line, .ebbi-banner b, .ebbi-banner i')) if (seen(t) && t.scrollWidth > t.clientWidth + 1) out.push(`text runs out: ${name(t)} ${t.scrollWidth}>${t.clientWidth}`)
    // (centred text runs out on both sides: its parts are asked too)
    for (const t of document.querySelectorAll('.ebbi-who > *')) if (seen(t) && (box(t).left < box(t.parentElement).left - 0.5 || box(t).right > box(t.parentElement).right + 0.5)) out.push(`text runs out: ${name(t)}`)
    return [...new Set(out)].join('; ')
  }, mine)

  // ---- it comes ----
  await page.evaluate(() => { const d = window.__bastions.cityRaid(); d.raid.wave = 4; d.raid.phase = 'rest'; d.raid.left = 9; d.health = 60; window.__bastions.cityWarp(4, 56, 0, 0) })
  await run(0.3)
  await page.waitForTimeout(600) // its body is built
  say('nothing before it sets out', !await page.$('.ebbi'))
  const before = await page.evaluate(() => window.__starts)
  await page.evaluate(() => window.__bastions.cityRaid().raid.sound())
  await run(0.2)
  await page.waitForSelector('.ebbi-banner', { state: 'attached' })
  const heard = await page.evaluate(() => window.__starts) - before
  // (a horn has nine pipes and more; whatever else starts in this moment is a few)
  say('its horn is blown', heard >= 9, `${heard} oscillators`)
  // the animation is held where everything stands, so a slow machine measures the same
  await page.waitForTimeout(200)
  const hold = (t) => page.evaluate((t) => { for (const a of document.querySelector('.ebbi').getAnimations({ subtree: true })) { a.pause(); a.currentTime = t } }, t)
  await hold(1100)
  const clash = await lies('.ebbi-banner')
  await shot('banner')
  say('the banner lies on nothing', !clash, clash)
  say('it names the champion', /siege champion/i.test(await page.textContent('.ebbi-banner')))
  await page.waitForSelector('.ebbi-bar:not([hidden])')
  const stood = await page.evaluate(() => (window.__seen.to - window.__seen.from) / 1000)
  // (the registry counts at most 0.1 s a frame: a machine that draws fewer than ten a second takes longer)
  say(`it stood ${stood.toFixed(2)} s`, stood > 2.4 && stood < 3.2, stood)
  say('the old bar gave way', await page.evaluate(() => { const o = document.querySelector('.ebsb-root'); return !!o && !o.getClientRects().length }))

  // ---- the bar, wherever the hero is, and with the orders' drawer open ----
  await page.waitForTimeout(400)
  const parts = '.ebbi-head, .ebbi-track, .ebbi-strain, .ebbi-line'
  const both = async (where) => {
    await page.waitForTimeout(300)
    let l = await lies(parts)
    await shot(where)
    say(`${where}: the bar lies on nothing`, !l, l)
    if (!await page.isVisible('.ebtc-open')) return
    await page[touch ? 'tap' : 'click']('.ebtc-open')
    await page.waitForTimeout(300)
    l = await lies(parts)
    say(`${where}: nor with the orders open`, !l, l)
    await page.keyboard.press('Escape')
  }
  const hurt = (share) => page.evaluate((share) => {
    const { raid } = window.__bastions.cityRaid()
    const c = raid.raiders.find((r) => r.most > 1e5)
    raid.hurt(c.id, { damage: share * 5000 })
    window.__bastions.cityRun(0.05, true)
  }, share)
  await run(2.4)
  await both('field')
  // (on a slow machine it is still walking in, and cannot be hurt)
  for (let i = 0; i < 80 && await page.getAttribute('.ebbi-track', 'aria-valuenow') === '100'; i++) { await hurt(0.02); await page.waitForTimeout(100) }
  await hurt(0.17)
  await page.waitForTimeout(200)
  say('a broken stance is told', /Stance broken/.test(await page.textContent('.ebbi-line')) && await page.getAttribute('.ebbi-line', 'data-kind') === 'open')
  await both('broken')
  await page.evaluate(() => document.querySelector('.ebcw-note').classList.add('on'))
  const order = await page.$('.ebtc-open') && page.keyboard.press('Digit3')
  await order
  await both('order')
  // half: enraged
  for (let i = 0; i < 12 && await page.getAttribute('.ebbi-bar', 'data-phase') === '1'; i++) { await hurt(0.07); await page.waitForTimeout(80) }
  await page.waitForTimeout(260)
  say('phase two is called', /Phase II · Enraged/.test(await page.textContent('.ebbi-call')) && /New: /.test(await page.textContent('.ebbi-line')), await page.textContent('.ebbi-bar'))
  let l = await lies(parts)
  await shot('phase2')
  say('and lies on nothing', !l, l)
  await warp(9.6, 40.4, 0, 7)
  await both('wall')
  await warp(12, 43.4, 0, 7)
  await page.keyboard.press('KeyE')
  await run(1)
  await both('gunner')
  await page.keyboard.press('KeyE')
  await run(1.2)
  for (let i = 0; i < 50 && await page.getAttribute('.ebbi-bar', 'data-phase') === '2'; i++) { await hurt(0.05); await page.waitForTimeout(80) }
  await page.waitForTimeout(260)
  say('phase three is called', /Phase III/.test(await page.textContent('.ebbi-call')))
  await shot('phase3')
  // every word it may have to say fits
  const long = await page.evaluate(() => {
    const line = document.querySelector('.ebbi-line')
    const text = line.firstChild
    const was = text.data
    line.dataset.kind = 'rage'
    const most = document.querySelector('.ebbi-bar').clientWidth
    const out = ["New: Winter's Eye", "New: Mountain's Echo", 'New: Crown of Cinders', 'New: Eye of the Tempest', 'Stance broken: strike!', 'Obsidian Cleaver'].filter((t) => { text.data = t; return line.scrollWidth > line.clientWidth || line.offsetWidth > most })
    text.data = was
    for (const n of ['Glacier Warden', 'Granite Juggernaut', 'Obsidian Warlord', 'Tempest Master']) {
      const s = document.querySelector('.ebbi-who span')
      const old = s.textContent
      s.textContent = n
      const [a, b] = [document.querySelector('.ebbi-who').getBoundingClientRect(), document.querySelector('.ebbi-who em').getBoundingClientRect()]
      if (b.right > a.right || s.getBoundingClientRect().left < a.left) out.push(n)
      s.textContent = old
    }
    return out.join(', ')
  })
  say('every name and attack fits', !long, long)
  // ---- and falls ----
  await hurt(1)
  await run(0.1)
  await page.waitForTimeout(300)
  say('its fall is told', /Champion fallen/.test(await page.textContent('.ebbi-call')))
  await shot('fallen')
  await page.evaluate(() => { const d = window.__bastions.cityRaid(); d.city.hitWall('war-gate', 1e6); window.__bastions.cityRun(0.3, true) })
  await page.waitForTimeout(300)
  say('gone when the raid is over', !await page.$('.ebbi') && await page.isVisible('.ebcw-end') && !await page.$('.ebct-root.ebbi-live, .ebct-root.ebbi-up, .ebct-root.ebbi-on, #ebbi-css'))
  await page.evaluate(() => window.__bastions.closeCity())
  await page.waitForTimeout(300)
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 5).join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

// The harbor in the built game (`npm run build` first): PASS / FAIL.
// env: PART (land: a bundle owed is brought, the note, the purse; siege: a siege is fought, then the same; look: pictures),
// SIZE (844x390; 390x844), FACTION (tide), OUT=<folder> for pictures, ROOT (dist), QUALITY (low; medium, high), TIME (midday)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
const touch = Math.min(width, height) < 700
const faction = env.FACTION || 'tide'
const part = env.PART || 'land'
const KEY = 'eb_base_harbor_v1'
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${width}x${height}`, what, ok ? '' : more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: touch, hasTouch: touch })).newPage()
  page.setDefaultTimeout(100000)
  const errors = []
  page.on('pageerror', (e) => { if (!/reading 'isReady'/.test(e.message)) errors.push(e.message) })
  page.on('console', (m) => { if (/harbor|feature|shader/i.test(m.text()) && m.type() !== 'log' && !/KHR_parallel_shader_compile/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(([f, key, owed]) => {
    if (localStorage.getItem('eb_tutorial_seen')) return
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-onboarding-v1', JSON.stringify({ version: 1, over: true, done: ['siege'] }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('elemental-bases-progress-v1', JSON.stringify({ version: 1, wallet: { gold: 420, essence: 80, shards: 0 }, levels: {}, at: Date.now() }))
    if (owed) localStorage.setItem(key, JSON.stringify({ version: 1, owed: [true] }))
  }, [faction, KEY, part !== 'siege'])
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${n}-${faction}-${width}x${height}.jpg`), type: 'jpeg', quality: 84 })
  }
  const ready = () => page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  const hold = (on) => page.evaluate((v) => window.__bastions.cityHold(v), on)
  const run = (s, draw) => page.evaluate(([t, d]) => window.__bastions.cityRun(t, d), [s, !!draw])
  const purse = () => page.evaluate(() => { const p = JSON.parse(localStorage.getItem('elemental-bases-progress-v1')); return [p.wallet.gold, p.wallet.essence, p.stone ?? 0] })
  const owed = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null')?.owed.length ?? 0, KEY)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })

  if (part === 'siege') {
    await page.evaluate((f) => void window.__bastions.startSiege('attacker', f, f === 'stone' ? 'gale' : 'stone'), faction)
    await page.waitForFunction(() => window.__bastions.siegeMatch(), null, { polling: 200 })
    await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
    await page.evaluate(() => { window.__bastions.advanceSim(1); window.__bastions.siegeMatch().end('attacker', 'core-destroyed') })
    await page.waitForFunction((k) => localStorage.getItem(k), KEY, { polling: 200 })
    say('a siege won is written down once', await owed() === 1, await owed())
    await page.waitForFunction(() => !document.getElementById('end').hidden, null, { polling: 200 })
    say('nothing of it in the fight', !await page.$('.ebhb-note'))
    // (the match was started by the hook: a page opened anew is the way home)
    await page.reload()
    await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  }
  await page.evaluate(([f, quality, time]) => { window.__bastions.openCity(f, { quality, time }) }, [faction, env.QUALITY || 'low', env.TIME || 'midday'])
  await ready()
  await hold(true)
  const before = await purse()
  const programs = () => page.evaluate(() => window.__bastions.cityInfo().programs)

  if (part === 'look') {
    await page.addStyleTag({ content: '.ebct-root > *:not(canvas), body > div:not(.ebct-root) { opacity: 0 !important }' })
    const view = async (n, from, to) => {
      await page.evaluate(([f, t]) => window.__bastions.cityView(f, t), [from, to])
      await run(0.04, true)
      await shot(n)
    }
    await page.evaluate(() => window.__bastions.cityWarp(4, 47, 0.8))
    await run(4 + 15)
    await view('coming', [-6, 2, 46], [6, 7.5, 52])
    await run(3 + 2)
    await view('lowering', [6, 2, 47], [16, 4, 51.5])
    await run(3)
    await view('near', [10, 1.8, 46.6], [16, 2.6, 51.5])
    await view('side', [24.5, 3, 46.6], [15, 5, 52])
    await view('astern', [3, 5, 55], [16, 5.2, 51.5])
    await view('load', [12.6, 1.8, 48.6], [16, 1, 51.5])
    await view('yard', [0, 3, 22], [6, 6, 50])
    await run(26 + 6)
    await view('leaving', [6, 2, 47], [28, 9, 52])
  } else {
    // (the first frame drawn makes some of the base's own)
    await run(1, true)
    const made = await programs()
    await run(3 + 18 + 3, true)
    say('not paid before it has landed', (await purse()).join() === before.join())
    await run(2, true)
    const got = (await purse()).map((n, i) => n - before[i])
    say('24 gold, 4 essence, 6 stone', got.join() === '24,4,6', got.join())
    say('nothing owed any more', await owed() === 0)
    say('no shader made for it', await programs() === made, `${made} -> ${await programs()}`)
    await hold(false)
    await page.waitForSelector('.ebhb-note', { timeout: 30000 })
    await page.waitForTimeout(300)
    const l = await page.evaluate(() => {
      const el = document.querySelector('.ebhb-note')
      const r = el.getBoundingClientRect()
      const out = []
      if (r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight) out.push('off the page')
      if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) out.push('text runs out')
      for (const o of document.querySelectorAll('body *')) {
        if (el.contains(o) || o.contains(el) || !o.matches('button, p, h1, h2, h3, [role=status], .ebwk-prompt, [class*=dial], [class*=compass]') || !o.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || !o.closest('.ebct-root, body > div')) continue
        // (the main menu lies under the city, and is hidden)
        if (o.closest('#menu, #hud, #boot')) continue
        const p = o.getBoundingClientRect()
        if (p.width && r.left < p.right - 0.5 && p.left < r.right - 0.5 && r.top < p.bottom - 0.5 && p.top < r.bottom - 0.5) out.push(`on ${o.className || o.tagName} "${o.textContent.trim().slice(0, 24)}"`)
      }
      return out.join('; ')
    })
    say('the note lies clear', !l, l)
    say('what it says', /harbor\+24 gold · \+4 essence · \+6 stone/.test(await page.textContent('.ebhb-note')), await page.textContent('.ebhb-note'))
    await shot(`${part}-note`)
    say('no button of its own', !await page.$('[class*=ebhb] button, button[class*=ebhb]'))
    await page.waitForSelector('.ebhb-note', { state: 'detached' })
    say('the note goes by itself', true)
  }
  say('no errors', !errors.length, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

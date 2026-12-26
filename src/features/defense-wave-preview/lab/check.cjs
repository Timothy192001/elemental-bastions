// The scouts' report in the built game (`npm run build` first): PASS / FAIL, both phones and a computer. It has the page to
// itself, nothing in it sticks out, the raid waits, every way of sending it away works, and the raid's page is whole after.
// env: SIZES=844x390,390x844,1280x720 · NOTCH=1 (safe areas) · FACTION (tide) · OUT=<folder> for pictures · ROOT (dist)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0

async function check(browser, size) {
  const [width, height] = size.split('x').map(Number)
  const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${size}${env.NOTCH ? ' notch' : ''}`, what, ok ? '' : more) }
  const touch = Math.min(width, height) < 700
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: touch, hasTouch: touch, deviceScaleFactor: env.OUT ? 2 : 1 })
  const page = await ctx.newPage()
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)) })
  if (env.NOTCH) await (await ctx.newCDPSession(page)).send('Emulation.setSafeAreaInsetsOverride', { insets: width > height ? { left: 47, right: 47, bottom: 21 } : { top: 47, bottom: 34 } })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, env.FACTION || 'tide')
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate((f) => { window.__bastions.openCity(f, { quality: 'low' }) }, env.FACTION || 'tide')
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  say('nothing on the walk', !await page.$('.ebwp'))
  const up = () => page.waitForSelector('.ebwp-card')
  const left = () => page.evaluate(() => window.__bastions.cityRaid()?.raid.left)
  const shown = () => page.isVisible('.ebwp-card')
  const hud = () => page.evaluate(() => document.querySelector('.ebcw-state').checkVisibility({ visibilityProperty: true }) && document.querySelector('.ebct-top').checkVisibility({ visibilityProperty: true }))
  // (the button for it is at the War Gate now)
  await page.evaluate(() => { window.__bastions.cityDefend(true) })
  await up()
  // a touch: it stays while it is read (and while a slow renderer draws)
  await page[touch ? 'tap' : 'click']('.ebwp-card h2')
  await page.waitForTimeout(300)
  const boxes = await page.evaluate(() => {
    const seen = (e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && e.getBoundingClientRect().width > 1
    const out = []
    const card = document.querySelector('.ebwp-card').getBoundingClientRect()
    if (card.left < 0 || card.top < 0 || card.right > innerWidth || card.bottom > innerHeight) out.push(`card off the page: ${[card.left, card.top, card.right, card.bottom].map(Math.round)} of ${innerWidth}x${innerHeight}`)
    const parts = [...document.querySelectorAll('.ebwp-card > *')]
    const cut = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5
    for (const p of parts) {
      const r = p.getBoundingClientRect()
      if (r.left < card.left || r.right > card.right || r.top < card.top || r.bottom > card.bottom || p.scrollWidth > p.clientWidth + 1) out.push(`${p.tagName} sticks out`)
      for (const q of parts) if (q !== p && cut(r, q.getBoundingClientRect())) out.push(`${p.tagName} on ${q.tagName}`)
    }
    for (const c of document.querySelectorAll('.ebwp td, .ebwp th span')) if (c.scrollWidth > c.clientWidth + 1) out.push(`text runs out: ${c.textContent}`)
    const go = document.querySelector('.ebwp-go').getBoundingClientRect()
    if (go.width < 44 || go.height < 44) out.push('small button')
    // whatever else can be seen or pressed on the page, but the city's picture
    for (const e of document.querySelectorAll('button, [role=button], [class^=ebcw-], [class^=ebwd-], [class^=ebtc-], [class^=ebsx-], [class^=ebus-], [class^=ebut-]')) {
      if (e.closest('.ebwp') || !seen(e)) continue
      const r = e.getBoundingClientRect()
      const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
      if (at && e.contains(at)) out.push(`also there: ${e.className || e.tagName}`)
    }
    return [...new Set(out)].join('; ')
  })
  say('it has the page to itself, and nothing in it overlaps or sticks out', !boxes, boxes)
  const told = await page.evaluate(() => {
    const row = (k) => [...document.querySelectorAll(`.ebwp tr.ebwp-${k} td`)].map((d) => Number(d.textContent) || 0).join()
    return `${document.querySelectorAll('.ebwp tbody tr:not(.ebwp-group)').length} kinds, champions ${row('champion')}, rams ${row('ram')}, trebuchets ${row('trebuchet')}`
  })
  say('all seven kinds, and who leads and which engines come in each of the three waves', told === '7 kinds, champions 0,1,1, rams 0,1,2, trebuchets 0,1,2', told)
  if (env.OUT) {
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${size}${env.NOTCH ? '-notch' : ''}.png`) })
  }
  say('the raid waits', Math.abs(await left() - 10) < 0.15, String(await left()))
  await page[touch ? 'tap' : 'click']('.ebwp-go')
  await page.waitForTimeout(300)
  say('the button sends it away, the raid\'s page is back and its clock runs', !await shown() && await hud() && await left() < 9.8)
  const again = async () => {
    await page.evaluate(() => window.__bastions.cityDefend(false))
    await page.evaluate(() => window.__bastions.cityDefend(true))
    await up()
  }
  await again()
  await page.keyboard.press('Escape')
  say('Escape closes it and stays on the walls', !await shown() && !!await left())
  await again()
  await page.keyboard.press('Digit5')
  await page.waitForTimeout(400)
  const order = await page.evaluate(() => window.__bastions.cityInfo().defense.order)
  say('5 closes it and gives the order that it names', !await shown() && order === 'man-cannons', `${await shown()} ${order}`)
  await again()
  await page.waitForSelector('.ebwp-card', { state: 'detached' })
  say('it goes by itself, before the first wave', await page.evaluate(() => window.__bastions.cityInfo().defense.phase) === 'muster')
  await again()
  await page.evaluate(() => window.__bastions.closeCity())
  await page.waitForTimeout(300)
  say('nothing left when the city is shut', !await page.$('.ebwp'))
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 5).join('\n'))
  await ctx.close()
}

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  for (const s of (env.SIZES || '844x390,390x844,1280x720').split(',')) await check(browser, s).catch((e) => { bad++; console.log('FAIL', s, e.message.slice(0, 500)) })
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})()

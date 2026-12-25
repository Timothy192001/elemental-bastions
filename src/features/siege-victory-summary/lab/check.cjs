// The scorecard in the built game (`npm run build` first): PASS / FAIL. A raid is held and one is lost, fast but by the
// raid's own rules; the card has the page to itself, nothing in it sticks out or overlaps, it pays once, and both buttons
// work with one tap. env: SIZES=844x390,390x844,1280x720 · NOTCH=1 · FACTION (tide) · OUT=<folder> for pictures · ROOT (dist)
// EXTRA=1 puts one more button on the card, as photo mode does
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
const faction = env.FACTION || 'tide'
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0

/** Plays the raid to its end, a second of it a frame, without drawing. */
const play = async (well) => {
  const b = window.__bastions
  const d = b.cityRaid()
  b.cityHold(true)
  if (well) d.order('man-cannons')
  d.raid.sound()
  for (let i = 0; i < 1500 && !d.raid.over; i++) {
    for (let k = 0; k < 10; k++) {
      if (well) {
        if (d.gate.portcullis.state === 'raised') d.portcullis()
        if (d.gate.braces.standing === 0 && d.gate.doorsFree && d.raid.phase !== 'wave') d.brace()
        if (d.raid.living.filter((r) => r.z < 48).length >= 4) d.drop()
        // (the champion of the last wave is no matter for this check)
        if (d.raid.wave === 5) for (const r of d.raid.living) if (r.kind === 'ram') d.raid.hurt(r.id, { damage: 200 })
      }
      b.cityRun(0.1, false)
    }
    await new Promise((r) => requestAnimationFrame(r))
  }
  b.cityHold(false)
  return { phase: d.raid.phase, felled: d.raid.felled, coins: JSON.parse(localStorage.getItem('eb_progression_v1') || '{}').coins || 0 }
}

const look = () => {
  const out = []
  const box = document.querySelector('.ebvs-end>div')
  const card = box.getBoundingClientRect()
  if (card.left < 0 || card.top < 0 || card.right > innerWidth || card.bottom > innerHeight) out.push(`card off the page: ${[card.left, card.top, card.right, card.bottom].map(Math.round)} of ${innerWidth}x${innerHeight}`)
  const parts = [...box.querySelectorAll('h3,:scope>p,.ebvs-waves,.ebvs-tiles article,.ebvs-by,.ebvs-pay,button')]
  const cut = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5
  for (const p of parts) {
    const r = p.getBoundingClientRect()
    if (r.left < card.left || r.right > card.right || r.top < card.top || r.bottom > card.bottom || p.scrollWidth > p.clientWidth + 1) out.push(`${p.className || p.tagName} sticks out`)
    for (const q of parts) if (q !== p && cut(r, q.getBoundingClientRect())) out.push(`${p.className || p.tagName} on ${q.className || q.tagName}`)
  }
  for (const c of box.querySelectorAll('td,th,small,strong,h4,dt,dd,.ebvs-meter')) if (c.scrollWidth > c.clientWidth + 1 && getComputedStyle(c).display !== 'inline') out.push(`text runs out: ${c.textContent}`)
  for (const b of box.querySelectorAll('button')) if (b.getBoundingClientRect().height < 44 || b.getBoundingClientRect().width < 44) out.push('small button')
  // whatever else can be seen on the page, but the city's picture
  for (const e of document.querySelectorAll('.ebct-root *')) {
    if (e.closest('.ebvs-end') || e.tagName === 'CANVAS' || e.children.length || !e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue
    const r = e.getBoundingClientRect()
    if (r.width > 1 && r.height > 1 && (e.textContent.trim() || e.closest('button'))) out.push(`also there: ${e.closest('[class]').className} ${e.textContent.trim().slice(0, 30)}`)
  }
  return [...new Set(out)].join('; ')
}

async function check(browser, size) {
  const [width, height] = size.split('x').map(Number)
  const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${size}${env.NOTCH ? ' notch' : ''}`, what, ok ? '' : more) }
  const touch = Math.min(width, height) < 700
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: touch, hasTouch: touch, deviceScaleFactor: env.OUT ? 2 : 1 })
  const page = await ctx.newPage()
  page.setDefaultTimeout(90000)
  const press = (s) => page[touch ? 'tap' : 'click'](s)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /siege-victory/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  if (env.NOTCH) await (await ctx.newCDPSession(page)).send('Emulation.setSafeAreaInsetsOverride', { insets: width > height ? { left: 47, right: 47, bottom: 21 } : { top: 47, bottom: 34 } })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, faction)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate((f) => { window.__bastions.openCity(f, { quality: 'low' }) }, faction)
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  await page.evaluate(() => window.__bastions.cityDefend(true))
  const muster = async () => {
    // (the scouts' report holds the raid until it is sent away)
    await page.waitForSelector('.ebwp-go')
    await press('.ebwp-go')
    await page.waitForSelector('.ebwp', { state: 'detached' })
  }
  await muster()

  for (const [what, well] of [['held', true], ['lost', false]]) {
    const before = await page.evaluate(() => JSON.parse(localStorage.getItem('eb_progression_v1') || '{}').coins || 0)
    const end = await page.evaluate(play, well)
    say(`the raid is ${what}`, end.phase === what, JSON.stringify(end))
    await page.waitForSelector('.ebvs-end')
    await page.waitForTimeout(600)
    if (env.EXTRA) await page.evaluate(() => { const b = Object.assign(document.createElement('button'), { className: 'ebsn-after', textContent: 'Take a photo' }); document.querySelector('.ebvs-end>div').append(b) })
    if (env.OUT) {
      fs.mkdirSync(env.OUT, { recursive: true })
      await page.screenshot({ path: path.join(env.OUT, `${size}${env.NOTCH ? '-notch' : ''}-${what}.png`) })
    }
    const boxes = await page.evaluate(look)
    say(`${what}: the card has the page to itself, nothing in it overlaps or sticks out`, !boxes, boxes)
    const told = await page.evaluate(() => ({ paid: +document.querySelector('dd.ebvs-total').textContent, tiles: document.querySelector('.ebvs-tiles').textContent, coins: JSON.parse(localStorage.getItem('eb_progression_v1') || '{}').coins || 0 }))
    say(`${what}: ${told.paid} Coins paid, once, as the card says`, told.paid > 0 && told.coins === before + told.paid, JSON.stringify({ before, ...told }))
    say(`${what}: raiders told are the raid's`, told.tiles.includes(`of ${end.felled} raiders`) || (await page.evaluate(() => document.querySelector('.ebvs-tiles').textContent)).includes(`of ${end.felled} raiders`), told.tiles)
    if (what === 'held') {
      await press('.ebvs-end [data-end="again"]')
      await page.waitForFunction(() => window.__bastions.cityRaid()?.raid.phase === 'muster')
      await muster()
      say('Replay: a new raid at one tap, the card gone and the raid\'s page back', await page.evaluate(() => !document.querySelector('.ebvs-end') && document.querySelector('.ebcw-state').checkVisibility({ visibilityProperty: true }) && document.querySelector('.ebct-top button').checkVisibility({ visibilityProperty: true })))
    } else {
      await press('.ebvs-end [data-end="leave"]')
      await page.waitForFunction(() => !window.__bastions.cityRaid())
      await page.waitForTimeout(300)
      say('Return to City: one tap, on foot again', await page.evaluate(() => !document.querySelector('.ebvs-on,.ebcw') && document.querySelector('.ebct-top button').checkVisibility({ visibilityProperty: true })))
    }
  }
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

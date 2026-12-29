// Can a siege's words be read? In the built game, the same still frame with this feature's styles off and on: how much the
// announcer's letters stand out from what is behind them, whether the clock is inside its card, and that a long line lies
// over no other part of the HUD. Prints PASS or FAIL per point.
//   npm run build && node src/features/siege-clear-words/lab/check.cjs
//   SIZE=844x390 (default) | 390x844 | 667x375, SIDE=attacker (default) | defender, EL / FOE, OUT=<folder> for pictures
const { chromium } = require('playwright')
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')

const { SIZE = '844x390', SIDE = 'attacker', EL = 'flame', FOE = 'stone', OUT } = process.env
const [width, height] = SIZE.split('x').map(Number)
const root = path.join(__dirname, '../../../../dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return void r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
// the longest the game says, a middling one and a short one
const LINES = SIDE === 'attacker'
  ? ['Stone cracks walls, not the gate: send them left or right.', 'Their army holds the field. Break it before the wall!', 'Their first line gives way!']
  : ['Strike the winch by the gate to drop the portcullis, or raise it.', 'Hold your ground! Let them spend themselves on our walls.', 'The wall is breached!']
let bad = 0
const ok = (name, good, more) => {
  if (!good) bad++
  console.log(`${good ? 'PASS' : 'FAIL'}  ${name}  (${more})`)
}

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a quarter of the size until play begins: the software renderer draws the walk-up slowly)
  const page = await browser.newPage({ viewport: { width: Math.round(width / 4), height: Math.round(height / 4) }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text().slice(0, 200)))
  await page.addInitScript((faction) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ faction }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
  }, EL)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.evaluate(([s, a, b]) => void window.__bastions.startSiege(s, a, b, {}), [SIDE, EL, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.waitForFunction(() => {
    window.__bastions.siegeSkip()
    return document.body.dataset.state === 'play'
  }, null, { polling: 200 })
  await page.evaluate(() => window.__bastions.filmLook(true))
  await page.setViewportSize({ width, height })
  await page.waitForTimeout(500)

  const feature = (on) => page.evaluate((v) => { document.getElementById('siege-clear-words-css').disabled = !v }, on)
  const say = (line) => page.evaluate((t) => {
    const s = document.createElement('span')
    s.textContent = t
    s.style.animation = 'none'
    const c = document.getElementById('ebf-call')
    c.replaceChildren(s)
    c.hidden = false
  }, line)
  /** WCAG contrast of the letters against each pixel behind them (their shadow and plate included): the worst tenth, and the middle. */
  const contrast = async () => {
    const rows = await page.evaluate(() => {
      const s = document.querySelector('#ebf-call span')
      const ink = getComputedStyle(s).color
      const range = document.createRange()
      range.selectNodeContents(s)
      const boxes = [...range.getClientRects()].map((r) => ({ x: r.x, y: r.y, w: r.width, h: r.height }))
      s.style.setProperty('-webkit-text-fill-color', 'transparent')
      return { ink, boxes }
    })
    const png = (await page.screenshot({ type: 'png' })).toString('base64')
    return page.evaluate(async ({ ink, boxes, png: data }) => {
      document.querySelector('#ebf-call span').style.removeProperty('-webkit-text-fill-color')
      const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob())
      const c = new OffscreenCanvas(img.width, img.height).getContext('2d')
      c.drawImage(img, 0, 0)
      const lin = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
      const lum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
      const L = lum(...ink.match(/[\d.]+/g).slice(0, 3).map(Number))
      const all = []
      for (const b of boxes) {
        const d = c.getImageData(Math.round(b.x), Math.round(b.y), Math.max(1, Math.round(b.w)), Math.max(1, Math.round(b.h))).data
        for (let i = 0; i < d.length; i += 4) {
          const l = lum(d[i], d[i + 1], d[i + 2])
          all.push((Math.max(L, l) + 0.05) / (Math.min(L, l) + 0.05))
        }
      }
      all.sort((p, q) => p - q)
      return { low: all[Math.floor(all.length * 0.1)], mid: all[all.length >> 1] }
    }, { ...rows, png })
  }
  /** What the announcer's lines lie over, or reach past. */
  const clashes = () => page.evaluate(() => {
    const lines = [...document.querySelector('#ebf-call span').getClientRects()]
    const out = lines.some((r) => r.left < 0 || r.right > innerWidth + 0.5) ? ['the page\'s edge'] : []
    const sel = '.ebsg-status,.ebsg-map,#btn-pause,#vitals,.ebod-open,.ebod-drawer,.ebmo-squads,#ebe-touch:not([hidden]) button,#ebw-bar,.ebe-stam'
    for (const e of document.querySelectorAll(sel)) {
      if (!e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue
      const b = e.getBoundingClientRect()
      if (lines.some((r) => Math.min(r.right, b.right) - Math.max(r.left, b.left) > 1 && Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 1)) out.push(e.className || e.id)
    }
    // two plates over each other would be a darker bar between the lines
    if (lines.some((r, i) => i && r.top < lines[i - 1].bottom - 0.6 && r.top > lines[i - 1].top + 2)) out.push('itself')
    return out
  })
  /** What the status card lies over. */
  const cardClashes = () => page.evaluate(() => {
    const a = document.querySelector('.ebsg-status').getBoundingClientRect()
    return [...document.querySelectorAll('#btn-pause,.ebsg-map,.ebod-open,.ebod-drawer,.ebmo-squads,#vitals')].filter((e) => {
      const b = e.getBoundingClientRect()
      return e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
    }).map((e) => e.className || e.id)
  })
  /** How far the clock is past its card's inner edge, px, for each title the card can have, and the card's box. */
  const clock = () => page.evaluate(() => {
    const card = document.querySelector('.ebsg-status')
    const [title, time] = card.querySelector('.ebsg-top').children
    const was = title.textContent
    let past = -1e3
    let box = null
    for (const t of ['Break the wall', 'Hold the wall', 'Take the Citadel', 'Hold the Citadel']) {
      title.textContent = t
      const c = card.getBoundingClientRect()
      past = Math.max(past, time.getBoundingClientRect().right - (c.right - parseFloat(getComputedStyle(card).paddingRight)))
      if (!box || c.width > box.w) box = { w: c.width, x: c.x, r: c.right }
    }
    title.textContent = was
    return { past, box }
  })
  const shot = async (n) => {
    if (!OUT) return
    fs.mkdirSync(OUT, { recursive: true })
    await page.screenshot({ path: path.join(OUT, `${n}-${SIDE}-${SIZE}.jpg`), type: 'jpeg', quality: 88 })
  }

  const got = { off: [], on: [] }
  const over = { off: new Set(), on: new Set() }
  for (let k = 0; k < 3; k++) {
    await page.evaluate((i) => {
      const b = window.__bastions
      b.hold({ forward: i ? 1 : 0, yaw: [0, 0.5, -0.4][i] })
      b.setHealth(1)
      b.playOut(2, 1 / 30)
      b.hold({ forward: 0 })
      b.frameCost(1, false, b.filmClock())
    }, k)
    for (const on of [false, true]) {
      await feature(on)
      for (const line of LINES) {
        await say(line)
        for (const c of await clashes()) over[on ? 'on' : 'off'].add(c)
      }
      await say(LINES[k])
      got[on ? 'on' : 'off'].push(await contrast())
      await shot(`${k}-${on ? 'on' : 'off'}`)
    }
  }
  // with the Orders tray open, where the captions have another place
  const tray = { off: new Set(), on: new Set() }
  await page.evaluate(() => window.__bastions.filmLook(false))
  await page.tap('.ebod-open')
  await page.waitForFunction(() => !document.querySelector('.ebod-drawer').hidden && document.body.classList.contains('ebmo-open'))
  await page.evaluate(() => window.__bastions.filmLook(true))
  for (const on of [false, true]) {
    await feature(on)
    for (const line of LINES) {
      await say(line)
      const shown = await page.evaluate(() => getComputedStyle(document.getElementById('ebf-call')).visibility !== 'hidden')
      if (shown) for (const c of await clashes()) tray[on ? 'on' : 'off'].add(c)
      for (const c of await cardClashes()) tray[on ? 'on' : 'off'].add(`card: ${c}`)
    }
    await say(LINES[1])
    await shot(`tray-${on ? 'on' : 'off'}`)
  }
  const low = (l) => Math.min(...l.map((g) => g.low))
  const mid = (l) => Math.min(...l.map((g) => g.mid))
  const n = (v) => v.toFixed(1)
  // (4.5 to 1 is what WCAG asks of small text)
  ok('the announcer can be read', low(got.on) >= 4.5, `worst tenth ${n(low(got.off))} -> ${n(low(got.on))} to 1, middle ${n(mid(got.off))} -> ${n(mid(got.on))}`)
  ok('its lines lie over nothing new', [...over.on].every((c) => over.off.has(c)), `before: ${[...over.off].join(', ') || 'nothing'}; now: ${[...over.on].join(', ') || 'nothing'}`)
  ok('nor with the Orders tray open', [...tray.on].every((c) => tray.off.has(c)), `before: ${[...tray.off].join(', ') || 'nothing'}; now: ${[...tray.on].join(', ') || 'nothing'}`)
  await feature(false)
  const before = await clock()
  await feature(true)
  const now = await clock()
  ok('the clock is inside its card, whatever the title', now.past <= 0.5, `past its row by ${n(before.past)} -> ${n(now.past)} px; the card at most ${n(before.box.w)} -> ${n(now.box.w)} px wide`)
  ok('the card is on the page and keeps its right edge', now.box.x >= 0 && Math.abs(now.box.r - before.box.r) < 0.6, `${n(now.box.x)} to ${n(now.box.r)}`)
  ok('no errors', !errors.length, errors.slice(0, 3).join(' / ') || 'none')
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => {
  console.error(e)
  process.exit(1)
})

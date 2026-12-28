// The army before the walls in the built game, with real taps and keys on a phone's page: prints PASS or FAIL per point.
//   npm run build && node src/features/siege-home-army/lab/check.cjs
//   SIZE=844x390 (default) | 390x844, OUT=<folder> for pictures
const { chromium } = require('playwright')
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')

const { SIZE = '844x390', OUT } = process.env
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
let bad = 0
const ok = (name, good, more = '') => {
  if (!good) bad++
  console.log(`${good ? 'PASS' : 'FAIL'}  ${name}${more === '' ? '' : `  (${more})`}`)
}

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text().slice(0, 200)))
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', '{"faction":"flame"}')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
  })
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  const frames = (n) => page.evaluate((k) => new Promise((d) => {
    const f = () => (k-- > 0 ? requestAnimationFrame(f) : d())
    f()
  }), n)
  /** Game seconds without a picture, then a few frames for the page. */
  const run = async (s) => {
    await page.evaluate((t) => {
      const b = window.__bastions
      b.filmLook(true)
      b.advanceSim(t)
      b.filmLook(false)
    }, s)
    await frames(3)
  }
  const seen = (sel) => page.evaluate((s) => [...document.querySelectorAll(s)]
    .filter((b) => b.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
    .map((b) => {
      const r = b.getBoundingClientRect()
      const cut = [...b.querySelectorAll('b,small')].filter((t) => t.checkVisibility()).some((t) => {
        const q = t.getBoundingClientRect()
        return q.left < r.left || q.right > r.right
      })
      return { name: b.querySelector('b')?.textContent ?? b.textContent.trim(), cut, x: r.x, y: r.y, r: r.right, b: r.bottom }
    }), sel)
  const shot = async (n) => {
    if (!OUT) return
    fs.mkdirSync(OUT, { recursive: true })
    await page.screenshot({ path: path.join(OUT, `${n}-${SIZE}.jpg`), type: 'jpeg', quality: 84 })
  }
  const state = () => page.evaluate(() => ({
    open: !document.querySelector('.ebod-drawer').hidden,
    note: document.querySelector('.ebod-note').textContent,
    lit: [...document.querySelectorAll('.ebha-row [aria-pressed=true]')].map((b) => b.querySelector('b').textContent).join(),
    army: window.__bastions.siegeInfo().followers.find((f) => f.id === 'siege-home-army'),
  }))
  const tapOpen = async () => {
    await page.tap('.ebod-open')
    await frames(8)
  }

  await page.evaluate(() => void window.__bastions.startSiege('defender', 'flame', 'stone', {}))
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.waitForFunction(() => {
    window.__bastions.siegeSkip()
    return document.body.dataset.state === 'play'
  }, null, { polling: 200 })
  await run(1)
  let s = await state()
  ok('they stand before the walls', s.army && s.army.left === s.army.of && s.army.of >= 24, `${s.army?.left} of ${s.army?.of}`)
  ok('at rest: one Orders button', (await seen('.ebod button')).length === 1)
  // the hero behind the first line, so that it is seen as the player sees it
  await page.evaluate(() => window.__bastions.warp(4, -78))
  await run(2)
  await shot('1-field')
  await tapOpen()
  ok('the tray opens with the orders alone', !(await seen('.ebha-row button')).length)
  await page.tap('.ebho-more')
  await frames(6)
  const all = await seen('.ebod-drawer button')
  const off = all.filter((b) => b.x < -0.5 || b.y < -0.5 || b.r > width + 0.5 || b.b > height + 0.5 || b.r - b.x < 43.5 || b.b - b.y < 43.5)
  const over = all.flatMap((a, i) => all.slice(i + 1).filter((b) => Math.min(a.r, b.r) - Math.max(a.x, b.x) > 1 && Math.min(a.b, b.b) - Math.max(a.y, b.y) > 1).map((b) => `${a.name} / ${b.name}`))
  ok('behind More: the three orders', ['Field Line', 'Under Guns', 'Strike Back'].every((n) => all.some((b) => b.name === n)), all.map((b) => b.name).join(', '))
  ok('on the page, 44 px, apart', !off.length && !over.length, [...off.map((b) => `${b.name} ${b.x | 0},${b.y | 0},${b.r | 0},${b.b | 0}`), ...over].join('; '))
  ok('no word is cut off', !all.some((b) => b.cut), all.filter((b) => b.cut).map((b) => b.name).join())
  ok('the line is lit', (await state()).lit === 'Field Line', (await state()).lit)
  await shot('2-orders')
  await page.tap('[data-home=back]')
  await frames(4)
  s = await state()
  ok('given: the tray shuts, they fall back', !s.open && s.army.order === 'back', s.army.order)
  await shot('3-word')
  await run(10)
  await shot('4-under-guns')
  await tapOpen()
  await page.keyboard.press('Digit9')
  await frames(4)
  s = await state()
  ok('9 is the countercharge while the tray is open', !s.open && s.army.order === 'strike', s.army.order)
  await run(3)
  await tapOpen()
  await page.tap('.ebho-more')
  await frames(4)
  await page.tap('[data-home=strike]')
  await frames(4)
  s = await state()
  ok('the same again: the tray stays and says why', s.open && /already/.test(s.note), s.note)
  await run(16)
  s = await state()
  ok('it ends by itself', s.army.order === 'back', `${s.army.order}, ${s.army.left} of ${s.army.of} left`)
  await shot('5-fight')
  ok('no errors', !errors.length, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => {
  console.error(e)
  process.exit(1)
})

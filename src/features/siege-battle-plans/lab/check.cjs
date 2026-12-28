// The battle plans in the built game, with real taps and keys on a phone's page: prints PASS or FAIL per point.
//   npm run build && node src/features/siege-battle-plans/lab/check.cjs
//   PART=pincer (default) | feint | keys, SIZE=844x390 (default) | 390x844, OUT=<folder> for pictures
const { chromium } = require('playwright')
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')

const { PART = 'pincer', SIZE = '844x390', OUT } = process.env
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
      const cut = [...b.querySelectorAll('b,small')].some((t) => {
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
    label: document.querySelector('.ebod-open small').textContent,
    open: !document.querySelector('.ebod-drawer').hidden,
    note: document.querySelector('.ebod-note').textContent,
    lit: [...document.querySelectorAll('.ebod-tiles [aria-pressed=true]')].map((b) => b.querySelector('b').textContent).join(),
    orders: [...window.__bastions.siegeMatch().commander.orders.values()].map((o) => o.command).join(),
  }))
  const tapOpen = async () => {
    await page.tap('.ebod-open')
    await frames(8)
  }

  await page.evaluate(() => void window.__bastions.startSiege('attacker', 'flame', 'stone', {}))
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.waitForFunction(() => {
    window.__bastions.siegeSkip()
    return document.body.dataset.state === 'play'
  }, null, { polling: 200 })
  await run(1)
  ok('at rest: one Orders button, no plan on the field', (await seen('.ebod button')).length === 1)
  await tapOpen()
  ok('the tray opens with the orders alone', !(await seen('.ebbp-row button')).length)

  if (PART === 'keys') {
    await page.keyboard.press('Digit9')
    await frames(4)
    let s = await state()
    ok('9 is the Shield March while the tray is open', !s.open && s.label === 'Shields up' && /^(shield-march,?)+$/.test(s.orders), `${s.label}: ${s.orders}`)
    await page.keyboard.press('Digit7')
    await frames(4)
    ok('and with the tray shut the keys are not ours', (await state()).label === 'Shields up')
    await tapOpen()
    await page.keyboard.press('Digit9')
    await frames(4)
    s = await state()
    ok('the same again: the tray stays and says why', s.open && /way/.test(s.note), s.note)
    await page.tap('[data-id=charge]')
    await run(1)
    s = await state()
    ok('Charge ends it, and is on the button', s.label === 'Charge' && /^(attack-wall,?)+$/.test(s.orders), `${s.label}: ${s.orders}`)
    await tapOpen()
    s = await state()
    ok('and it alone is lit', s.lit === 'Charge', s.lit)
    await page.keyboard.press('Digit7')
    await run(1)
    await tapOpen()
    await page.tap('[data-id=charge]')
    await run(1)
    s = await state()
    ok('the order that stood before the plan, once more: its name is back', s.label === 'Charge', s.label)
  } else {
    await page.tap('.ebho-more')
    await frames(4)
    const all = await seen('.ebod-drawer button')
    const off = all.filter((b) => b.x < -0.5 || b.y < -0.5 || b.r > width + 0.5 || b.b > height + 0.5 || b.r - b.x < 43.5 || b.b - b.y < 43.5)
    const over = all.flatMap((a, i) => all.slice(i + 1).filter((b) => Math.min(a.r, b.r) - Math.max(a.x, b.x) > 1 && Math.min(a.b, b.b) - Math.max(a.y, b.y) > 1).map((b) => `${a.name} / ${b.name}`))
    ok('behind More: the three plans', ['Pincer', 'Feint', 'Shield March'].every((n) => all.some((b) => b.name === n)), all.map((b) => b.name).join(', '))
    ok('on the page, 44 px, apart', !off.length && !over.length, [...off.map((b) => b.name), ...over].join('; '))
    ok('no word is cut off', !all.some((b) => b.cut), all.filter((b) => b.cut).map((b) => b.name).join())
    await shot('1-plans')
    await page.tap(`[data-plan=${PART}]`)
    await frames(4)
    let s = await state()
    const [first, then] = PART === 'pincer' ? ['Pincer: forming', 'Pincer: strike!'] : ['Feint: luring', 'Feint: strike!']
    ok('given: the tray shuts, the button says so', !s.open && s.label === first, `${s.label}: ${s.orders}`)
    const fit = await page.evaluate(() => {
      const b = document.querySelector('.ebod-open').getBoundingClientRect()
      const q = document.querySelector('.ebod-open small').getBoundingClientRect()
      return q.right <= b.right && b.right <= innerWidth && !document.elementsFromPoint(b.right - 2, b.top + 4).some((e) => e.matches('.ebsg-card'))
    })
    ok('the word fits the button', fit)
    await run(9)
    await shot('2-forming')
    for (let i = 0; i < 12 && (s = await state()).label === first; i++) await run(2)
    ok('the strike is on the button', s.label === then, `${s.label}: ${s.orders}`)
    await run(5)
    await shot('3-strike')
  }
  ok('no errors', !errors.length, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => {
  console.error(e)
  process.exit(1)
})

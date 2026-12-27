// Clean HUD and orders in the built game, with real taps and keys on a phone's page: prints PASS or FAIL per point.
//   npm run build && node src/features/clean-hud-orders/lab/check.cjs
//   PART=attack (default) | keys | defend | raid | base, SIZE=844x390 (default) | 390x844, SHOTS=<folder> for pictures
const { chromium } = require('playwright')
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')

const { PART = 'attack', SIZE = '844x390', SHOTS } = process.env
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
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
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
  const run = async (s) => {
    await page.evaluate((t) => {
      const b = window.__bastions
      b.filmLook(true)
      b.advanceSim(t)
      b.filmLook(false)
    }, s)
    await frames(3)
  }
  /** What can be seen of the buttons under `sel`, and their boxes. */
  const seen = (sel) => page.evaluate((s) => [...document.querySelectorAll(s)]
    .filter((b) => b.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
    .map((b) => {
      const r = b.getBoundingClientRect()
      return { name: b.querySelector('b')?.textContent ?? b.textContent.trim(), x: r.x, y: r.y, r: r.right, b: r.bottom }
    }), sel)
  const names = (l) => l.map((b) => b.name).join(', ')
  /** Big enough for a thumb, on the page, none over another. */
  const fits = (name, l) => {
    const off = l.filter((b) => b.x < -0.5 || b.y < -0.5 || b.r > width + 0.5 || b.b > height + 0.5 || b.r - b.x < 43.5 || b.b - b.y < 43.5)
    const over = l.flatMap((a, i) => l.slice(i + 1).filter((b) => Math.min(a.r, b.r) - Math.max(a.x, b.x) > 1 && Math.min(a.b, b.b) - Math.max(a.y, b.y) > 1).map((b) => `${a.name} / ${b.name}`))
    ok(`${name}: on the page, 44 px, apart`, l.length > 0 && !off.length && !over.length, [names(off), ...over].filter(Boolean).join('; ') || `${l.length} buttons`)
  }
  const shot = async (n) => SHOTS && page.screenshot({ path: path.join(SHOTS, `${PART}-${n}-${SIZE}.jpg`), type: 'jpeg', quality: 80 })
  const open = () => page.evaluate(() => !document.querySelector('.ebod-drawer').hidden)
  const TILES = '.ebod-drawer button'
  const tapOpen = async () => {
    await page.tap('.ebod-open')
    await frames(8)
  }
  const label = () => page.evaluate(() => document.querySelector('.ebod-open small').textContent)
  /** More and back again, with a look at both. */
  const pages = async (first) => {
    const orders = await seen(TILES)
    ok('the tray opens with the orders and nothing else', names(orders) === first, names(orders))
    fits('orders', orders)
    await shot('orders')
    await page.tap('.ebho-more')
    await frames(4)
    const more = await seen(TILES)
    ok('More has the rest', more.length > 1 && !more.some((b) => b.name === 'Charge'), names(more))
    fits('More', more)
    await shot('more')
    await page.tap('.ebho-more')
    await frames(4)
    ok('and back', names(await seen(TILES)) === first)
  }

  if (PART === 'attack' || PART === 'keys' || PART === 'defend') {
    await page.evaluate((p) => void window.__bastions.startSiege(p, 'flame', 'stone', {}), PART === 'defend' ? 'defender' : 'attacker')
    await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up)
    await page.waitForFunction(() => {
      window.__bastions.siegeSkip()
      return document.body.dataset.state === 'play'
    }, null, { polling: 200 })
    await run(1)
    ok('shut: one Orders button, no order on the field', (await seen('.ebod button')).length === 1)
    await shot('rest')
    await tapOpen()
  }

  if (PART === 'attack') {
    await pages('Charge, Hold Line, Flank, Rally, Retreat, Focus Target, More')
    const at = () => page.evaluate(() => {
      const m = window.__bastions.siegeMatch()
      const z = [...m.bands.values()].filter((b) => b.q.side === 'attack' && b.q.members.length).map((b) => b.q.members[0].z)
      return { z: z.reduce((a, b) => a + b, 0) / z.length, result: m.result, stage: m.stage, aims: [...new Set([...m.commander.orders.values()].map((o) => `${o.target?.kind} ${o.target?.id}`))] }
    })
    await page.tap('[data-id=charge]')
    await frames(4)
    ok('Charge given: the tray shuts by itself', !(await open()) && (await label()) === 'Charge', await label())
    await run(8)
    const front = await at()

    await tapOpen()
    await page.tap('[data-order=retreat]')
    await frames(4)
    ok('Retreat given: the tray shuts, the button says so', !(await open()) && (await label()) === 'Retreat', await label())
    await run(6)
    const back = await at()
    ok('the squads are on their way to camp', back.z < front.z - 6, `${front.z.toFixed(0)} -> ${back.z.toFixed(0)}`)
    ok('and the siege goes on', back.result === null && back.stage === 'outer')

    await tapOpen()
    await page.tap('[data-order=focus]')
    await frames(4)
    const aims = (await at()).aims
    ok('Focus Target: all on one turret, the tray shut', !(await open()) && aims.length === 1 && aims[0].startsWith('turret'), aims.join(', '))
    await tapOpen()
    const lit = await page.evaluate(() => [...document.querySelectorAll('.ebod-tiles [aria-pressed=true]')].map((b) => b.querySelector('b').textContent))
    ok('it alone is lit', lit.join() === 'Focus Target', lit.join())
    await page.tap('[data-order=focus]')
    await frames(3)
    const why = await page.evaluate(() => document.querySelector('.ebod-note').textContent)
    ok('again at once: the tray stays and says why not', (await open()) && why.length > 3, why)
  } else if (PART === 'keys') {
    await page.tap('[data-id=charge]')
    await frames(4)
    await tapOpen()
    await page.keyboard.press('Digit5')
    await frames(4)
    ok('key 5 is Retreat while the tray is open', !(await open()) && (await label()) === 'Retreat')
    await tapOpen()
    await page.tap('[data-id=charge]')
    await run(1)
    ok('Charge once more: its name is on the button again', (await label()) === 'Charge', await label())
    // the horn hangs behind More; its key finds it there
    await tapOpen()
    const horn = () => page.evaluate(() => {
      const b = [...document.querySelectorAll('.ebod-tiles .ebod-tile')].find((t) => /Horn/.test(t.textContent))
      return b ? { on: b.checkVisibility(), says: b.querySelector('small').textContent } : null
    })
    const quiet = await horn()
    await page.keyboard.press('KeyR')
    await frames(4)
    const blown = await horn()
    // (it sounds and shuts the tray, or says on its page why not)
    ok('key R still reaches the War Horn', !!quiet && !quiet.on && (!(await open()) || (blown.on && blown.says !== quiet.says)), (await open()) ? blown.says : 'it sounds')
  } else if (PART === 'defend') {
    await pages('Charge, Hold Line, Flank, Rally, Man the walls, More')
    await page.tap('[data-id=hold]')
    await frames(4)
    ok('an order given: the tray shuts by itself', !(await open()))
  } else if (PART === 'raid') {
    await page.evaluate(() => void window.__bastions.openCity())
    await page.waitForFunction(() => window.__bastions.cityInfo()?.ready ?? window.__bastions.cityInfo())
    await frames(8)
    // (a first visit has its guide's two buttons as well, until it is read)
    const rest = (await seen('.ebct-root button')).filter((b) => !/^Next|^Skip/.test(b.name))
    ok('the base on foot: two buttons', rest.length === 2, names(rest))
    await page.evaluate(() => window.__bastions.cityDefend(true))
    await page.waitForFunction(() => window.__bastions.cityRaid())
    await frames(6)
    await page.evaluate(() => document.querySelector('.ebwp-go')?.click())
    await frames(4)
    await tapOpen()
    const first = await seen(TILES)
    ok('no order of an attack here', !/Retreat|Focus Target/.test(names(first)), names(first))
    await pages(names(first))
    await page.tap('.ebho-more')
    await frames(4)
    await page.tap('.ebod-open')
    await frames(8)
    ok('the button shuts it from there too', !(await open()))
    await tapOpen()
    ok('it opens with the orders', names(await seen(TILES)) === names(first))
    await page.tap('[data-id=charge]')
    await frames(4)
    ok('an order given: the tray shuts by itself', !(await open()))
  } else if (PART === 'base') {
    const modes = await page.evaluate(() => document.querySelectorAll('#choices button').length)
    await page.evaluate(() => void window.__bastions.openBase('base'))
    await frames(8)
    const row = await seen('.ebst-top button')
    ok('three buttons in the top row', names(row) === 'Grounds, Upgrades, Menu', names(row))
    fits('top row', row)
    await shot('home')
    const chosen = () => page.evaluate(() => document.querySelector('.ebst-tabs [aria-selected=true]')?.textContent)
    const list = () => seen('.ebho-list button')
    for (const [i, name] of ['Skills', 'Gear', 'Looks'].entries()) {
      await page.tap('.ebho-menu')
      await frames(6)
      const l = await list()
      if (!i) {
        ok('Menu has the rest', names(l) === 'Skills, Gear, Looks, Main menu', names(l))
        fits('Menu', l)
        await shot('menu')
      }
      await page.tap(`.ebho-list button:nth-child(${i + 1})`)
      await frames(6)
      ok(`${name} opens from the Menu, which shuts`, (await chosen()) === name && !(await list()).length, await chosen())
      if (!i) fits('top row with it', await seen('.ebst-top button'))
    }
    await page.tap('.ebho-menu')
    await frames(6)
    await page.keyboard.press('Escape')
    await frames(6)
    ok('Escape shuts the Menu, not the base', !(await list()).length && (await chosen()) === 'Looks')
    await page.tap('.ebho-menu')
    await frames(6)
    await page.tap('.ebho-list button:last-child')
    await frames(6)
    ok('Main menu leaves the base', await page.evaluate(() => document.body.dataset.state === 'menu' && !document.querySelector('.ebst-root')?.checkVisibility()))
    const tiles = await page.evaluate(() => [...document.querySelectorAll('#choices button')].map((b) => b.textContent.replace(/\s+/g, ' ')))
    ok('every mode is on the main menu', tiles.length === modes && modes >= 8 && ['Last Stand', 'Duel', 'Fortress'].every((n) => tiles.some((t) => t.includes(n))), `${tiles.length} tiles`)
  }
  ok('no errors on the page', !errors.length, errors.join('; '))
  await browser.close()
  server.close()
  console.log(bad ? `${bad} FAILED` : 'all passed')
  process.exit(bad ? 1 : 0)
})().catch((e) => {
  console.error(e)
  process.exit(1)
})

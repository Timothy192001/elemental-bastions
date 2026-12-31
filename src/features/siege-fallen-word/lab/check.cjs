// A hero falls in a base siege of the built game (npm run build first): PASS / FAIL, about a minute, most of it the game loading.
//   node src/features/siege-fallen-word/lab/check.cjs
// env: SIDE=attacker|defender, OUT=<folder> for pictures of the page at 844x390 and 390x844, ROOT=dist (a build from before shows
// what it was). No more than two at once.
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { SIDE = 'attacker', OUT, ROOT = 'dist' } = process.env
const root = path.resolve(__dirname, '../../../..', ROOT)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${SIDE}:`, what, more) }
;(async () => {
  const t0 = Date.now()
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (small while it loads and runs: drawing in software is what takes the time)
  const page = await browser.newPage({ viewport: { width: 240, height: 150 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(170000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
  })
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.evaluate((side) => void window.__bastions.startSiege(side, 'flame', 'tide', { wallLevel: 3, turretLevel: 3 }), SIDE)
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
  await page.evaluate((side) => {
    const H = window.__bastions
    const { post } = H.debug()
    const draw = post.render
    window.__draw = (on) => { post.render = on ? draw : () => {} }
    window.__draw(false)
    const frame = () => new Promise((r) => requestAnimationFrame(r))
    const line = () => document.querySelector('.ebyf')
    const alpha = (e) => { let o = 1; for (; e; e = e.parentElement) o *= +getComputedStyle(e).opacity; return o }
    window.__fall = () => {
      H.freezeSim(true)
      H.setHealth(1)
      H.hold({ yaw: 0, forward: side === 'attacker' ? 1 : 0, sprint: true })
      H.advanceSim(side === 'attacker' ? 4 : 0.5)
      H.hold({ yaw: 0 })
      H.hurtPlayer(9999, 3)
    }
    /** `s` seconds of the match, and the page as it is then */
    window.__on = async (s) => {
      // (features see a frame of the game's own only: a tenth of a second for each, as on a slow phone)
      for (let i = Math.round(s * 10); i > 0; i--) {
        H.playOut(0.1 - 1e-6, 1 / 60)
        await frame()
      }
      await frame()
    }
    window.__see = () => {
      const l = line()
      return { t: H.siegeMatch().t, up: H.siegeMatch().hero.up, told: l?.dataset.told ?? null, n: l && +l.querySelector('.ebyf-count').textContent }
    }
    /** what the line lies over, and how bright the buttons are (with their fades over) */
    window.__page = async () => {
      await new Promise((r) => setTimeout(r, 350))
      const box = (e) => e.getBoundingClientRect()
      const l = line()
      const a = l && box(l)
      const seen = (e) => { const b = box(e); return b.width > 0 && b.height > 0 && getComputedStyle(e).visibility !== 'hidden' && alpha(e) > 0.05 }
      const over = !a ? [] : [...document.querySelectorAll('button,#ebf-call,#hud canvas,[class*="status"],[class*="-line"],[class*="-word"],[class*="-wave"]')].filter((e) => !l.contains(e) && seen(e) && e.textContent.trim() + e.tagName !== 'DIV').filter((e) => {
        const b = box(e)
        return b.width < innerWidth * 0.9 && b.left < a.right && b.right > a.left && b.top < a.bottom && b.bottom > a.top
      }).map((e) => `${e.tagName}#${e.id}.${e.className}`.slice(0, 60))
      const lit = (q) => { const e = document.querySelector(q); return e ? +alpha(e).toFixed(2) : null }
      return { box: a && [a.left, a.top, a.right, a.bottom].map(Math.round), out: !!a && (a.left < 0 || a.top < 0 || a.right > innerWidth || a.bottom > innerHeight), over, punch: lit('#btn-attack'), jump: lit('#btn-jump'), dodge: lit('#ebe-touch .ebe-dodge'), orders: lit('.ebod-open'), feed: [...document.querySelectorAll('.ebc-feed')].filter((e) => e.getClientRects().length && e.textContent.trim()).length }
    }
  }, SIDE)
  // the count against the game's own return
  const rows = await page.evaluate(async () => {
    window.__fall()
    const rows = []
    for (let i = 0; i < 62; i++) { await window.__on(0.1); rows.push(window.__see()) }
    return rows
  })
  const back = rows.findIndex((r) => r.up)
  const down = rows.slice(0, back)
  say('a hero who falls is told so at once', down.length > 5 && down.every((r) => r.told === 'down'), `${down.filter((r) => r.told === 'down').length} of ${down.length} looks`)
  // (looked at each 0.1 s: the return is known to that, and so is the fall)
  const wrong = down.filter((r) => { const real = rows[back].t - r.t; return !(r.n - real >= -0.101 && r.n - real <= 1.101) })
  say('the seconds are the ones the game takes', down.length > 5 && !wrong.length, down.filter((_, i) => i % 4 === 0).map((r) => `${r.n} (${(rows[back].t - r.t).toFixed(1)})`).join(', '))
  say('and the line goes by itself once they are back', rows[back].told === 'back' && rows.at(-1).told === null, `${rows.slice(back).filter((r) => r.told).length} tenths of a second`)
  // the page at both sizes, a second after the fall
  for (const [width, height] of [[844, 390], [390, 844]]) {
    await page.setViewportSize({ width, height })
    const got = await page.evaluate(async (pictures) => {
      window.__fall()
      await window.__on(1.2)
      window.__draw(pictures)
      const p = await window.__page()
      window.__draw(false)
      return { ...p, ...window.__see() }
    }, !!OUT)
    const name = `${width}x${height}`
    say(`${name}: the line is on the page, over no button and no words`, !!got.box && !got.out && !got.over.length, JSON.stringify([got.box, got.over]))
    if (OUT) {
      fs.mkdirSync(OUT, { recursive: true })
      await page.screenshot({ path: path.join(OUT, `${SIDE}-${name}.jpg`), type: 'jpeg', quality: 88 })
    }
    const after = await page.evaluate(async () => { await window.__on(3.4); const p = { ...window.__see(), ...(await window.__page()) }; await window.__on(1.6); return p })
    // (Orders has a rest of its own, in which it is a little faded, down or not: astra-siege-compact-hud)
    say(`${name}: what does nothing is dim, Orders is as it was`, Math.max(got.punch, got.jump, got.dodge) < 0.5 && got.orders >= Math.min(0.55, after.orders), JSON.stringify(got))
    say(`${name}: nothing lies on Orders`, got.feed === 0, `${got.feed} lines of the list of the fallen`)
    say(`${name}: up again, everything is lit`, after.up && Math.min(after.punch, after.jump, after.dodge) > 0.9, JSON.stringify(after))
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  console.log(`(${((Date.now() - t0) / 1000).toFixed(0)} s)`)
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })

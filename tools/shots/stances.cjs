// The stances (src/character) in the built game: a fight started the way a player starts it. Watches every drawn frame:
// the 1.5 s ready stance must begin before the word and be over at it, the winner of a round and of the match must take
// the victory pose, and no shader may be compiled for any of it. PASS / FAIL.
// env: ROOT (dist), PORT (47480), MODE (trial2 | duel | trial), SIDE, FOE, QUALITY (low), VIEW (640x360), SHOTS=<folder>. A few minutes with software WebGL: run modes side by side.
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../..', env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const mode = env.MODE || 'trial2'
const side = env.SIDE || 'earth'

;(async () => {
  const server = http.createServer((q, r) => {
    let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
    if (f.endsWith('/')) f += 'index.html'
    if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end() }
    r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
    fs.createReadStream(f).pipe(r)
  })
  await new Promise((r) => server.listen(Number(env.PORT || 47480), '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const [width, height] = (env.VIEW || '640x360').split('x').map(Number)
  const page = await browser.newPage({ viewport: { width, height } })
  page.setDefaultTimeout(180000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message + ' ' + (e.stack || '').split('\n')[1]))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 200)))
  await page.addInitScript((q) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
  }, env.QUALITY || 'low')
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  const B = (f, a) => page.evaluate(f, a)
  await B((m) => window.__bastions.menuMode(m), mode)
  await page.waitForSelector('.ebq-start')
  const pick = (k) => B((k) => document.querySelector(`[data-key="${k}"]`)?.click(), k)
  await pick(`side:${side}`)
  if (env.FOE) await pick(`foe:${env.FOE}`)
  await pick('fight:duel') // (Trial 2; its practice has no rounds, so no stances)
  await B(() => document.querySelector('.ebq-start').click())
  await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { polling: 100 })
  // every drawn frame from here on is written down
  await B((skip) => {
    const H = window.__bastions
    H.duelSetup({ standoff: false })
    window.__log = []
    const look = () => {
      const f = H.flairInfo()
      const d = H.duelInfo()
      const s = (x) => x && { kind: x.kind, phase: x.phase, t: x.t, w: x.weight, p: x.power, drawn: x.drawn, most: Math.max(0, ...x.swings.map((w) => Math.abs(w.out))) }
      window.__log.push({ duel: d.phase, me: s(f.me), foe: s(f.foe), programs: H.programList().length })
      requestAnimationFrame(look)
    }
    look()
    // (Trial 2's first round begins on the 3, 2, 1, which goes with the intro)
    if (skip) H.skipIntro()
  }, mode !== 'trial2')
  const shot = async (name) => env.SHOTS && (fs.mkdirSync(env.SHOTS, { recursive: true }), page.screenshot({ path: `${env.SHOTS}/${mode}-${side}-${name}.jpg`, quality: 85, type: 'jpeg' }))
  const T0 = Date.now()
  const until = async (f) => {
    try { await page.waitForFunction(f, null, { polling: 50, timeout: 90000 }) } catch (e) {
      console.log('FAIL waited for', f, JSON.stringify(await B(() => window.__log.filter((l, i, a) => !i || l.duel !== a[i - 1].duel || l.me?.phase !== a[i - 1].me?.phase))), errors)
      throw e
    }
    if (env.VERBOSE) console.log(((Date.now() - T0) / 1000).toFixed(0), 's', f.slice(-60))
  }
  const last = 'window.__log[window.__log.length - 1]'
  await until(`${last}.me && ${last}.me.kind === 'intro' && ${last}.me.phase === 'ready'`)
  await shot('intro')
  await until(`${last}.duel === 'fight'`)
  const fight = await B(() => window.__log.findIndex((l) => l.duel === 'fight'))
  await until(`${last}.me.phase === 'rest'`)
  // the round is won
  // (again and again: one blow may meet a roll or a guard)
  await B(() => { const hit = setInterval(() => { const d = window.__bastions.duelInfo(); if (d.phase !== 'fight') clearInterval(hit); else window.__bastions.labStrike(d.foe.id, 'earth', false, 99999) }, 100) })
  await until(`${last}.me.kind === 'victory' && ${last}.me.phase === 'hold'`)
  await shot('round')
  await until(`${last}.duel === 'intro' && ${last}.me.kind === 'intro' && ${last}.me.phase === 'ready'`)
  // and the match
  await B(() => window.__bastions.forceEnd('win'))
  await until(`${last}.me.kind === 'victory' && ${last}.me.phase === 'hold'`)
  await shot('win')
  const log = await B(() => window.__log)
  const intro = log.slice(0, fight)
  const first = intro.findIndex((l) => l.me?.kind === 'intro' && l.me.phase !== 'rest')
  if (env.VERBOSE) console.log(log.map((l) => `${l.duel[0]}${l.me?.phase[0]}${(l.me?.t ?? 0).toFixed(2)}`).join(' '))
  const say = (ok, what) => { console.log(ok ? 'PASS' : 'FAIL', what); if (!ok) process.exitCode = 1 }
  say(first >= 0 && intro.slice(first).some((l) => l.foe?.kind === 'intro' && l.foe.phase === 'ready'), 'both fighters take their ready stance before the word')
  const at = intro[intro.length - 1].me.t
  say(Math.abs(at - 1.5) < 0.2, `the word comes at ${at.toFixed(2)} s of the stance (1.5)`)
  say(log.every((l) => !l.foe || l.foe.kind !== 'victory' || l.foe.w === 0), 'the loser takes no victory pose')
  say(Math.max(...log.map((l) => l.me?.most ?? 0)) <= 0.36, 'nothing swings past its limits')
  console.log('largest swing', ['me', 'foe'].map((w) => `${w} ${Math.max(...log.map((l) => l[w]?.most ?? 0)).toFixed(3)}`).join(', '))
  const p = [...new Set(log.slice(Math.max(0, first - 3), fight).map((l) => l.programs))]
  say(p.length === 1, `shader programs while the stance is struck: ${p.join(' ')}`)
  say(errors.length === 0, `page errors: ${errors.length} ${errors.slice(0, 2).join(' | ')}`)
  await browser.close()
  server.close()
})().catch((e) => { console.error(e); process.exit(1) })

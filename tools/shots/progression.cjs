// The progression loop in the built game: a match is ended, the end screen looked at, the Instant Rematch timed and its
// state checked, the first reward unlocked in the character designer and worn in the next match.
// env: VIEW desktop | portrait | landscape, MODE trial2 | siege | duel ..., EL, ROOT (dist), PORT, SHOTS dir, WORN=all (starts with every reward)
const path = require('path')
const fs = require('fs')
const http = require('http')
const { chromium } = require('playwright')
const root = path.join(__dirname, '../..', process.env.ROOT || 'dist')
const mode = process.env.MODE || 'trial2'
const view = process.env.VIEW || 'desktop'
const size = { desktop: [1280, 800], portrait: [390, 844], landscape: [844, 390] }[view]
const out = process.env.SHOTS || path.join(__dirname, 'shots')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.mp3': 'audio/mpeg' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end() } r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(d) })
})
let bad = 0
const check = (ok, what, more = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'} ${view} ${mode}: ${what} ${more}`) }
;(async () => {
  await new Promise((r) => server.listen(Number(process.env.PORT || 0), r))
  fs.mkdirSync(out, { recursive: true })
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const phone = view !== 'desktop'
  const page = await browser.newPage({ viewport: { width: size[0], height: size[1] }, hasTouch: phone, isMobile: phone })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(([mode, all]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    if (!localStorage.getItem('eb_match')) localStorage.setItem('eb_match', JSON.stringify({ mode, duel: { foe: 'fire', rounds: 3, standoff: false, dojo: null } }))
    if (all && !localStorage.getItem('eb_progression_v1')) {
      const ids = ['golden-trim', 'frost-trail', 'ember-aura', 'grandmaster-crest']
      localStorage.setItem('eb_progression_v1', JSON.stringify({ v: 1, owned: ids, worn: ids, matches: 3, coins: 75, streak: 2, xp: { earth: 290 } }))
    }
  }, [mode, process.env.WORN === 'all'])
  const shot = (n) => page.screenshot({ path: path.join(out, `prog-${view}-${mode}-${n}.jpg`), quality: 80 })
  const h = (fn, a) => page.evaluate(fn, a)
  const playing = () => page.waitForFunction(() => window.__bastions.snapshot().state === 'play' && !window.__bastions.loadInfo().up, null, { timeout: 200000, polling: 50 })
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions, null, { timeout: 200000 })
  await page.waitForFunction((e) => window.__bastions.menuSide(e), process.env.EL || 'earth', { timeout: 200000, polling: 200 })
  await page.click('.ebq-start', { timeout: 200000 })
  await page.waitForFunction(() => window.__bastions.snapshot().state !== 'menu' && !window.__bastions.loadInfo().up, null, { timeout: 200000, polling: 100 })
  await h(() => window.__bastions.skipIntro())
  await playing()
  await h(() => { const b = window.__bastions; b.stillFoes(60); b.trial2Hold(true); b.hold({}); b.advanceSim(2.4); b.hold({ forward: true }); b.advanceSim(0.5); b.act('jump'); b.advanceSim(0.3); b.act('jump'); b.advanceSim(0.25); b.act('jump'); b.advanceSim(0.3) })
  await page.waitForTimeout(700)
  await shot('play')
  const tally = await h(() => window.__bastions.progressionInfo().tally)
  check(tally && tally.style.flips >= 1, 'a flip is counted', JSON.stringify(tally))
  if (mode === 'trial2' && (process.env.EL || 'earth') === 'earth') {
    // a great move, then fists on the foe standing there
    await h(() => { const b = window.__bastions; b.trial2Force('me', 'seismic-slam', true); b.advanceSim(3) })
    // (one of the game's own frames after each step, for they are what is counted from)
    let best = 0
    for (let i = 0; i < 60 && best < 3; i++) {
      best = await h((i) => new Promise((done) => {
        const b = window.__bastions
        if (i % 12 === 0) { const p = b.snapshot().player; b.warpFoe(p.x + Math.sin(p.yaw) * 1.6, p.z + Math.cos(p.yaw) * 1.6) }
        b.hold({ attack: true })
        b.advanceSim(0.15)
        requestAnimationFrame(() => requestAnimationFrame(() => done(b.punchInfo().count.best)))
      }), i)
    }
    const s = (await h(() => window.__bastions.progressionInfo().tally)).style
    check(s.signatures === 1 && s.combos >= 1, 'a signature move and a 3-hit combo are counted', `best row ${best} ${JSON.stringify(s)}`)
  }
  // spend things, then end it
  const before = await h((end) => { const b = window.__bastions; b.hold({}); b.hurtPlayer(40, 0); b.forceEnd(end); return b.snapshot() }, process.env.END || 'lose')
  await page.waitForFunction(() => !document.getElementById('end').hidden, null, { timeout: 60000, polling: 50 })
  await page.waitForTimeout(1600)
  await shot('end')
  const fit = await h(() => {
    const r = document.getElementById('rematch').getBoundingClientRect(), s = document.querySelector('#end .sheet')
    return { h: r.height, inView: r.top >= 0 && r.bottom <= innerHeight && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.id === 'rematch', scroll: s.scrollHeight - s.clientHeight, wide: s.scrollWidth - s.clientWidth }
  })
  check(fit.inView && fit.h >= 44 && fit.wide <= 0, 'the rematch button is in reach', JSON.stringify(fit))
  const after = await h(() => ({ p: window.__bastions.progressionInfo(), saved: JSON.parse(localStorage.getItem('eb_progression_v1')) }))
  check(after.saved.coins >= 60 && after.p.last.xp > 0, 'the match is paid out and saved', `xp ${after.p.last.xp} coins ${after.saved.coins} for ${after.p.last.coinsFor}`)
  if (process.env.WORN !== 'all') {
    await page.click('#ebpg-end .ebpg-foot button')
    await page.waitForFunction(() => window.__bastions.designInfo().open?.ready, null, { timeout: 100000, polling: 100 }).catch(() => {})
    await page.waitForTimeout(500)
    await shot('rewards')
    await page.click('[data-reward="golden-trim"]')
    await page.waitForTimeout(600)
    await shot('ask')
    await page.click('[data-reward="golden-trim"]')
    check((await h(() => window.__bastions.progressionInfo().worn)).includes('golden-trim'), 'the first reward is unlocked and worn')
    await page.click('.ebcd-foot [data-do="done"]')
  } else {
    await h(() => window.__bastions.openDesigner())
    await page.waitForFunction(() => window.__bastions.designInfo().open?.ready, null, { timeout: 100000, polling: 100 }).catch(() => {})
    await page.waitForTimeout(3000)
    await shot('worn')
    await page.click('.ebcd-foot [data-do="done"]')
  }
  // the rematch: from the press to a match on the field, by the real clock, and what is left of the count after it
  // (the software renderer draws so few frames that the count itself, which goes by frames, runs slow here)
  const t = await h(() => new Promise((done) => {
    const b = window.__bastions, t0 = performance.now()
    let up = 0
    document.getElementById('rematch').click()
    const look = () => {
      const s = b.snapshot(), now = performance.now() - t0
      if (!up && s.state === 'play') up = now
      if (up || now > 30000) {
        const d = b.duelInfo()
        return done({ shown: Math.round(up || now), count: b.flow().countT, intro: d.active && d.phase === 'intro' ? 2.2 : 0, loading: b.loadInfo().up, s, trial: b.trial2Info() })
      }
      requestAnimationFrame(look)
    }
    look()
  }))
  const wait = Math.max(t.count >= 0 ? Math.max(0, 3 - t.count) : 0, mode === 'trial2' ? 0 : t.intro)
  check(t.shown + wait * 1000 < 3000 && !t.loading, 'the rematch is under 3 s', `on the field after ${t.shown} ms, then a count of ${wait.toFixed(2)} s`)
  if (mode === 'trial2') check(t.trial.me.stamina === 100, 'stamina is full')
  const was = before.player, is = t.s.player
  check(is.hp === (is.maxHp ?? is.hp) && is.hp > was.hp, 'full health again', `${was.hp} -> ${is.hp}`)
  await page.waitForTimeout(800)
  await h(() => { const b = window.__bastions; b.skipIntro(); b.stillFoes(60); b.trial2Hold(true); b.hold({ forward: true }) })
  // (32 of the game's own frames: the rewards are drawn by them, not by the sim)
  await h(() => new Promise((done) => { let n = 0; const f = () => (++n > 32 ? done() : requestAnimationFrame(f)); f() }))
  await shot('again')
  check(!errors.length, 'no page errors', errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(2) })

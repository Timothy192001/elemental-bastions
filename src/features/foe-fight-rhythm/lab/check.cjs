// The signs and the timing in the built game (`npm run build` first): is every blow shown on the ground before it lands, does
// practice stay as it was, is nothing added to the page, is no shader made in a fight, is it all gone afterwards. PASS / FAIL.
// env: WHAT (duel; practice, siege, city), FOE (flame), OWN, SIDE (attacker; defender), SIZE (844x390; 390x844), ROOT (dist),
// CALM=1 (Reduce Motion), OUT=<folder> (pictures)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(process.cwd(), env.ROOT || 'dist')
const what = env.WHAT || 'duel'
const EL = { stone: 'earth', tide: 'water', flame: 'fire', gale: 'air' }
const foe = env.FOE || 'flame'
// (in the city the raiders' faction follows from one's own)
const own = env.OWN || (what === 'city' ? { flame: 'stone', tide: 'flame', gale: 'tide', stone: 'gale' }[foe] : foe === 'stone' ? 'tide' : 'stone')
const side = env.SIDE || 'attacker'
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
let bad = 0
const name = `${what} ${foe}${what === 'siege' ? ` ${side}` : ''} ${width}x${height}`
const say = (line, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${name}:`, line, more) }
;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: env.OUT ? 2 : 1 })
  page.setDefaultTimeout(200000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(([f, calm]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', ...(calm ? { reduceMotion: true } : {}) }))
  }, [own, !!env.CALM])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 300 })
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${name.replace(/ /g, '-')}-${n}.jpg`), type: 'jpeg', quality: 88 })
  }
  const frames = (n) => page.evaluate((k) => new Promise((done) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : done()); f() }), n)
  const buttons = () => page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.checkVisibility()).map((b) => b.id || b.className))

  if (what === 'city') {
    await page.evaluate(() => void window.__bastions.openCity(undefined, { quality: 'low', time: 'midday' }))
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
    await page.evaluate(() => window.__bastions.cityDefend(true))
    await page.waitForFunction(() => window.__bastions.cityRaid(), null, { polling: 100 })
    const count = await buttons()
    // the raid's own seconds; every sign is timed from the moment it stands to the blow
    const r = await page.evaluate(async () => {
      const h = window.__bastions
      const frame = () => new Promise((go) => requestAnimationFrame(go))
      h.cityHold(true)
      const d = h.cityRaid()
      d.raid.sound()
      h.cityRun(6, true)
      const blades = d.raid.living.filter((q) => q.kind === 'blade').slice(0, 3)
      h.cityWarp(0, 58, 0, 0)
      h.cityRun(0.05, true)
      blades.forEach((q, i) => Object.assign(q, { x: (i - 1) * 1.3, z: 59.6, wait: 0 }))
      await frame()
      const mesh = d.group.getObjectByName('foe-fight-rhythm')
      const out = { mesh: !!mesh, blows: [], signs: 0, most: 0, lost: 0 }
      let t = d.time
      let shown = -1
      let was = d.health
      for (let i = 0; i < 420; i++) {
        h.cityRun(1 / 60)
        await frame()
        t = d.time // (the raid's own seconds)
        if (mesh.count > 0 && shown < 0) shown = t
        out.most = Math.max(out.most, mesh.count)
        if (d.health < was - 5) out.blows.push([+(t - shown).toFixed(2), mesh.count])
        // (nobody goes down)
        was = d.health = 100
        if (mesh.count === 0) shown = -1
        else out.signs++
      }
      return out
    })
    say('its signs lie in the raid', r.mesh && r.signs > 20, JSON.stringify(r))
    say('no blow comes out of nothing', r.blows.length > 0 && r.blows.every(([ahead, n]) => ahead >= 0.27 && n > 0))
    say('only a few draw back at once', r.most <= 5, String(r.most))
    // a picture, half way through a wind-up
    const at = await page.evaluate(async () => {
      const h = window.__bastions
      const d = h.cityRaid()
      const mesh = d.group.getObjectByName('foe-fight-rhythm')
      h.cityWarp(0, 58, 0, 0)
      h.cityView([3.6, 3.4, 52.5], [0, 0.6, 59])
      const look = mesh.geometry.getAttribute('aLook')
      for (let i = 0; i < 240; i++) {
        if (i % 80 === 0) {
          h.cityWarp(0, 58, 0, 0)
          d.raid.living.filter((q) => q.kind === 'blade').slice(0, 3).forEach((q, k) => Object.assign(q, { x: (k - 1) * 1.8, z: 59.4 + (k === 1 ? 0 : -0.6), wait: 0, stun: 0, hp: 180 }))
        }
        d.health = 100
        h.cityRun(1 / 60)
        await new Promise((go) => requestAnimationFrame(go))
        for (let k = 0; k < mesh.count; k++) if (look.getY(k) > 0.5 && look.getY(k) < 0.8) {
          h.cityRun(0, true)
          return { fill: look.getY(k), n: mesh.count, at: [...mesh.instanceMatrix.array.slice(12, 15)].map((v) => +v.toFixed(2)), living: d.raid.living.length }
        }
      }
      return null
    })
    say('caught one in the middle', !!at, JSON.stringify(at))
    await shot('sign')
    const after = await buttons()
    say('no button is added', after.every((b) => count.includes(b) || /ebsx|ebcw|ebwd|ebus/.test(b)), after.filter((b) => !count.includes(b)).join(' '))
    await page.evaluate(() => { window.__bastions.cityDefend(false) })
    await frames(5)
  } else {
    if (what === 'siege') {
      await page.evaluate(([s, a, b]) => void window.__bastions.startSiege(s, a, b, {}), [side, own, foe])
      await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 250 })
      await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 300 })
    } else {
      await page.evaluate(([e, f, dojo]) => void window.__bastions.startMode(e, { mode: 'duel', map: 'ruined-plain', difficulty: 'samurai', duel: { foe: f, rounds: 3, standoff: false, dojo } }), [EL[own], EL[foe], what === 'practice' ? 'peril5s' : null])
      await page.waitForFunction(() => document.body.dataset.state === 'play' && !window.__bastions.loadInfo().up, null, { polling: 250 })
    }
    await frames(3)
    const count = await buttons()
    // the match steps by hand, and the page draws every third step; it stands still in the middle of a wind-up
    await page.evaluate((siege) => {
      const h = window.__bastions
      const mesh = h.debug().scene.getObjectByName('foe-fight-rhythm')
      const look = mesh?.geometry.getAttribute('aLook')
      const out = (window.seen = { mesh: !!mesh, signs: 0, was: false, i: 0 })
      const programs = h.programList()
      h.freezeSim(true)
      if (siege) {
        // where everybody stood as each blow fell
        const m = h.siegeMatch()
        const c = m.champions[0]
        const { told } = c.mind
        const own = told.struck
        out.blows = []
        told.struck = (q, hit) => {
          out.blows.push([hit, +Math.hypot(q.x - m.hero.x, q.z - m.hero.z).toFixed(1)])
          own(q, hit)
        }
      }
      window.go = async (seconds, catches) => {
        const every = catches ? 3 : 6
        for (const end = out.i + seconds * 30; out.i < end; out.i++) {
          if (siege && out.i % 10 === 0) { // (soldiers shove whoever just stands there)
            const c = h.siegeMatch().champions[0]
            const { hero } = h.siegeMatch()
            if (c?.up && (out.i === 0 || Math.hypot(hero.x - c.x, hero.z - c.z) > 3)) h.warp(c.x, c.z + (c.side === 'defender' ? -2.6 : 2.6))
          }
          if (out.i % 45 === 0) h.setHealth(1)
          h.advanceSim(1 / 30)
          if (out.i % every) continue
          await new Promise((go) => requestAnimationFrame(go))
          let on = false
          for (let k = 0; k < mesh.count; k++) if (look.getX(k) < 4) on = look.getY(k)
          if (on !== false && !out.was) out.signs++
          out.was = on !== false
          if (catches && on > 0.45 && on < 0.8) return on
        }
        return null
      }
      window.fresh = () => {
        const left = [...programs]
        return h.programList().filter((p) => { const i = left.indexOf(p); if (i >= 0) left.splice(i, 1); return i < 0 }).map((p) => String(p).slice(0, 40)).filter((p) => /foe-fight/.test(p))
      }
    }, what === 'siege')
    const at = await page.evaluate(() => window.go(20, true))
    await shot('sign')
    say('caught one in the middle', !!at, String(at))
    await page.evaluate((s) => window.go(s, false), +(env.SECONDS || (what === 'siege' ? 16 : 6)))
    const r = await page.evaluate((siege) => ({ ...window.seen, fresh: window.fresh(), info: siege ? window.__bastions.siegeInfo().followers.find((f) => f.id === 'foe-fight-rhythm') : null }), what === 'siege')
    say('blows are shown on the ground', r.mesh && r.signs >= 2, JSON.stringify(r))
    if (what === 'siege') say('the enemy hero attacks and hits whoever stands there', r.info.attacks > 1 && r.info.hits > 0)
    say('its shader was there before the fight', !r.fresh.length)
    const after = await buttons()
    say('no button is added', after.length <= count.length || after.every((b) => count.includes(b)), after.filter((b) => !count.includes(b)).join(' '))
    await page.evaluate(() => { window.__bastions.freezeSim?.(false); window.__bastions.pauseAction('quit') })
    await frames(6)
    say('gone with the match', (await page.evaluate(() => window.__bastions.debug().scene.getObjectByName('foe-fight-rhythm').count)) === 0)
  }
  say('no errors', errors.length === 0, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

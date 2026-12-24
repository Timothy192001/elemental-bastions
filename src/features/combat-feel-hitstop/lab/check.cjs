// The feature in the built game (npm run build first): PASS / FAIL and pictures.
// env: PART=duel / raid (they can run side by side), MODE (duel; trial, trial2), PHONE=1 (844x390 touch), UPRIGHT=1 (390x844),
// FACTION (tide), OUT=<folder>, ROOT (dist)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
const faction = env.FACTION || 'tide'
const element = { stone: 'earth', tide: 'water', flame: 'fire', gale: 'air' }[faction]
const phone = !!(env.PHONE || env.UPRIGHT)
const size = env.UPRIGHT ? { width: 390, height: 844 } : phone ? { width: 844, height: 390 } : { width: 1280, height: 800 }
const mode = env.MODE || 'duel'
const tag = `${env.UPRIGHT ? 'upright' : phone ? 'phone' : 'desk'}`
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${tag}: ${what}`, more) }

/** in the page: what of the HUD a word would lie on, anywhere in the box words are kept in (`b`) */
const overlaps = (b) => {
  const seen = (e) => {
    const r = e.getBoundingClientRect()
    for (let p = e; p; p = p.parentElement) { const c = getComputedStyle(p); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.05) return false }
    return r.width > 3 && r.height > 3 && r.right > 0 && r.bottom > 0
  }
  // (a word is up to 116 x 24 px and rises by 22)
  const [x0, x1, y0, y1] = [b.x0 - 58, b.x1 + 58, b.y0 - 34, b.y1 + 12]
  return [...document.querySelectorAll('button, .ebcw-state, .ebwd-dock, .ebus-gauge, .ebm-minimap, #vitals, #topbar, #ebd-hud *, #ebco, .ebe-stam')].filter(seen).map((e) => [e, e.getBoundingClientRect()])
    .filter(([, r]) => x0 < r.right && x1 > r.left && y0 < r.bottom && y1 > r.top).map(([e, r]) => `${e.id || e.className || e.textContent} [${[r.x, r.y, r.width, r.height].map(Math.round)}]`)
}

;(async () => {
  const { safeBox } = await import('../rules.ts')
  const clear = async (raid) => {
    const b = safeBox(size.width, size.height, raid, {})
    const o = await page.evaluate(overlaps, b)
    say('no word can lie on the HUD', !o.length, o.slice(0, 5).join('; '))
  }
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: size, serviceWorkers: 'block', ...(phone ? { isMobile: true, hasTouch: true } : {}) })
  const page = await ctx.newPage()
  page.setDefaultTimeout(170000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 400)) })
  await page.addInitScript((f) => {
    // (without a graphics card a frame takes far longer than a phone's, and then nothing is held: `sixty` tells the game 1/60 s)
    const raf = window.requestAnimationFrame.bind(window)
    let [t, was] = [0, 0]
    window.requestAnimationFrame = (go) => raf((now) => {
      // (everybody who waits for the same frame is told the same time)
      if (now !== was) t = window.sixty ? t + 1000 / 60 : now
      was = now
      go(t)
    })
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, faction)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  const frames = (n = 3) => page.evaluate((k) => new Promise((go) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : go()); f() }), n)
  // every start of an animation of ours, by the element it is on: the only sign the built game gives of this feature
  await page.evaluate(() => {
    window.seen = []
    const play = Animation.prototype.play
    Animation.prototype.play = function () {
      const el = this.effect?.target
      const top = el?.closest?.('.ebhf-word, .ebhf-flash, .ebhf-edge')
      if (top) (window.lit ??= new Set()).add(this)
      if (top) window.seen.push({ what: top.className.slice(5), text: top.textContent, color: top.style.getPropertyValue('--c'), k: top.dataset.k ?? '' })
      return play.call(this)
    }
  })
  /** the words stopped where they are clearest, for the picture and for measuring */
  const still = () => page.evaluate(() => { for (const a of window.lit ?? []) { a.pause(); a.currentTime = a.effect.getComputedTiming().duration * 0.2 } window.lit = new Set() })
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${n}-${tag}.jpg`), type: 'jpeg', quality: 86 })
  }
  const take = () => page.evaluate(() => window.seen.splice(0))
  say('nothing on the page in the menu', await page.evaluate(() => !document.querySelector('.ebhf')))

  if (!env.PART || env.PART === 'duel') {
    const map = { duel: 'ruined-plain', trial: 'drowned-field', trial2: 'tide-meadow' }[mode]
    await page.evaluate(([e, m, map]) => { void window.__bastions.startMode(e, { mode: m, map, duel: { foe: e === 'fire' ? 'earth' : 'fire', rounds: 3, standoff: false, dojo: null } }) }, [element, mode, map])
    await page.waitForFunction(() => { const i = window.__bastions.loadInfo(); return !i.up && !i.hold && window.__bastions.duelInfo().active }, null, { polling: 300 })
    await page.evaluate(() => { const h = window.__bastions; h.skipIntro(); h.stillFoes(999); h.freezeSim(true); for (let i = 0; i < 40 && h.duelInfo().phase !== 'fight'; i++) h.advanceSim(0.25) })
    await frames(4)
    await take()
    const t0 = await page.evaluate(() => window.__bastions.duelInfo().t)
    await page.evaluate(() => { const h = window.__bastions; h.hurtPlayer(50, 2) })
    await frames(3)
    let s = await take()
    say('a blow on the player strikes the edge in the foe\'s colour', s.some((e) => e.what === 'edge' && e.color === (element === 'fire' ? '#8dff78' : '#ff7a3c')), JSON.stringify(s))
    say('and its number is left to the game', !s.some((e) => e.what === 'word'))
    await still()
    await shot(`${mode}-hurt`)
    say('a script that froze the match keeps it frozen', await page.evaluate((t) => window.__bastions.duelInfo().t === t, t0))
    // a real parry: the foe swings at a guard that goes up again and again
    await page.evaluate(() => { const h = window.__bastions; h.stillFoes(0); const d = h.duelInfo(); h.warpFoe(d.player.x, d.player.z + 1.8) })
    let parry = null
    for (let i = 0; i < 90 && !parry; i++) {
      await page.evaluate((k) => {
        const h = window.__bastions
        h.setHealth(1); h.healFoes()
        const d = h.duelInfo()
        const yaw = Math.atan2(d.foe.x - d.player.x, d.foe.z - d.player.z)
        // (up for a moment out of each quarter second: some of the foe's blows meet its first instants)
        for (let n = 0; n < 6; n++) { h.hold({ block: true, yaw }); h.advanceSim(0.1); h.hold({ block: false, yaw }); h.advanceSim(0.07 + (k % 4) * 0.03) }
      }, i)
      await frames(2)
      parry = (await take()).find((e) => e.what === 'flash')
    }
    say('a parry flashes', !!parry, JSON.stringify(parry))
    await still()
    await shot(`${mode}-parry`)
    await clear(false)
    // the hold, on a clock of 60 frames a second: a heavy blow so soon after a jab that the game makes no hold for it
    const held = await page.evaluate(() => new Promise((go) => {
      const h = window.__bastions
      h.hold({}); h.stillFoes(999); h.setHealth(1); h.healFoes(); h.freezeSim(false)
      window.sixty = true
      const holds = []
      const { id, maxHp } = h.duelInfo().foe
      let [n, still, was] = [0, 0, -1]
      const f = () => {
        n++
        if (n === 30) h.labStrike(id, null, false, 4)
        if (n === 34) h.labStrike(id, null, false, maxHp * 0.4)
        const { t } = h.combatInfo()
        if (t === was) still++
        else { if (still) holds.push(still); still = 0 }
        was = t
        if (n < 60) requestAnimationFrame(f)
        else { window.sixty = false; h.freezeSim(true); go(holds) }
      }
      requestAnimationFrame(f)
    }))
    say('a heavy blow the game does not hold is held 2-3 frames of 60', held.length === 1 && held[0] >= 2 && held[0] <= 3, JSON.stringify(held))
    await page.evaluate(() => { const h = window.__bastions; h.release(); h.freezeSim(false); h.pauseAction('quit') })
    await frames(4)
    say('gone in the menu', await page.evaluate(() => !document.querySelector('.ebhf')))
  }

  if (!env.PART || env.PART === 'raid') {
    await page.evaluate(() => window.__bastions.openCity(undefined, { quality: 'low', time: 'goldenHour' }))
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
    await page.evaluate(() => window.__bastions.cityDefend(true))
    await page.evaluate(() => { const h = window.__bastions; h.cityHold(true); h.cityRaid().raid.sound(); h.cityRun(4) })
    // three raiders put before the hero, out on the road
    await page.evaluate(() => {
      const h = window.__bastions
      h.cityWarp(0, 56, 0, 0)
      h.cityRun(0.1, true)
      h.cityRaid().raid.living.slice(0, 3).forEach((r, i) => Object.assign(r, { x: (i - 1) * 1.3, z: 58.6, wait: 9, stun: 9 }))
    })
    await page.evaluate(() => window.__bastions.cityRun(0.05, true))
    await frames(3)
    await take()
    const hit = (d, n = 3) => page.evaluate(([d, n]) => { const r = window.__bastions.cityRaid().raid; r.living.slice(0, n).forEach((o) => { o.hp = 180; r.hurt(o.id, { damage: d, stagger: 9 }) }) }, [d, n])
    // (whole again first, or the blow before is counted against it)
    await hit(0)
    await frames(2)
    await hit(81)
    await frames(2)
    let s = await take()
    say('a finisher on three is one number, and a row', s.some((e) => e.k === 'heavy' && /^243 ×3$/.test(e.text)) && s.some((e) => e.text === '3 HITS'), JSON.stringify(s))
    await still()
    await shot('raid-hit')
    await clear(true)
    // a blade strikes and is stunned by it, and nobody is hurt: that is a parry
    await page.evaluate(() => { const r = window.__bastions.cityRaid().raid.living[1]; r.stun = 0 })
    await frames(2)
    await page.evaluate(() => { const r = window.__bastions.cityRaid().raid.living[1]; r.since = 0; r.stun = 0.8 })
    await frames(2)
    s = await take()
    say('a parry flashes and is said', s.some((e) => e.what === 'flash') && s.some((e) => e.text === 'PARRY'), JSON.stringify(s))
    await still()
    await shot('raid-parry')
    // whatever is said wherever on the picture
    await page.evaluate(() => { const h = window.__bastions; h.cityRaid().raid.living.slice(0, 3).forEach((r, i) => Object.assign(r, { x: [-9, 9, 0][i], z: [60, 60, 53][i], hp: 180 })) })
    await frames(2)
    for (const i of [0, 1, 2]) {
      await page.evaluate((i) => { const r = window.__bastions.cityRaid().raid; r.hurt(r.living[i].id, { damage: 70 + i }) }, i)
      await frames(2)
    }
    await still()
    await shot('raid-edges')
    // the hero is struck
    await take()
    await page.evaluate(() => { window.__bastions.cityRaid().health -= 28 })
    await frames(2)
    s = await take()
    say('a blow on the hero strikes the edge', s.some((e) => e.what === 'edge'), JSON.stringify(s))
    // the hold: a heavy blow, on a clock of 60 frames a second, by how long the raid's own clock stands still
    const held = await page.evaluate(() => new Promise((go) => {
      const h = window.__bastions
      const raid = h.cityRaid()
      window.sixty = true
      h.cityHold(false)
      const holds = []
      let [n, still, was] = [0, 0, -1]
      const f = () => {
        n++
        if (n === 25 || n === 60) { const r = raid.raid.living[0]; Object.assign(r, { x: 0, z: 58, hp: 180, stun: 0 }) }
        if (n === 30) raid.raid.hurt(raid.raid.living[0].id, { damage: 81, stagger: 9 })
        if (n === 65) { const r = raid.raid.living[0]; r.stun = 0.9; r.since = 0 }
        if (raid.time === was) still++
        else { if (still) holds.push(still); still = 0 }
        was = raid.time
        if (n < 85) requestAnimationFrame(f)
        else { window.sixty = false; go(holds) }
      }
      requestAnimationFrame(f)
    }))
    say('a heavy blow and a parry each hold the city 2-3 frames of 60', held.length === 2 && held.every((k) => k >= 2 && k <= 3), JSON.stringify(held))
    await page.evaluate(() => window.__bastions.closeCity())
    await frames(4)
    say('gone with the city', await page.evaluate(() => !document.querySelector('.ebhf')))
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 5).join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })

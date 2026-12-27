// An arena fight in the running game (a fresh `npm run dev`), stepped by hand with seeded dice, so that two runs compare.
// env: PORT (47321), N (1, 2, 3), SIDE (gale), FOE (stone), LEVEL (samurai), SPAN (seconds of each, 60), SEEDS (3), SIZE (844x390),
// OFF=1 (the same fight without this feature), PLAY (mash: strikes and moves without a pause | calm: strikes a little,
// steps off), OUT=<folder> (a picture of each fight)
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const { PORT = 47321, N = '2', SIDE = 'gale', FOE = 'stone', LEVEL = 'samurai', SPAN = '60', SEEDS = '3', SIZE = '844x390', OFF, PLAY = 'mash', OUT } = process.env
const EL = { stone: 'earth', tide: 'water', flame: 'fire', gale: 'air' }
const ID = 'claude-ref-arena-combat-feel'
const n = Number(N)
const [width, height] = SIZE.split('x').map(Number)

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: true, hasTouch: true })).newPage()
  page.setDefaultTimeout(180000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (/switched off|WebGLProgram/.test(m.text())) errors.push(m.text().slice(0, 400)) })
  if (OFF) await page.route(`**/${ID}/register.ts*`, (r) => r.fulfill({ contentType: 'text/javascript', body: `export default { id: '${ID}', label: 'off', mount() {} }` }))
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'tide', resources: { gold: 250, essence: 50 } }))
  })
  await page.goto(`http://127.0.0.1:${PORT}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.evaluate(async () => {
    window.team = (await import('/src/features/arena-team-modes/register.ts')).default
    const { KitRunner } = await import('/src/game/kit-run.ts')
    const { GameFeel } = await import('/src/game/feel.ts')
    const { CombatRunner } = await import('/src/game/combat-run.ts')
    const { TellVisuals } = await import('/src/game/tell-visuals.ts')
    const seen = (window.seen = { host: null, runner: null, feel: null, slid: new Map(), stops: 0, tells: [] })
    for (const m of ['clear', 'update']) {
      const own = KitRunner.prototype[m]
      KitRunner.prototype[m] = function (...a) { seen.host = this.host; return own.apply(this, a) }
    }
    const { hitStop } = GameFeel.prototype
    GameFeel.prototype.hitStop = function (s) {
      const was = this.timeScale() < 1
      seen.feel = this
      hitStop.call(this, s)
      if (!was && this.timeScale() < 1) seen.stops++
    }
    // (the features have had their say by now, and nobody has moved yet)
    const { update } = CombatRunner.prototype
    CombatRunner.prototype.update = function (dt) {
      update.call(this, dt)
      seen.runner = this
      for (const u of seen.host?.units() ?? []) seen.slid.set(u.id, Math.max(seen.slid.get(u.id) ?? 0, u.stunT > 0 ? Math.hypot(u.kx, u.kz) : 0))
    }
    const { add } = TellVisuals.prototype
    TellVisuals.prototype.add = function (id, kind, el, hitIn, time) { seen.tells.push([kind, hitIn]); return add.call(this, id, kind, el, hitIn, time) }
    document.querySelectorAll('.ebmn-root').forEach((e) => (e.hidden = true))
  })
  const all = []
  for (let seed = 1; seed <= Number(SEEDS); seed++) {
    await page.evaluate(([el, foe, size, level]) => {
      window.team.doors.size = size
      window.team.doors.pending = size > 1
      return void window.__bastions.startMode(el, { mode: 'duel', map: 'ruined-plain', difficulty: level, duel: { foe, rounds: 3, standoff: false, dojo: null } })
    }, [EL[SIDE], EL[FOE], n, LEVEL])
    await page.waitForFunction(() => { const h = window.__bastions; h.skipIntro(); return h.state === 'play' && !h.loadInfo().up }, null, { polling: 100 })
    if (n > 1) await page.waitForFunction(() => window.team.fight, null, { polling: 100 })
    await page.waitForTimeout(400)
    const r = await page.evaluate(async ([seconds, seed, play, id]) => {
      const b = window.__bastions
      b.freezeSim(true)
      const mine = (await import(`/src/features/${id}/register.ts`)).default
      const { seen } = window
      const { random } = Math
      let s = seed * 7919
      Math.random = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
      const fight = window.team.fight
      const me = seen.host.units().find((u) => u.role === 'player')
      const { getPages } = await import('/src/game/loadouts.ts')
      const moves = getPages(me.faction).flat().filter((m) => m !== 'dodge')
      const rows = new Map()
      const row = (u) => {
        if (!rows.has(u.id)) rows.set(u.id, { side: u === me ? 'me' : seen.host.foe(u.faction, me.faction) ? 'foe' : 'ally', el: u.faction, held: 0, run: 0, free: 9, longest: 0, down: 0, open: 0, knock: 0, hits: 0, lost: 0, hitsN: u.hitsN })
        return rows.get(u.id)
      }
      seen.tells.length = seen.stops = 0
      seen.slid.clear()
      const dt = 1 / 60
      let t = 0
      for (let guard = 0; t < seconds && guard < seconds * 90; guard++) {
        if (b.duelInfo().phase !== 'fight' && !fight) { b.hold({}); b.advanceSim(dt); continue }
        t += dt
        const units = seen.host.units()
        for (const u of units) if (u.alive && u.hp < u.maxHp * 0.5) u.hp = u.maxHp * 0.8
        let foe = null
        let d = 99
        for (const u of units) {
          if (!u.alive || !seen.host.foe(u.faction, me.faction)) continue
          const q = Math.hypot(u.x - me.x, u.z - me.z)
          if (q < d) { d = q; foe = u }
        }
        const beat = t % 5
        const on = play === 'mash' || beat < 2
        b.hold({ yaw: foe ? Math.atan2(foe.x - me.x, foe.z - me.z) : 0, forward: on ? (d > 2.2 ? 1 : 0) : beat < 3.4 && d < 6 ? -1 : 0, attack: on && d < 3 && Math.floor(t * 10) % 2 === 0 })
        if (play === 'mash' && Math.floor(t / 0.7) !== Math.floor((t - dt) / 0.7)) b.trial2Press(moves[Math.floor(t / 0.7) % moves.length])
        const hp = new Map(units.map((u) => [u.id, u.hp]))
        b.advanceSim(dt)
        seen.feel?.remove()
        seen.feel?.apply(dt) // (a hold runs out by the frame, and no frame is drawn here)
        if (fight) fight.update(dt, me.id)
        for (const u of seen.host.units()) {
          if (!u.alive) continue
          const o = row(u)
          // (lying on the ground is a knockdown's own time: it is told apart, and does not end a run of stuns)
          const down = u.downT >= 0
          if (down) o.down += dt
          else if (seen.runner?.isBroken(u.id)) { o.open += dt; o.run = 0 } // (their guard is broken: the reward for it stays whole)
          else if (u.stunT > 0.1) { o.held += dt; if (o.free > 0.3) o.run = 0; o.run += dt }
          o.free = down || u.stunT > 0.1 ? 0 : o.free + dt
          o.longest = Math.max(o.longest, o.run)
          o.knock = seen.slid.get(u.id) ?? 0
          o.lost += Math.max(0, (hp.get(u.id) ?? u.hp) - u.hp) / u.maxHp
          o.hits = u.hitsN - o.hitsN
        }
      }
      b.hold({})
      Math.random = random
      b.freezeSim(false)
      const f = (v) => +v.toFixed(2)
      const heavy = seen.tells.filter((e) => e[0] !== 'light' && e[0] !== 'feint').map((e) => e[1])
      return {
        t: f(t), stops: seen.stops, info: mine.info?.() ?? null, tells: { n: heavy.length, least: f(Math.min(9, ...heavy)), most: f(Math.max(0, ...heavy)) },
        who: [...rows.values()].filter((o) => o.hits || o.held || o.down).map((o) => ({ side: o.side, el: o.el, hits: o.hits, held: f(o.held / t), down: f(o.down / t), open: f(o.open / t), longest: f(o.longest), knock: f(o.knock), lost: f(o.lost) })),
      }
    }, [Number(SPAN), seed, PLAY, ID])
    console.log(`seed ${seed}`, JSON.stringify(r.info), JSON.stringify(r.tells), 'holds', r.stops)
    console.table(r.who)
    all.push(r)
    if (OUT) {
      fs.mkdirSync(OUT, { recursive: true })
      await page.screenshot({ path: path.join(OUT, `${OFF ? 'off' : 'on'}-${n}-${SIZE}-${seed}.jpg`), type: 'jpeg', quality: 85 })
    }
  }
  const of = (side, key, how) => { const v = all.flatMap((r) => r.who.filter((w) => w.side === side).map((w) => w[key])); return v.length ? +(how === 'max' ? Math.max(...v) : v.reduce((a, b) => a + b, 0) / v.length).toFixed(2) : null }
  for (const side of ['me', 'ally', 'foe']) console.log(side, { longest: of(side, 'longest', 'max'), held: of(side, 'held'), down: of(side, 'down'), knock: of(side, 'knock', 'max'), hits: of(side, 'hits'), lost: of(side, 'lost') })
  console.log(errors.length ? `ERRORS ${errors.join('\n')}` : 'no errors')
  await browser.close()
  process.exit(errors.length ? 1 : 0)
})()

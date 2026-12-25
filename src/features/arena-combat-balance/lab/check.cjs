// The arena fights in the running game (a fresh `npm run dev`), stepped by hand.
// env: PORT (47321), PART: ai (what the computer's fighters do, and in which order) | start (the first seconds, frame by
// frame) | rematch (the grace, twice) | player (blows, a parry's answer, charges: what the player's timing earns), N (1, 2, 3), SIDE (gale), FOE (stone), LEVEL (samurai), SECONDS (60), SIZE (844x390), IDLE=1 (the player only stands
// there), OUT=<folder> (pictures)
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const { PORT = 47321, PART = 'ai', N = '1', SIDE = 'gale', FOE = 'stone', LEVEL = 'samurai', SECONDS = '60', SIZE = '844x390', IDLE, OUT } = process.env
const EL = { stone: 'earth', tide: 'water', flame: 'fire', gale: 'air' }
const n = Number(N)
const [width, height] = SIZE.split('x').map(Number)
let bad = 0
const say = (line, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${n}v${n} ${SIDE} v ${FOE}`, line, more) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: true, hasTouch: true })).newPage()
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (/switched off|WebGLProgram/.test(m.text())) errors.push(m.text().slice(0, 400)) })
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'tide', resources: { gold: 250, essence: 50 } }))
  })
  await page.goto(`http://127.0.0.1:${PORT}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(async () => {
    window.team = (await import('/src/features/arena-team-modes/register.ts')).default
    const { KitRunner } = await import('/src/game/kit-run.ts')
    const { TechniqueRunner } = await import('/src/game/techniques-run.ts')
    const seen = (window.seen = { host: null, casts: [] })
    const wrap = (proto, name, what) => {
      const own = proto[name]
      proto[name] = function (...a) {
        const r = own.apply(this, a)
        what(this, a, r)
        return r
      }
    }
    for (const m of ['clear', 'update']) wrap(KitRunner.prototype, m, (k) => { seen.host = k.host })
    for (const m of ['wall', 'control', 'utility', 'launchWall']) wrap(KitRunner.prototype, m, (_k, [c], r) => { if (r !== false) seen.casts.push([c.id, m]) })
    wrap(TechniqueRunner.prototype, 'start', (_t, [c, id]) => seen.casts.push([c.id, id]))
    document.querySelectorAll('.ebmn-root').forEach((e) => (e.hidden = true))
  })
  const go = () => page.evaluate(([el, foe, size, level]) => {
    window.team.doors.size = size
    window.team.doors.pending = size > 1
    return void window.__bastions.startMode(el, { mode: 'duel', map: 'ruined-plain', difficulty: level, duel: { foe, rounds: 3, standoff: false, dojo: null } })
  }, [EL[SIDE], EL[FOE], n, LEVEL])

  if (PART === 'start') {
    await page.evaluate(() => {
      const log = (window.frames = [])
      const b = window.__bastions
      const step = () => {
        if (['intro', 'play'].includes(b.state) && !b.loadInfo().up) {
          const c = b.debug().camera
          const units = window.seen.host?.units() ?? []
          log.push({ t: performance.now(), s: b.state, count: b.flow().countT, cam: c && [c.position.x, c.position.y, c.position.z], u: units.filter((u) => u.alive).map((u) => [u.id, u.x, u.z, u.mv.y, u.hp, u.stunT, u.swing]) })
        }
        requestAnimationFrame(step)
      }
      requestAnimationFrame(step)
    })
    await go()
    await page.waitForFunction(() => window.__bastions.state === 'play' && window.frames.length > 5, null, { polling: 100 })
    if (OUT) { fs.mkdirSync(OUT, { recursive: true }); await page.screenshot({ path: path.join(OUT, `start-${n}-${SIZE}.jpg`), type: 'jpeg', quality: 85 }) }
    await page.waitForTimeout(9000)
    const r = await page.evaluate(() => {
      const f = window.frames
      const play = f.filter((e) => e.s === 'play')
      const t0 = play[0].t
      const out = { frames: play.length, camJump: [], bodyJump: [], firstLoss: null, firstSwing: null, ids: [], ground: [] }
      const live0 = play.findIndex((e) => e.count < 0 || e.count >= 3)
      for (let i = 1; i < play.length; i++) {
        const [a, b] = [play[i - 1], play[i]]
        const at = +((b.t - t0) / 1000).toFixed(2)
        if (a.cam && b.cam) { const d = Math.hypot(b.cam[0] - a.cam[0], b.cam[1] - a.cam[1], b.cam[2] - a.cam[2]); if (d > 0.6) out.camJump.push([at, +d.toFixed(2)]) }
        if (a.u.length && a.u.length !== b.u.length) out.ids.push([at, a.u.length, b.u.length])
        for (const u of b.u) {
          const w = a.u.find((o) => o[0] === u[0])
          if (!w) continue
          const d = Math.hypot(u[1] - w[1], u[2] - w[2])
          if (d > Math.max(0.7, (b.t - a.t) * 0.009)) out.bodyJump.push([at, u[0], +d.toFixed(2)])
          if (i > live0 && u[4] < w[4] && out.firstLoss === null) out.firstLoss = +((b.t - play[live0].t) / 1000).toFixed(2)
          if (i > live0 && u[6] >= 0 && out.firstSwing === null) out.firstSwing = +((b.t - play[live0].t) / 1000).toFixed(2)
        }
      }
      out.first = play[0].u.map((u) => u.map((v) => +(+v).toFixed(2)))
      out.camJump = out.camJump.slice(0, 12)
      return out
    })
    console.log(JSON.stringify(r))
    say('nobody jumps, comes or goes once the picture is up', !r.bodyJump.length && !r.ids.length, JSON.stringify([r.bodyJump, r.ids]))
  }

  if (PART === 'ai') {
    await go()
    await page.waitForFunction(() => { const h = window.__bastions; h.skipIntro(); return h.state === 'play' && !h.loadInfo().up }, null, { polling: 100 })
    if (n > 1) await page.waitForFunction(() => window.team.fight, null, { polling: 100 })
    const r = await page.evaluate(async ([seconds, idle]) => {
      const b = window.__bastions
      b.freezeSim(true)
      const plain = (await import('/src/features/arena-combat-balance/register.ts').catch(() => null))?.default
      const { seen } = window
      const fight = window.team.fight
      const all = seen.host.units()
      const me = all.find((u) => u.role === 'player')
      const who = new Map()
      const rec = (id) => { if (!who.has(id)) who.set(id, { el: '', side: '', moves: [], hurt: 0, share: 0, blows: 0 }); return who.get(id) }
      const own = seen.host.foe
      const was = new Map()
      seen.casts.length = 0
      let first = null
      let t = 0
      const hold = (o) => b.hold(o)
      for (; t < seconds; t += 1 / 30) {
        if (b.duelInfo().phase !== 'fight' && !fight) { hold({}); b.advanceSim(1 / 30); t -= 1 / 60; continue }
        const units = seen.host.units()
        for (const u of units) { if (!u.alive) continue; if (u.hp < u.maxHp * 0.5) u.hp = u.maxHp * 0.8 }
        const foe = units.filter((u) => u.alive && own(u.faction, me.faction)).sort((p, q) => Math.hypot(p.x - me.x, p.z - me.z) - Math.hypot(q.x - me.x, q.z - me.z))[0]
        const d = foe ? Math.hypot(foe.x - me.x, foe.z - me.z) : 9
        // the player walks in, strikes a little, steps off again
        const beat = t % 5
        if (!idle) hold({ yaw: foe ? Math.atan2(foe.x - me.x, foe.z - me.z) : 0, forward: beat < 2 ? (d > 2.4 ? 1 : 0) : beat < 3.4 ? (d < 6 ? -1 : 0) : 0, attack: beat < 2 && d < 2.8 && Math.floor(t * 6) % 3 === 0 })
        const hp = new Map(units.map((u) => [u.id, u.hp]))
        b.advanceSim(1 / 30)
        if (fight) fight.update(1 / 30, me.id)
        for (const [id, m] of seen.casts) rec(id).moves.push([+t.toFixed(1), m])
        const cast = new Set(seen.casts.map((c) => c[0]))
        seen.casts.length = 0
        for (const u of seen.host.units()) {
          const w = was.get(u.id) ?? { swing: -1, face: 0 }
          const o = rec(u.id)
          o.el = u.faction
          o.side = u === me ? 'me' : own(u.faction, me.faction) ? 'foe' : 'ally'
          if (u !== me) {
            if (u.swing >= 0 && (w.swing < 0 || u.swing < w.swing)) { const l = o.moves[o.moves.length - 1]; if (l && l[1].startsWith('fists') && t - l[0] < 1.3) { l[1] = `fists${+l[1].slice(5) + 1}`; l[0] = +t.toFixed(1) } else o.moves.push([+t.toFixed(1), 'fists1']) }
            if (u.castFaceT > w.face + 0.1 && !cast.has(u.id)) o.moves.push([+t.toFixed(1), u.cast || 'throw'])
          }
          const lost = (hp.get(u.id) ?? u.hp) - u.hp
          if (lost > 0) { o.hurt += lost; o.share += lost / u.maxHp; if (lost > 2) o.blows++; if (first === null && u === me) first = +t.toFixed(1) }
          was.set(u.id, { swing: u.swing, face: u.castFaceT })
        }
      }
      hold({})
      b.freezeSim(false)
      return { t, first, info: plain?.info?.() ?? null, who: [...who.entries()].filter(([, o]) => o.moves.length || o.hurt) }
    }, [Number(SECONDS), !!IDLE])
    const k = 60 / r.t
    for (const [id, o] of r.who) {
      const kinds = o.moves.map((m) => m[1].replace(/\d+$/, ''))
      let run = 0, most = 0, big = 0, last = ''
      for (const m of kinds) { run = m === last ? run + 1 : 1; last = m; if (run > most) { most = run; big = m } }
      const el = kinds.filter((m) => m !== 'fists')
      const count = {}
      for (const m of kinds) count[m] = (count[m] ?? 0) + 1
      console.log(`${o.side.padEnd(4)} ${o.el.padEnd(5)} #${id}: loses ${(o.hurt * k).toFixed(0)}/min in ${o.blows} blows; element moves ${(el.length * k).toFixed(1)}/min, longest run ${most} of ${big}; ${JSON.stringify(count)}`)
      if (process.env.VERBOSE) console.log('    ' + o.moves.map((m) => m.join(' ')).join(', '))
      o.most = most
    }
    // what share of a fighter's health each fighter of the computer's takes a minute, by side
    const took = (sides) => r.who.reduce((n, [, o]) => n + (sides.includes(o.side) ? o.share : 0), 0) * k
    console.log('SHARE', JSON.stringify({ [FOE]: +(took(['me', 'ally']) / n).toFixed(2), [SIDE]: +(took(['foe']) / Math.max(1, n - 1)).toFixed(2) }))
    console.log('first blood', r.first, JSON.stringify(r.info))
  }
  if (PART === 'rematch') {
    await go()
    for (const again of [false, true]) {
      await page.waitForFunction(() => { const h = window.__bastions; h.skipIntro(); return h.state === 'play' && !h.loadInfo().up }, null, { polling: 100 })
      if (n > 1) await page.waitForFunction(() => window.team.fight, null, { polling: 100 })
      const r = await page.evaluate(async () => {
        const b = window.__bastions
        const plain = (await import('/src/features/arena-combat-balance/register.ts')).default
        b.freezeSim(true)
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
        const units = window.seen.host.units().filter((u) => u.alive)
        const me = units.find((u) => u.role === 'player')
        const hp = new Map()
        let lost = null
        for (let t = 0; t < 1.5; t += 1 / 30) {
          b.advanceSim(1 / 30)
          for (const u of units) { if (lost === null && u.hp < (hp.get(u.id) ?? 0) - 0.5) lost = +t.toFixed(2); hp.set(u.id, u.hp) }
        }
        const out = { lost, all: units.length, minds: plain.info().minds.length }
        for (const u of units) if (window.seen.host.foe(u.faction, me.faction)) u.hp = 0.1
        b.freezeSim(false)
        b.forceEnd('win')
        return out
      })
      say(again ? 'a rematch begins with the same grace' : 'nobody is hurt in the first second and a half', r.lost === null && r.minds === r.all - 1, JSON.stringify(r))
      await page.waitForFunction(() => window.__bastions.state === 'ended', null, { polling: 100 })
      if (!again) await page.evaluate(() => document.getElementById('rematch').click())
    }
  }

  if (PART === 'player') {
    await go()
    await page.waitForFunction(() => { const h = window.__bastions; h.skipIntro(); return h.state === 'play' && !h.loadInfo().up }, null, { polling: 100 })
    const r = await page.evaluate(async ([seconds]) => {
      const b = window.__bastions
      const plain = (await import('/src/features/arena-combat-balance/register.ts')).default
      b.freezeSim(true)
      const { moves } = b.trial2Info()
      const dealt = {}
      let i = 0
      let last = 0
      let guard = 0
      const words = new Set()
      const note = () => { for (const w of document.querySelectorAll('.ebb-word')) if (w.style.display !== 'none') words.add(w.textContent) }
      for (let t = 0; t < seconds; t += 1 / 30) {
        if (b.duelInfo().phase !== 'fight') { b.hold({}); b.advanceSim(1 / 30); continue }
        const units = window.seen.host.units()
        const me = units.find((u) => u.role === 'player')
        const foe = units.find((u) => u.alive && u !== me)
        for (const u of [me, foe]) u.hp = u.maxHp * 0.9
        const d = Math.hypot(foe.x - me.x, foe.z - me.z)
        // the first third: at a foe who only stands there, the rhythm alone. Then: guard as a blow comes, and answer it.
        const free = t < seconds / 3
        if (free) b.stillFoes(0.2)
        if (!free) {
          const comes = foe.swing >= 0 && d < 3.4
          if (comes && !guard) guard = t
          if (guard && t - guard > 0.7) { guard = 0; b.trial2Press(moves[i++ % moves.length]) }
          b.hold({ yaw: Math.atan2(foe.x - me.x, foe.z - me.z), forward: d > 2.6 && !guard ? 1 : 0, block: !!guard && t - guard > 0.05 && t - guard < 0.6 })
          b.advanceSim(1 / 30)
          note()
          continue
        }
        // two blows, then the next move of the list
        const beat = (t - last)
        b.hold({ yaw: Math.atan2(foe.x - me.x, foe.z - me.z), forward: d > 1.9 ? 1 : 0, attack: d < 2.4 && beat < 1 })
        if (d < 3 && beat > 1.1) { b.trial2Press(moves[i++ % moves.length]); last = t }
        const was = foe.hp
        b.advanceSim(1 / 30)
        const m = b.trial2Info().me?.move
        if (foe.hp < was && m) dealt[m] = +((dealt[m] ?? 0) + was - foe.hp).toFixed(1)
        note()
      }
      // a charge, let go just after it is full (a key is held as a person holds it)
      const { chargeNow } = await import('/src/game/hold-charge.ts')
      const key = (type) => document.dispatchEvent(new KeyboardEvent(type, { code: 'Digit1', key: '1', bubbles: true }))
      for (let k = 0; k < 3; k++) {
        b.hold({})
        for (let j = 0; j < 90; j++) { b.stillFoes(0.2); b.advanceSim(1 / 30) }
        key('keydown')
        let full = 0
        for (let j = 0; j < 90 && full < 4; j++) { b.stillFoes(0.2); b.advanceSim(1 / 30); if (chargeNow.match.level >= 1) full++ }
        key('keyup')
        for (let j = 0; j < 45; j++) { b.stillFoes(0.2); b.advanceSim(1 / 30); note() }
      }
      return { info: plain.info(), dealt, words: [...words] }
    }, [Number(SECONDS)])
    console.log(JSON.stringify(r))
    say('three in a rhythm are a flow', r.info.flows > 0, r.info.flows)
    console.log(`parries ${r.info.parries}, answered ${r.info.answers} (the script's guard is not a person's)`)
    say('a charge let go on the beat', r.info.beats > 0, r.info.beats)
    if (OUT) { fs.mkdirSync(OUT, { recursive: true }); await page.waitForTimeout(250); await page.screenshot({ path: path.join(OUT, `flow-${SIDE}-${SIZE}.jpg`), type: 'jpeg', quality: 85 }) }
  }
  say('nothing failed on the page', !errors.length, errors.slice(0, 3).join(' | '))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error('FAIL', e.message); process.exit(1) })

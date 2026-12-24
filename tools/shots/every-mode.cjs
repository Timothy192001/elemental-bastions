// Trial 2's buttons, moves, jump and movement in every mode (bend-open.ts). Starts each mode as the setup does and checks:
//   the HUD (this bender's own two sides and nothing of another element, the old buttons gone, nothing off screen or on
//   top of something else), every move by its button (stamina spent, a clip played, its element), a foe struck and felled,
//   Block, the wall's second stage, running and sprinting, the three jumps, the Ground Pound.
// env: ROOT (dist), PORT (47600), MODES=siege,duel,... (all), EL (earth), PHONE=1 (844x390 touch), QUALITY (low),
//   SHOTS=<folder>, BENDER=harmonist, MOVES=0 (skip the moves one by one)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')

const env = process.env
const root = path.resolve(__dirname, '../..', env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.webmanifest': 'application/manifest+json' }
const MAPS = { siege: 'bastions', conquest: 'bastions', depth: 'bastions', stand: 'ruined-plain', assault: 'hollow-citadel', duel: 'ruined-plain', trial: 'drowned-field', trial2: 'tide-meadow' }
const MODES = (env.MODES || Object.keys(MAPS).join(',')).split(',')
if (env.BENDER) MODES.splice(0, MODES.length, ...MODES.filter((m) => m !== 'trial2')) // (Trial 2 has no Harmonist)
/** open ground to try the moves on, away from the walls the player starts by */
const SPOT = { siege: [30, 12], conquest: [30, 12], depth: [30, 12], stand: [24, 24] }
const EL = env.EL || 'earth'

function serve(port) {
  const server = http.createServer((req, res) => {
    let file = path.join(root, decodeURIComponent(req.url.split('?')[0]))
    if (file.endsWith('/')) file += 'index.html'
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end() }
    const body = fs.readFileSync(file)
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Content-Length': body.length })
    res.end(body)
  })
  return new Promise((r) => server.listen(port, '127.0.0.1', () => r(server)))
}

let bad = 0
const say = (ok, mode, what, more = '') => {
  if (!ok) bad++
  console.log(`${ok ? 'PASS' : 'FAIL'} ${mode}: ${what} ${typeof more === 'string' ? more : JSON.stringify(more)}`)
}

;(async () => {
  const server = await serve(Number(env.PORT || 47600))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const phone = !!env.PHONE
  const [width, height] = phone ? [844, 390] : [1280, 800]
  const ctx = await browser.newContext(phone ? { viewport: { width, height }, isMobile: true, hasTouch: true } : { viewport: { width, height } })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message + ' ' + (e.stack || '').split('\n').slice(1, 3).join(' ')))
  page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(m.text().slice(0, 200)) })
  await page.addInitScript((q) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
  }, env.QUALITY || 'low')
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { timeout: 300000, polling: 200 })
  const B = (f, a) => page.evaluate(f, a)
  if (env.SHOTS) fs.mkdirSync(env.SHOTS, { recursive: true })
  const tag = `${EL}${env.BENDER ? '-' + env.BENDER : ''}${phone ? '-phone' : ''}`
  const shot = async (name) => {
    if (!env.SHOTS) return
    await B(() => new Promise((r) => { let n = 0; const f = () => (++n > 2 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f) }))
    await page.screenshot({ path: path.join(env.SHOTS, `${name}-${tag}.jpg`), quality: 82, timeout: 180000 })
  }

  for (const mode of MODES) {
    const t0 = Date.now()
    await B(([mode, map, el, bender]) => window.__bastions.startMode(el, { mode, map, bender, teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe: el === 'water' ? 'earth' : 'water', rounds: 3, standoff: false, dojo: mode === 'duel' ? 'stand' : null } }), [mode, MAPS[mode], EL, env.BENDER || 'element'])
    await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { timeout: 600000, polling: 200 })
    await B(() => { window.__bastions.skipIntro(); window.__bastions.freezeSim(true) })
    await B(() => new Promise((r) => { let n = 0; const f = () => (++n > 2 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f) }))
    await B(() => { window.__bastions.skipIntro(); window.__bastions.stillFoes(60); for (let i = 0; i < 80 && (i < 12 || (window.__bastions.duelInfo().active && window.__bastions.duelInfo().phase !== 'fight')); i++) { window.__bastions.setHealth(1); window.__bastions.advanceSim(0.25) } })
    await shot(`${mode}-hud`)
    // ---- the buttons ----
    const hud = await B(() => {
      const seen = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 2 && r.height > 2 && s.display !== 'none' && s.visibility !== 'hidden' && +s.opacity > 0.05 ? [r.left, r.top, r.right, r.bottom].map(Math.round) : null }
      const old = ['btn-art', 'btn-art2', 'btn-swap', 'btn-block', 'btn-dodge', 'btn-dash', 'ebu-btn', 'ebu-block', 'ebb-heavy'].filter((id) => { const e = document.getElementById(id); return e && seen(e) })
      const boxes = {}
      const add = (n, el) => { const b = el && seen(el); if (b) boxes[n] = b }
      for (const id of ['vitals', 'ebb-target', 'ebb-surge-btn', 'ebz-btn', 'topbar', 'btn-attack', 'btn-jump', 'ebb-challenge', 'ebi-pillar', 'mute', 'ebd-hud']) add(id, document.getElementById(id))
      add('radar', document.querySelector('.ebm-minimap'))
      add('feed', document.querySelector('.ebc-feed'))
      for (const n of document.querySelectorAll('.ebe-strip')) if (!n.closest('[hidden]')) add('strip', n)
      for (const n of document.querySelectorAll('.ebe-stam')) if (!n.closest('[hidden]')) add('stam', n)
      for (const t of document.querySelectorAll('#ebe-touch')) if (seen(t) || t.offsetParent) for (const b of t.querySelectorAll('button')) if (seen(b)) add('b:' + (b.querySelector('.ebe-name')?.textContent || b.className), b)
      const i = window.__bastions.trial2Info()
      return { old, boxes, open: i.open, on: i.on, el: i.el, w: innerWidth, h: innerHeight, moves: i.moves }
    })
    // (Trial 2 is two benders against each other; every other mode is the open field of bend-open.ts)
    say(hud.on && hud.open === (mode !== 'trial2'), mode, 'the bending moves are on', { on: hud.on, open: hud.open })
    say(hud.old.length === 0, mode, 'none of the old buttons', hud.old)
    const names = Object.keys(hud.boxes)
    const off = names.filter((n) => { const b = hud.boxes[n]; return b[0] < -1 || b[1] < -1 || b[2] > hud.w + 1 || b[3] > hud.h + 1 })
    say(off.length === 0, mode, 'nothing off the screen', off.map((n) => [n, hud.boxes[n]]))
    const over = []
    for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
      const [a, b] = [hud.boxes[names[i]], hud.boxes[names[j]]]
      const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0])
      const h = Math.min(a[3], b[3]) - Math.max(a[1], b[1])
      if (w > 3 && h > 3 && names[i] !== 'topbar' && !(names[i].startsWith('b:') && names[j].startsWith('b:'))) over.push(`${names[i]}/${names[j]} ${w}x${h}`)
    }
    say(over.length === 0, mode, 'nothing on top of something else', over)
    const own = { earth: /^(stone|earth|splitstone|slab|rock|mountain|seismic|dodge|falling-mountain$|magma-rift$)/, water: /^(water|tidal|ice|frost|dodge|serpent-tide$|hail-lances$|maelstrom$)/, fire: /^(fire|dodge|twin-dragons$|ball-lightning$)/, air: /^(air|dodge|downburst$|sky-prison$|thunderclap$)/ }[EL]
    if (!env.BENDER) say(hud.moves.length > 0 && hud.moves.every((m) => own.test(m)), mode, `only ${EL}'s own moves (${hud.moves.length})`, hud.moves.filter((m) => !own.test(m)))

    // ---- a clear spot, one foe who holds still ----
    if (SPOT[mode]) await B((at) => { const H = window.__bastions; H.warp(...at); H.advanceSim(0.5) }, SPOT[mode])
    if (env.DEBUG) console.log(JSON.stringify(await B(() => { const H = window.__bastions; H.stillFoes(30); H.hold({ forward: 1 }); const o = []; for (let i = 0; i < 14; i++) { H.advanceSim(0.1); const d = H.duelInfo(), m = H.trial2Info().me, p = H.snapshot().player; o.push([d.phase, d.t, m.stun, m.free, m.move, m.guard, p.x.toFixed(2), p.z.toFixed(2), m.hp]) } H.hold({ block: true }); for (let i = 0; i < 4; i++) { H.advanceSim(0.1); const m = H.trial2Info().me; o.push(['block', m.guard, m.stun, m.move, m.stamina, m.denied]) } H.hold({}); return o })))
    // ---- running ----
    const run = await B(() => {
      const H = window.__bastions
      const out = []
      H.stillFoes(30)
      for (const sprint of [false, true]) {
        H.hold({})
        H.advanceSim(0.6)
        H.hold({ forward: 1, sprint })
        const speeds = []
        for (let i = 0; i < 12; i++) {
          const a = H.snapshot().player
          H.advanceSim(0.1)
          const b = H.snapshot().player
          speeds.push(+(Math.hypot(b.x - a.x, b.z - a.z) / 0.1).toFixed(2))
        }
        out.push(speeds)
      }
      H.hold({})
      H.advanceSim(0.5)
      return out
    })
    say(Math.max(...run[0]) > 3.8 && Math.max(...run[0]) < 7 && Math.max(...run[1]) > Math.max(...run[0]) + 0.8, mode, 'runs and sprints', run.map((r) => r.filter((_, i) => i % 3 === 0)))
    // ---- the three jumps, then the pound ----
    const jump = await B(() => {
      const H = window.__bastions
      const tick = (n) => { let y = 0; for (let i = 0; i < n; i++) { H.advanceSim(1 / 60); y = Math.max(y, H.snapshot().player.y) } return y }
      const flips = () => H.flipInfo()
      const one = (keys, stick) => {
        H.hold({})
        H.advanceSim(1.2)
        H.hold(stick)
        const seen = []
        for (const _ of Array(keys).fill(0)) {
          const was = flips()
          H.act('jump')
          const top = tick(14)
          const now = flips()
          seen.push({ y: +top.toFixed(2), flips: now.flips - was.flips, boosts: now.boosts - was.boosts, dir: now.dir })
        }
        return seen
      }
      H.stillFoes(40)
      const out = { front: one(3, {}), back: one(3, { forward: -1 }), left: one(3, { strafe: -1 }), right: one(3, { strafe: 1 }) }
      // boost, then Punch
      const made = () => H.flipInfo().pounds
      const p0 = made()
      one(2, {})
      H.hold({ attack: true }); tick(2); H.hold({}); H.advanceSim(1.2)
      out.poundAfterBoost = made() - p0
      const p1 = made()
      one(3, {})
      H.hold({ attack: true }); tick(2); H.hold({}); H.advanceSim(1.2)
      out.poundAfterFlip = made() - p1
      return out
    })
    const three = (j) => j[0].flips === 0 && j[0].boosts === 0 && j[1].flips === 0 && j[1].boosts === 1 && j[2].flips === 1 && j[1].y > j[0].y
    say(['front', 'back', 'left', 'right'].every((k) => three(jump[k]) && jump[k][2].dir === k), mode, 'jump, higher, then the flip the stick asks for', jump.front.concat(jump.left[2]))
    say(jump.poundAfterBoost === 1 && jump.poundAfterFlip === 1, mode, 'Punch in the air: the Ground Pound, after the boost and after the flip', [jump.poundAfterBoost, jump.poundAfterFlip])

    // ---- Earth's pillar on the HUD ----
    if (EL === 'earth') {
      const read = async () => {
        await B(() => new Promise((r) => { let n = 0; const f = () => (++n > 2 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f) }))
        return B(() => { const e = document.querySelector('.ebe-pillar:not([hidden])'); return e ? `${e.querySelector('span').textContent}|${document.querySelector('.ebe-note.on')?.textContent ?? ''}` : 'none' })
      }
      const ride = (s) => B((s) => { const H = window.__bastions; H.hold({}); H.act('jump'); H.advanceSim(0.25, 1 / 60); H.hold({ jump: true }); H.act('jump'); H.advanceSim(s, 1 / 60); H.hold({}) }, s)
      await B(() => { window.__bastions.hold({}); window.__bastions.advanceSim(6) })
      const texts = [await read()]
      await ride(0.5)
      texts.push(await read())
      await B(() => window.__bastions.advanceSim(1.6))
      await ride(0.3)
      texts.push(await read())
      await B(() => { window.__bastions.hold({}); window.__bastions.advanceSim(5) })
      texts.push(await read())
      say(/ready/.test(texts[0]) && /\d s\|/.test(texts[1]) && /not ready yet/.test(texts[2]) && /ready\|/.test(texts[3]), mode, 'the pillar counts down on the HUD and says why not', texts)
    }
    // ---- the Harmony Storm: up, down, and the bending is back ----
    if (env.BENDER === 'harmonist') {
      const r = await B(() => {
        const H = window.__bastions
        H.hold({}); H.advanceSim(3); H.stormFill(1); H.stormPress(); H.advanceSim(2)
        const up = H.stormInfo().phase
        H.stormPress(); H.advanceSim(3)
        const down = H.stormInfo().phase
        const id = H.trial2Info().moves[0]
        H.trial2Press(id); H.advanceSim(0.2)
        const plays = H.trial2Info().me?.move
        H.advanceSim(2)
        return { up, down, id, plays }
      })
      say(r.up === 'storm' && r.down === null && r.plays === r.id, mode, 'the Storm rises, lands, and the moves are back', r)
    }
    // ---- every move by its button ----
    if (env.MOVES !== '0') {
      const res = await B(({ list, at }) => {
        const H = window.__bastions
        const out = []
        for (const id of list) {
          H.hold({})
          H.setHealth(1)
          // (all the moves together would fell the foe, and outlast a duel's 99 s round; between rounds no press counts)
          H.healFoes()
          for (let i = 0, d; i < 40 && (d = H.duelInfo()).active && (d.phase !== 'fight' || d.t > 92); i++) H.advanceSim(0.5)
          H.stillFoes(8)
          H.setHealth(1)
          H.advanceSim(1)
          if (at) H.warp(...at)
          const p = H.snapshot().player
          const yaw = H.trial2Info().camYaw
          H.warpFoe(p.x + Math.sin(yaw) * 4, p.z + Math.cos(yaw) * 4, true)
          H.advanceSim(1 / 30)
          const foe = H.nearestFoe()
          const before = H.trial2Info()
          H.trial2Press(id)
          const dealt = H.awakenInfo().dealt
          let clip = null, things = 0, move = null, hurt = 0
          for (let i = 0; i < 50; i++) {
            H.advanceSim(1 / 20)
            const t = H.trial2Info()
            if (t.me.move === id) { move = id; clip = t.me.clip }
            things = Math.max(things, t.things.length)
            const f = H.nearestFoe()
            if (f && foe && f.id === foe.id) hurt = Math.max(hurt, foe.hp - f.hp)
          }
          out.push({ id, ok: move === id, clip, things, hurt: +hurt.toFixed(0), dealt: +(H.awakenInfo().dealt - dealt).toFixed(0), mark: before.mark, d: foe ? +Math.hypot(foe.x - p.x, foe.z - p.z).toFixed(1) : null })
        }
        return out
      }, { list: hud.moves, at: SPOT[mode] })
      say(res.every((r) => r.ok && r.clip), mode, 'every button throws its move', res.filter((r) => !r.ok || !r.clip))
      const quiet = res.filter((r) => r.hurt <= 0 && r.dealt <= 0).map((r) => r.id)
      say(quiet.length <= res.length / 2, mode, `moves that hurt someone, a foe 4 m ahead: ${res.length - quiet.length} of ${res.length}`, { hurt: Object.fromEntries(res.map((r) => [r.id, [r.hurt, r.dealt]])) })
      await B((id) => { const H = window.__bastions; H.stillFoes(8); H.setHealth(1); H.trial2Press(id); H.advanceSim(0.75) }, hud.moves[EL === 'earth' ? 0 : 2])
      await shot(`${mode}-move`)
    }
    // ---- Block ----
    const guard = await B(() => {
      const H = window.__bastions
      H.hold({})
      H.advanceSim(1.5)
      H.hold({ block: true })
      H.advanceSim(0.5)
      const on = H.trial2Info().me.guard
      H.hold({})
      H.advanceSim(0.2)
      return { on, off: H.trial2Info().me.guard }
    })
    say(guard.on && !guard.off, mode, 'Block goes up while it is held, and down', guard)
    // ---- it goes on by itself ----
    const later = await B(() => { const H = window.__bastions; H.hold({}); for (let i = 0; i < 10; i++) { H.setHealth(1); H.advanceSim(1) } return H.snapshot().state })
    say(later === 'play' || later === 'ended', mode, 'ten more seconds of the match', later)
    say(errors.length === 0, mode, `no errors (${((Date.now() - t0) / 1000).toFixed(0)} s)`, errors.splice(0).slice(0, 3))
    await B(() => { window.__bastions.freezeSim(false); window.__bastions.pause(true); window.__bastions.pauseAction('quit') })
  }
  await browser.close()
  server.close()
  console.log(bad ? `${bad} FAILED` : 'all passed')
  process.exit(bad ? 1 : 0)
})()

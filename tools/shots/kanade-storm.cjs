// usage: node kanade-storm.cjs [outDir] -- MASTER_PLAN 9.7: Kanade (the bot Harmonist) calls the Harmony Storm in
// Last Stand. Part 1 (FILL=1, default): jumps to wave WAVE (default 6), fills his meter and steps the game until he
// calls it, then logs stormInfo() through the rise, the storm and the slam (owner, his height, target, shots,
// blasts, the music's mood) and takes pictures. Part 2 (NATURAL=1): plays the waves from the start with a hero bot
// standing in for the player and logs how his meter fills (kills, assists, multi-hits, revives) and when he calls
// it. HERO (default fire) is the player's hero. PORT (default 47322).
const { chromium } = require('playwright')
const out = process.argv[2] || '/tmp'
const hero = process.env.HERO || 'fire'
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const errors = []
  const p = await b.newPage({ viewport: { width: 844, height: 390 } })
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text()) })
  await p.addInitScript(() => {
    try {
      localStorage.setItem('eb_tutorial_seen', '1')
      localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', damageNumbers: false }))
      localStorage.setItem('eb_match', JSON.stringify({ map: 'ruined-plain', mode: 'stand', difficulty: 'samurai', bender: 'element' }))
    } catch {}
  })
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47322}/`, { timeout: 180000 })
  await p.waitForFunction(() => window.__bastions, null, { timeout: 180000 })
  await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
  await p.click(`#choices .choice[data-faction="${hero}"]`, { timeout: 180000 })
  await p.click('.ebq-start', { timeout: 600000 })
  await p.evaluate(() => window.__bastions.skipIntro())
  const B = (fn, a) => p.evaluate(fn, a)
  await B(() => window.__bastions.freezeSim(true))
  await B(() => window.__bastions.advanceSim(0.5))
  const info = () => B(() => window.__bastions.stormInfo())
  const brief = (s) => ({ owner: s.owner, mood: s.mood, phase: s.phase, t: s.t, made: s.made, bot: s.bot })
  if (process.env.NATURAL === '1') {
    await B(() => { const h = window.__bastions; h.pinCamera([0, 14, -18], [0, 0, 0]); return h.standIn() })
    let t = 0
    let calls = 0
    let last = null
    const max = Number(process.env.MAX || 600)
    while (t < max) {
      await B(() => window.__bastions.advanceSim(2))
      t += 2
      const s = await info()
      const st = await B(() => { const h = window.__bastions; const i = h.standInfo(); return { wave: i.wave, phase: i.phase, cleared: i.cleared, state: h.snapshot().state } })
      if (s.owner === 'kanade' && last !== 'kanade') { calls++; console.log(`t=${t} wave ${st.wave}: Kanade calls the storm`, JSON.stringify(brief(s))) }
      last = s.owner
      if (t % 20 === 0) console.log(`t=${t} wave ${st.wave} ${st.phase} meter ${s.bot && s.bot.meter} storms ${s.made.storms} mood ${s.mood}`)
      if (st.state !== 'play') break
    }
    console.log('NATURAL', JSON.stringify({ seconds: t, calls, errors }))
    await b.close()
    return
  }
  await B((w) => window.__bastions.standWave(w), Number(process.env.WAVE || 6))
  await B(() => window.__bastions.advanceSim(14))
  console.log('wave', JSON.stringify(await B(() => { const i = window.__bastions.standInfo(); return { wave: i.wave, phase: i.phase, foes: i.foes } })))
  await B(() => window.__bastions.stormFill(1, 'kanade'))
  let t = 0
  let s = await info()
  while (s.owner !== 'kanade' && t < 40) {
    await B(() => window.__bastions.advanceSim(0.5))
    t += 0.5
    s = await info()
  }
  console.log(`called after ${t}s`, JSON.stringify(brief(s)))
  const cam = async () => {
    const k = (await info()).bot
    if (!k) return
    await B(([x, z, y]) => window.__bastions.pinCamera([x + 9, y + 5, z - 9], [x, y + 2, z]), [k.x, k.z, k.y])
  }
  const steps = [0.6, 1.4, 2, 3, 3, 3, 3, 1.5]
  let n = 0
  for (const d of steps) {
    await B((d) => window.__bastions.advanceSim(d), d)
    s = await info()
    console.log(`+${d}s`, JSON.stringify(brief(s)))
    if (process.env.SHOTS !== '0' && (n === 0 || n === 2 || n === 7)) {
      await cam()
      await B(() => window.__bastions.advanceSim(0.02))
      await p.screenshot({ path: `${out}/9.7-kanade-storm-${n}.png` })
    }
    n++
  }
  console.log('cards', await B(() => [...document.querySelectorAll('.ebr-card')].map((c) => c.textContent.trim()).join(' | ')))
  console.log('errors', errors.length, errors.slice(0, 5))
  await b.close()
})()

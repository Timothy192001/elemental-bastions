// usage: node stand-balance.cjs [hero] [skill] [runs] -- MASTER_PLAN 9.7 balance pass: plays Last Stand on the
// arena with a hero bot standing in for the player (hook standIn), and prints the waves held, how long each wave
// took and how the run ended. hero: fire / water / earth / air / harmonist; skill: recruit / samurai / shogun.
// MAX (s of game time, default 1500) ends a run that drags on. PORT for the preview server (default 47322).
const { chromium } = require('playwright')
const hero = process.argv[2] || 'earth'
const skill = process.argv[3] || 'samurai'
const runs = Number(process.argv[4] || 1)
const max = Number(process.env.MAX || 1500)
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const out = []
  for (let r = 0; r < runs; r++) {
    const errors = []
    const p = await b.newPage({ viewport: { width: 640, height: 360 } })
    p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
    const element = hero === 'harmonist' ? 'earth' : hero
    await p.addInitScript(([skill, bender]) => {
      try {
        localStorage.setItem('eb_tutorial_seen', '1')
        localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', damageNumbers: false }))
        localStorage.setItem('eb_match', JSON.stringify({ map: 'ruined-plain', mode: 'stand', difficulty: skill, bender }))
      } catch {}
    }, [skill, hero === 'harmonist' ? 'harmonist' : 'element'])
    await p.goto(`http://127.0.0.1:${process.env.PORT || 47322}/`, { timeout: 180000 })
    await p.waitForFunction(() => window.__bastions, null, { timeout: 180000 })
    // TUNE='[["hero","hp",4],["stand","bleed",40]]' tries numbers without a rebuild
    if (process.env.TUNE) for (const [tb, k, v] of JSON.parse(process.env.TUNE)) if (!(await p.evaluate(([tb, k, v]) => window.__bastions.tuneStand(tb, k, v), [tb, k, v]))) throw new Error('no such number ' + tb + '.' + k)
    await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
    await p.click(`#choices .choice[data-faction="${element}"]`, { timeout: 180000 })
    await p.click('.ebq-start', { timeout: 600000 })
    await p.evaluate(() => window.__bastions.skipIntro())
    await p.evaluate(() => window.__bastions.advanceSim(0.5))
    // the camera over the Heartstone, as if the player stood there (bots far from the camera think less often)
    const ok = await p.evaluate(() => { const h = window.__bastions; h.pinCamera([0, 14, -18], [0, 0, 0]); return h.standIn() })
    let wave = 0
    let waveAt = 0
    const times = []
    let t = 0
    let end = 'time'
    let downs = 0
    let wasDown = new Set()
    const hearts = []
    let last = null
    while (t < max) {
      await p.evaluate(() => window.__bastions.advanceSim(2))
      t += 2
      const s = await p.evaluate(() => { const h = window.__bastions; const i = h.standInfo(); return { state: h.snapshot().state, wave: i.wave, cleared: i.cleared, phase: i.phase, team: i.team.map((m) => m.alive), heart: i.heart, heartMax: i.heartMax } })
      s.team.forEach((a, k) => { if (!a && !wasDown.has(k)) { downs++; wasDown.add(k) } else if (a) wasDown.delete(k) })
      if (s.wave !== wave && s.phase === 'wave') { wave = s.wave; waveAt = t }
      if (s.cleared > times.length) { times.push(t - waveAt); hearts.push(Math.round((100 * s.heart) / s.heartMax)) }
      last = s
      if (process.env.TRACE && t % 20 === 0) console.error(t, JSON.stringify(await p.evaluate(() => { const i = window.__bastions.standInfo(); return { w: i.wave, ph: i.phase, foes: i.foes, toSpawn: i.toSpawn, heart: i.heart, team: i.team.map((m) => m.hero + ':' + (m.alive ? m.hp : 'down')), horde: i.horde.slice(0, 4).map((f) => [f.x, f.z, f.focus && f.focus.kind]) } })))
      if (s.state !== 'play') { end = s.cleared >= 10 ? 'won' : s.heart <= 0 ? 'lost-heart' : 'lost-heroes'; break }
    }
    const fin = await p.evaluate(() => { const i = window.__bastions.standInfo(); return { cleared: i.cleared, wave: i.wave, returns: i.returns } })
    const line = { hero, skill, tune: process.env.TUNE || '', run: r + 1, standIn: ok, end, held: fin.cleared, reached: fin.wave, downs, waveSecs: times, heartPct: hearts, gameSecs: t, returns: fin.returns, errors: errors.length }
    console.log(JSON.stringify(line))
    out.push(line)
    await p.close()
  }
  await b.close()
})()

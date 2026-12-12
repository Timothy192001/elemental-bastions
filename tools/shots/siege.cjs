const { chromium } = require('playwright')
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 640, height: 360 } })
  const errors = []
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  await p.addInitScript(() => { try { localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' })) } catch {} })
  await p.goto('http://127.0.0.1:47321/')
  await p.waitForFunction(() => window.__bastions)
  await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
  await p.click(`#choices .choice[data-faction="${process.env.EL || 'earth'}"]`)
  await p.click('.ebq-start')
  await p.evaluate(() => window.__bastions.skipIntro())
  const T = +(process.env.T || 240)
  for (let t = 0; t < T; t += 5) {
    const t0 = Date.now()
    const s = await p.evaluate(() => { window.__bastions.advanceSim(5); const s = window.__bastions.snapshot(); const B = { earth: [-104, -104], fire: [104, -104], air: [-104, 104], water: [104, 104] }; const where = s.soldiers.filter((f) => f.alive && f.role === 'march' && f.faction === 'earth').map((f) => { let w = 'field'; for (const [k, [x, z]] of Object.entries(B)) { const d = Math.hypot(f.x - x, f.z - z); if (d < 44) w = 'in-' + k; else if (d < 56) w = 'wall-' + k } return f.faction[0] + f.role[0] + '@' + w + '(' + Math.round(f.x) + ',' + Math.round(f.z) + ')hp' + Math.round(f.hp) }); return { where, mode: s.mode, cores: s.cores.map((c) => c.faction + ':' + Math.round(c.hp)), gates: s.structures.filter((x) => x.kind === 'gate').map((g) => g.faction + ':' + Math.round(g.hp)), state: s.state } })
    console.log(t + 5, (Date.now() - t0) + 'ms', s.mode, s.state, 'gates', s.gates.join(' '), '| cores', s.cores.join(' '), '\n   ', s.where.join(' '))
    if (s.state !== 'play') break
  }
  console.log(JSON.stringify(errors))
  await b.close()
})()

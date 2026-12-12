const { chromium } = require('playwright')
const D = '/tmp/claude-0/s/470424762648/scratchpad/'
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 960, height: 600 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.addInitScript(() => { localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' })) })
  await p.goto('http://127.0.0.1:47321/')
  await p.waitForFunction(() => window.__bastions)
  await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
  await p.click('#choices .choice[data-faction="water"]')
  await p.click('.ebq-opt[data-key="mode:siege"]')
  await p.click('.ebq-opt[data-key="teams:ffa"]')
  await p.click('.ebq-start')
  await p.evaluate(() => window.__bastions.skipIntro())
  await p.evaluate(() => { for (let i = 0; i < 40; i++) window.__bastions.advanceSim(0.05) })
  const towers = (await p.evaluate(() => window.__bastions.troops())).towers
  // 1. each element's tower type
  for (const f of ['fire', 'earth', 'water', 'air']) {
    const t = towers.find((w) => w.faction === f)
    const l = Math.hypot(t.x, t.z)
    await p.evaluate(([a, c]) => { window.__bastions.pinCamera(a, c); window.__bastions.advanceSim(0.05) }, [[t.x - (t.x / l) * 5.5 + (t.z / l) * 2, 3.6, t.z - (t.z / l) * 5.5 - (t.x / l) * 2], [t.x, 2.9, t.z]])
    await p.screenshot({ path: `${D}5.3-tower-${f}.png` })
  }
  // 3. a squad in its wedge
  await p.evaluate(() => window.__bastions.pinCamera(null))
  let sq = null
  for (let i = 0; i < 600 && !sq; i++) {
    sq = await p.evaluate(() => {
      window.__bastions.advanceSim(0.25)
      const m = window.__bastions.troops().members
      const big = m.filter((x) => x.rank === 0 && x.size >= 3)
      if (!big.length) return null
      const lead = big[0]
      const mates = m.filter((x) => x.leaderId === lead.id)
      const spread = Math.max(...mates.map((x) => Math.hypot(x.x - lead.x, x.z - lead.z)))
      return spread < 13 ? { lead, mates } : null
    })
  }
  if (sq) {
    const { lead, mates } = sq
    const cx = mates.reduce((a, m) => a + m.x, 0) / mates.length
    const cz = mates.reduce((a, m) => a + m.z, 0) / mates.length
    const hx = lead.x - cx
    const hz = lead.z - cz
    const hl = Math.hypot(hx, hz) || 1
    await p.evaluate(([a, c]) => { window.__bastions.pinCamera(a, c); window.__bastions.advanceSim(0.01) }, [[cx - (hx / hl) * 9 + 5, 9, cz - (hz / hl) * 9], [cx, 0.5, cz]])
    await p.screenshot({ path: `${D}5.3-squad.png` })
    console.log('squad', lead.faction, mates.length, mates.map((m) => `${m.rank}:${m.x.toFixed(1)},${m.z.toFixed(1)}`).join(' '))
  } else console.log('no tight squad found')
  console.log('errors', errors.slice(0, 3))
  await b.close()
})()

// Dev-only (MASTER_PLAN 5.4): starts a match as each class and logs its numbers, the bot mix and the aura.
const { chromium } = require('playwright')
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  for (const cls of ['samurai', 'vanguard', 'shinobi', 'taisho']) {
    const p = await b.newPage({ viewport: { width: 844, height: 390 } })
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    await p.addInitScript(() => { localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' })) })
    await p.goto('http://127.0.0.1:47321/')
    await p.waitForFunction(() => window.__bastions)
    await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
    await p.click('#choices .choice[data-faction="earth"]')
    await p.click('.ebq-opt[data-key="mode:siege"]')
    await p.click('.ebq-opt[data-key="teams:ffa"]')
    await p.click(`.ebq-opt[data-key="class:${cls}"]`)
    await p.click('.ebq-start')
    await p.evaluate(() => window.__bastions.skipIntro())
    let aura = 0
    for (let k = 0; k < 12; k++) {
      aura += await p.evaluate(() => { for (let i = 0; i < 100; i++) window.__bastions.advanceSim(0.05); return window.__bastions.classes().inAura })
    }
    const c = await p.evaluate(() => ({ c: window.__bastions.classes(), trait: document.querySelector('#trait').textContent }))
    const pl = c.c.player
    console.log(cls, `hp ${pl.hp} speed ${pl.speed.toFixed(2)} dmg ${pl.damage.toFixed(1)} period ${pl.period.toFixed(2)} reach ${pl.reach.toFixed(2)}`, '| bots', JSON.stringify(c.c.bots), '| avg in aura', (aura / 12).toFixed(1), '|', c.summon, '|', c.trait, '| errors', errors.slice(0, 2))
    await p.close()
  }
  await b.close()
})()

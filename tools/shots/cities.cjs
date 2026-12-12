// usage: node tools/shots/cities.cjs <label> [quality]   (dev server on 47321; pictures in shots/)
// MASTER_PLAN 8.2: the four walled cities from the air, at the gate, and down the avenue.
const { chromium } = require('playwright')
const label = process.argv[2] || 'city'
const QUALITY = process.argv[3] || 'high'
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null
const BASE = { earth: [-104, -104], fire: [104, -104], air: [-104, 104], water: [104, 104] }
const R = 44
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } })
  const errors = []
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text().slice(0, 200)) })
  await p.addInitScript((Q) => { try { localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('eb_settings', JSON.stringify({ quality: Q })) } catch {} }, QUALITY)
  await p.goto('http://127.0.0.1:47321/')
  await p.waitForFunction(() => window.__bastions)
  await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
  await p.click(`#choices .choice[data-faction="earth"]`, { timeout: 180000 })
  await p.click('.ebq-start', { timeout: 180000 })
  await p.evaluate(() => window.__bastions.skipIntro())
  await p.clock.install()
  const frames = async (n) => { for (let i = 0; i < n; i++) await p.clock.runFor(1000 / 30) }
  const B = (f, a) => p.evaluate(f, a)
  await B(() => { for (const id of ['hud', 'touch']) { const e = document.getElementById(id); if (e) e.style.visibility = 'hidden' } })
  await p.addStyleTag({ content: 'button, #btn-help, .ebm-radar { visibility: hidden !important }' })
  for (const [id, [bx, bz]] of Object.entries(BASE)) {
    if (ONLY && !ONLY.includes(id)) continue
    const l = Math.hypot(bx, bz)
    const fx = -bx / l
    const fz = -bz / l
    const rx = fz
    const rz = -fx
    const at = (along, lat, y) => [bx + fx * along + rx * lat, y, bz + fz * along + rz * lat]
    const spots = {
      air: [at(R + 70, 30, 62), at(-6, 0, 2)],
      gate: [at(R + 24, 9, 5), at(R, 0, 7)],
      avenue: [at(R - 12, 2.5, 4.6), at(-20, 0, 9)],
      street: [at(0, 15, 3.4), at(0, 40, 5)],
      back: [at(-R - 40, -25, 40), at(0, 0, 4)],
    }
    await B(([x, z]) => window.__bastions.warp(x, z), [bx + fx * 30, bz + fz * 30])
    await frames(4)
    for (const [name, [from, to]] of Object.entries(spots)) {
      await B(([f, t]) => window.__bastions.pinCamera(f, t), [from, to])
      await frames(3)
      await p.screenshot({ path: `shots/${label}-${id}-${name}.png` })
    }
  }
  console.log(label, JSON.stringify(errors))
  await b.close()
})()

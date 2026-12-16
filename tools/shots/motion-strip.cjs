// Motion strips in the hand-lab (dev server): a captain from the side through a sequence, a frame every STEP s,
// laid out as a contact sheet so the motion can be judged frame by frame.
// usage: node motion-strip.cjs <run|stop|combo|cast|turn> ; env ELEMENT (fire), PORT, STEP (0.1), OUT
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const { sheet } = require('./look-sheet.cjs')
const PORT = process.env.PORT || 47321
const EL = process.env.ELEMENT || 'fire'
const SEQ = process.argv[2] || 'combo'
const STEP = +(process.env.STEP || 0.1)
const OUT = process.env.OUT || path.join(__dirname, 'shots', 'strips')
const TAG = process.env.TAG || ''
// the game's combo lunge per hit (combo.ts `lunge`, m), so the root travels as in a match
const LUNGE = { earth: [0.5, 0.3, 0.6, 0.4], fire: [0.7, 0.7, 1.2, 0.5], air: [0.5, 0.5, 1.0, 0.6], water: [0.5, 0.5, 0.6, 0.4] }
fs.mkdirSync(OUT, { recursive: true })

// each sequence: [seconds, state patch, drive?] segments; frames are taken through the whole sequence
const PLANS = {
  run: [[1.2, { speed: 0 }], [0.6, { speed: 2.5 }, 1], [0.8, { speed: 5.5 }, 1], [0.8, { speed: 7.6 }, 1]],
  stop: [[1.5, { speed: 5.5 }, 1], [0.0667, { speed: 2.6 }, 1], [1.4, { speed: 0 }]],
  combo: [[0.5, { speed: 0 }], [0.42, { comboStep: 0, comboDur: 0.42 }], [0.4, { comboStep: 1, comboDur: 0.4 }], [0.46, { comboStep: 2, comboDur: 0.46 }], [0.7, { comboStep: 3, comboDur: 0.7 }], [0.7, { comboStep: -1 }]],
  cast: [[0.8, { speed: 0 }], [1.2, { speed: 0, cast: 'Kata_Punch', castLead: 0.2 }], [0.6, { speed: 0 }]],
  hit: [[0.4, { speed: 0 }], [1.0, { hits: 1, hitSide: 'front' }], [1.0, { hits: 2, hitSide: 'left' }], [0.6, { hits: 3, hitSide: 'front', staggered: true }]],
  runcast: [[0.8, { speed: 5.5 }, 1], [1.1, { speed: 5.5, cast: 'Kata_Punch', castLead: 0.2 }, 1], [0.6, { speed: 5.5 }, 1]],
  land: [[0.5, { speed: 0 }], [0.5, { speed: 0, grounded: false, vy: -6 }], [1.2, { speed: 0, grounded: true, landed: true, landImpact: 0.66, landKind: 'soft', vy: 0 }]],
  runland: [[0.6, { speed: 5.5 }, 1], [0.45, { speed: 5.5, grounded: false, vy: -5 }, 1], [1.0, { speed: 5.5, grounded: true, landed: true, landImpact: 0.5, landKind: 'runout', vy: 0 }, 1]],
  turn: [[1.2, { speed: 5.5 }, 1], [1.2, { speed: 5.5 }, 1, 2.2], [0.6, { speed: 5.5 }, 1]],
}

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 420, height: 520 } })
  page.on('pageerror', (e) => console.log('pageerror', e.message))
  await page.goto(`http://127.0.0.1:${PORT}/tools/hand-lab/`)
  await page.waitForFunction(() => window.lab)
  await page.evaluate((el) => window.lab.load(el), EL)
  await page.waitForFunction(() => window.lab.ready)
  await page.evaluate(() => { window.lab.ground(0); window.lab.light('day'); window.lab.dt = 1 / 60; window.lab.step(1.5, { speed: 0, alive: true, grounded: true }) })
  const pics = []
  let t = 0
  let k = 0
  const plan = PLANS[SEQ]
  for (const [secs, patch, drive, turn] of plan) {
    let first = true
    if (SEQ === 'combo' && patch.comboStep >= 0) await page.evaluate((m) => window.lab.lunge(m), LUNGE[EL][patch.comboStep])
    for (let s = 0; s < secs - 1e-6; s += STEP) {
      const p = first ? patch : { ...patch, cast: '', landed: false, dodged: false }
      first = false
      await page.evaluate(([p, d, tr, st]) => {
        const lab = window.lab
        lab.drive.on = !!d
        lab.drive.turn = tr || 0
        lab.step(st, p)
        const r = lab.holder.children[0]
        const x = r.position.x, z = r.position.z
        // a side view that follows the captain
        lab.view([x + 4.2, 1.05, z + 0.6], [x, 0.9, z])
        lab.render()
      }, [p, drive, turn, STEP])
      const file = path.join(OUT, `${SEQ}${TAG}-${String(k).padStart(2, '0')}.jpg`)
      await page.screenshot({ path: file, type: 'jpeg', quality: 80 })
      pics.push({ name: `${t.toFixed(1)} s`, file })
      t += STEP
      k++
    }
  }
  const out = path.join(OUT, `${SEQ}-${EL}${TAG}-sheet.jpg`)
  await sheet(browser, pics.slice(0, 48), out, `${SEQ} (${EL}) ${TAG} every ${STEP} s`)
  console.log(out, pics.length)
  await browser.close()
})()

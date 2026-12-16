// Lifelike movement details (life-motion.ts) measured on a real captain in the hand-lab (dev server):
// the breath calm and winded (shoulder rise, breaths a minute, the hunch), the head's lead on a running
// turn; pictures of a calm and a winded stance from the side. ELEMENT (earth), PORT (47321), SHOTS=1.
const { chromium } = require('playwright')
const path = require('path')
const PORT = process.env.PORT || 47321
const EL = process.env.ELEMENT || 'earth'
const OUT = path.join(__dirname, 'shots')

;(async () => {
  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 640, height: 720 } })
  page.on('pageerror', (e) => console.log('pageerror', e.message))
  await page.goto(`http://127.0.0.1:${PORT}/tools/hand-lab/`)
  await page.waitForFunction(() => window.lab)
  await page.evaluate((el) => window.lab.load(el), EL)
  await page.waitForFunction(() => window.lab.ready)
  await page.evaluate(() => (window.lab.dt = 1 / 30))

  // shoulder rise and breaths a minute over `secs` of standing
  const breathe = (secs) =>
    page.evaluate((secs) => {
      const lab = window.lab
      const sh = lab.scene.getObjectByName('clavicle_l')
      const sp = lab.scene.getObjectByName('spine_03')
      const head = lab.scene.getObjectByName('Head')
      const ys = []
      const pitch = []
      const v = new (sh.position.constructor)()
      for (let t = 0; t < secs; t += 1 / 30) {
        lab.step(1 / 30, { speed: 0, grounded: true, alive: true })
        sh.getWorldPosition(v)
        ys.push(v.y)
        const s3 = sp.getWorldPosition(new v.constructor())
        const hd = head.getWorldPosition(new v.constructor())
        pitch.push(Math.atan2(hd.z - s3.z, hd.y - s3.y))
      }
      const lo = Math.min(...ys)
      const hi = Math.max(...ys)
      const mid = (lo + hi) / 2
      let peaks = 0
      for (let i = 1; i < ys.length; i++) if (ys[i - 1] < mid && ys[i] >= mid) peaks++
      return { riseMm: +((hi - lo) * 1000).toFixed(1), perMin: +((peaks / secs) * 60).toFixed(1), lean: +(pitch.reduce((a, b) => a + b, 0) / pitch.length * 57.3).toFixed(1) }
    }, secs)

  await page.evaluate(() => window.lab.step(3, { speed: 0 }))
  const calm = await breathe(12)
  console.log('calm   ', JSON.stringify(calm))
  await page.evaluate(() => {
    window.lab.drive.on = true
    window.lab.step(15, { speed: 7.6 })
    window.lab.drive.on = false
    window.lab.step(0.8, { speed: 0 })
  })
  const winded = await breathe(6)
  console.log('winded ', JSON.stringify(winded))
  if (process.env.SHOTS) {
    // side views 3 s after a 15 s sprint: with the winded layer, and the same moment with it switched off
    const shot = async (name) => {
      await page.evaluate(() => {
        const lab = window.lab
        const r = lab.holder.children[0]
        const p = r.position
        lab.view([p.x + 3.6 * Math.cos(r.rotation.y), 1.0, p.z - 3.6 * Math.sin(r.rotation.y)], [p.x, 0.95, p.z])
        lab.render()
      })
      await page.screenshot({ path: path.join(OUT, `life-${name}.png`) })
    }
    const sprintStop = (off) =>
      page.evaluate(async (off) => {
        const { LIFE } = await import('/src/game/life-motion.ts')
        if (!window.__life0) window.__life0 = JSON.parse(JSON.stringify(LIFE))
        Object.assign(LIFE.breath, window.__life0.breath, off ? { deeper: 0, hunch: 0, fastest: 1, moving: 0 } : {})
        const lab = window.lab
        lab.drive.on = true
        lab.step(15, { speed: 7.6 })
        lab.drive.on = false
        lab.step(3, { speed: 0 })
      }, off)
    await sprintStop(false)
    await shot('winded')
    await sprintStop(true)
    await shot('off')
    await page.evaluate(async () => {
      const { LIFE } = await import('/src/game/life-motion.ts')
      Object.assign(LIFE.breath, window.__life0.breath)
    })
  }

  // the head's lead: run at 5.5 m/s, straight, then turning 1.6 rad/s
  const lead = await page.evaluate(() => {
    const lab = window.lab
    const head = lab.scene.getObjectByName('Head')
    const r = lab.holder.children[0]
    const q = new (r.quaternion.constructor)()
    const yawOf = (o) => {
      o.getWorldQuaternion(q)
      const x = 2 * (q.x * q.z + q.w * q.y)
      const z = 1 - 2 * (q.x * q.x + q.y * q.y)
      return Math.atan2(x, z)
    }
    const rel = () => {
      const d = yawOf(head) - yawOf(r)
      return Math.atan2(Math.sin(d), Math.cos(d)) * 57.3
    }
    lab.drive.on = true
    lab.drive.turn = 0
    let straight = 0
    lab.step(2, { speed: 5.5 })
    for (let i = 0; i < 60; i++) { lab.step(1 / 30); straight += rel() / 60 }
    lab.drive.turn = 1.6
    lab.step(1)
    let turning = 0
    for (let i = 0; i < 60; i++) { lab.step(1 / 30); turning += rel() / 60 }
    lab.drive.on = false
    lab.drive.turn = 0
    return { straightDeg: +straight.toFixed(1), turningDeg: +turning.toFixed(1) }
  })
  console.log('lead   ', JSON.stringify(lead))
  await browser.close()
})()

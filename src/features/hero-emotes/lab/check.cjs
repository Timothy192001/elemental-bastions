// The emotes in the running game (`npm run dev` first, freshly started: an edit while it runs leaves the page with two
// copies of the plugin). PASS / FAIL.
//   PART=body  every emote of FACTION on the drawn hero: how deep hands and forearms are in the robe, the body or each
//              other (skinned vertices against the drawn triangles, by winding number), and where the boots are: on the
//              ground, but for the one a step lifts as they turn (ONLY=<id> for one; they can run side by side)
//   PART=hud   the wheel on each page size: nothing on anything else, all of it reachable, tap, slide and keys
// env: PORT (47321), FACTION (stone), OUT=<folder> (pictures), ONLY=844x390 (one size) or an emote's id, SIDE=1 (pictures from the side)
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const env = process.env
const faction = env.FACTION || 'stone'
let bad = 0
const say = (who, what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', who, what, more) }

async function city(browser, width, height, phone) {
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', reducedMotion: 'reduce', ...(phone ? { isMobile: true, hasTouch: true } : {}) })
  const page = await ctx.newPage()
  page.setDefaultTimeout(150000)
  page.errors = []
  page.on('pageerror', (e) => page.errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /switched off|could not be played/.test(m.text())) page.errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 900, essence: 200 } }))
    localStorage.setItem('elemental-bases-onboarding-v1', '{"over":true,"done":[]}')
  }, faction)
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(async () => { window.em = (await import('/src/features/hero-emotes/register.ts')).default })
  await page.evaluate(() => { window.__bastions.openCity(undefined, { quality: 'low', time: 'midday' }) })
  await page.waitForFunction(() => window.__bastions.cityInfo()?.ready && window.em.stage?.wheel, null, { polling: 100 })
  return page
}

/** In the page: how deep hands and forearms are in the rest of the body and in each other (m), and the boots. */
const probe = () => {
  const { hero } = window.em.stage
  hero.root.updateMatrixWorld(true)
  const V = hero.root.position.constructor
  const tris = { body: [], l: [], r: [] }
  const probes = { l: [], r: [] }
  const v = new V()
  hero.root.traverse((m) => {
    if (!m.isSkinnedMesh || !m.visible) return
    const { skinIndex: si, skinWeight: sw, position } = m.geometry.attributes
    const n = position.count
    const kind = m.skeleton.bones.map((b) => {
      const arm = /^(lowerarm|hand|thumb|index|middle|ring|pinky).*_([lr])$/.exec(b.name)
      if (arm) return arm[2]
      return /^(clavicle|upperarm|sleeve|cuff)/.test(b.name) ? 'x' : 'body'
    })
    const at = new Float32Array(n * 3)
    const of = new Array(n)
    const index = m.geometry.index
    const count = index ? index.count : n
    const seen = new Uint8Array(n)
    for (let c = 0; c < count; c++) {
      const i = index ? index.getX(c) : c
      if (seen[i]) continue
      seen[i] = 1
      m.getVertexPosition(i, v)
      v.applyMatrix4(m.matrixWorld).toArray(at, i * 3)
      let most = 0
      for (let k = 1; k < 4; k++) if (sw.getComponent(i, k) > sw.getComponent(i, most)) most = k
      of[i] = kind[si.getComponent(i, most)]
      if ((of[i] === 'l' || of[i] === 'r') && sw.getComponent(i, most) > 0.6) probes[of[i]].push(at[i * 3], at[i * 3 + 1], at[i * 3 + 2])
    }
    for (let c = 0; c + 2 < count; c += 3) {
      const t = [0, 1, 2].map((k) => (index ? index.getX(c + k) : c + k))
      const o = of[t[0]]
      if (o === 'x' || of[t[1]] !== o || of[t[2]] !== o) continue
      for (const i of t) tris[o].push(at[i * 3], at[i * 3 + 1], at[i * 3 + 2])
    }
  })
  const deep = (points, T) => {
    let worst = 0
    let inside = 0
    const want = 170
    const step = Math.max(1, Math.floor(points.length / 3 / want))
    for (let p = 0; p < points.length / 3; p += step) {
      const [x, y, z] = [points[p * 3], points[p * 3 + 1], points[p * 3 + 2]]
      let w = 0
      let near = 1e9
      // (nothing of a body is deeper inside it than this: whoever is farther from its skin is outside)
      for (let i = 0; i < T.length; i += 3) near = Math.min(near, (T[i] - x) ** 2 + (T[i + 1] - y) ** 2 + (T[i + 2] - z) ** 2)
      near = Math.sqrt(near)
      if (near > 0.14) continue
      for (let i = 0; i < T.length; i += 9) {
        const ax = T[i] - x, ay = T[i + 1] - y, az = T[i + 2] - z
        const bx = T[i + 3] - x, by = T[i + 4] - y, bz = T[i + 5] - z
        const cx = T[i + 6] - x, cy = T[i + 7] - y, cz = T[i + 8] - z
        const a = Math.sqrt(ax * ax + ay * ay + az * az), b = Math.sqrt(bx * bx + by * by + bz * bz), c = Math.sqrt(cx * cx + cy * cy + cz * cz)
        const det = ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)
        w += 2 * Math.atan2(det, a * b * c + (ax * bx + ay * by + az * bz) * c + (bx * cx + by * cy + bz * cz) * a + (cx * ax + cy * ay + cz * az) * b)
      }
      if (Math.abs(w) / (4 * Math.PI) > 0.5) {
        inside++
        worst = Math.max(worst, near)
      }
    }
    return [Math.round(worst * 1000), inside]
  }
  const T = Object.fromEntries(Object.entries(tris).map(([k, a]) => [k, new Float32Array(a)]))
  const post = window.__bastions.cityPosture()
  return { left: deep(probes.l, T.body), right: deep(probes.r, T.body), hands: [deep(probes.l, T.r), deep(probes.r, T.l)], sole: post.sole.map((s) => Math.round(s * 1000)) }
}

async function body(browser) {
  const page = await city(browser, 420, 560, false)
  const run = (s, draw = false) => page.evaluate(([s, d]) => window.__bastions.cityRun(s, d), [s, draw])
  await page.evaluate(() => { window.__bastions.cityHold(true); for (const e of document.querySelectorAll('.ebct-root > :not(canvas)')) e.style.visibility = 'hidden' })
  await run(1)
  const rest = await page.evaluate(probe)
  say(faction, 'at ease (what the city has without us)', true, JSON.stringify(rest))
  const play = async (id) => {
    await page.evaluate(async ([f, id]) => { const m = await import('/src/features/hero-emotes/emotes.ts'); window.em.stage.performer.play(m.emotesOf(f).find((e) => e.id === id)) }, [faction, id])
    for (let i = 0; i < 60 && !(await page.evaluate(() => window.em.stage.performer.clock.active)); i++) await run(1 / 30)
  }
  const list = await page.evaluate(async (f) => (await import('/src/features/hero-emotes/emotes.ts')).emotesOf(f).map((e) => [e.id, e.seconds, !!e.stay]), faction)
  for (const [id, seconds, stay] of list) {
    if (env.ONLY && env.ONLY !== id) continue
    await play(id)
    const shots = []
    const at = []
    const N = 8
    for (let i = 0; i < N; i++) {
      await run(((stay ? seconds + 0.6 : seconds) / N) * (i ? 1 : 0.6))
      at.push({ t: await page.evaluate(() => +window.em.stage.performer.clock.t.toFixed(2)), ...(await page.evaluate(probe)) })
      if (env.OUT) {
        for (const side of env.SIDE ? [0.3, 1.5] : [0.3]) {
          await page.evaluate((s) => {
            const r = window.em.stage.hero.root
            const a = r.rotation.y + s
            const { x, y, z } = r.position
            window.__bastions.cityView([x + Math.sin(a) * 1.9, y + 1.45, z + Math.cos(a) * 1.9], [x, y + 1, z])
          }, side)
          await run(1 / 30, true)
          shots.push((await page.screenshot({ type: 'jpeg', quality: 85 })).toString('base64'))
        }
      }
    }
    const worst = (f) => Math.max(...at.map(f))
    say(faction, `${id}: arms clear of the body`, worst((a) => Math.max(a.left[0], a.right[0])) <= Math.max(12, rest.left[0], rest.right[0]), at.map((a) => `${a.t}s ${a.left} ${a.right}`).join(' | '))
    say(faction, `${id}: hands touch and no more`, worst((a) => Math.max(a.hands[0][0], a.hands[1][0])) <= 12, at.map((a) => `${a.hands[0]} ${a.hands[1]}`).join(' | '))
    say(faction, `${id}: boots on the ground`, at.every((a) => Math.min(...a.sole) > -8 && (stay || (Math.min(...a.sole) < 12 && Math.max(...a.sole) < 70))), at.map((a) => a.sole).join(' | '))
    if (stay) await page.evaluate(() => window.em.stage.performer.stop())
    await run(2.6)
    say(faction, `${id}: at ease again`, !(await page.evaluate(() => window.em.stage.performer.playing)) && Math.max(...(await page.evaluate(probe)).sole) < 12)
    // let go half way, as by a step
    await play(id)
    await run(seconds * 0.45)
    await page.evaluate(() => window.em.stage.performer.clock.step(1e-3, true))
    const cut = []
    for (let i = 0; i < 4; i++) {
      await run(1 / 15)
      cut.push(await page.evaluate(probe))
    }
    say(faction, `${id}: clear when it is broken off`, cut.every((a) => Math.max(a.left[0], a.right[0], a.hands[0][0], a.hands[1][0]) <= 14), cut.map((a) => `${a.left} ${a.right}`).join(' | '))
    await run(0.5)
    if (env.OUT) {
      fs.mkdirSync(env.OUT, { recursive: true })
      const sheet = await page.context().newPage()
      await sheet.setViewportSize({ width: 1120, height: Math.ceil(shots.length / 8) * 188 })
      await sheet.setContent(`<body style="margin:0;display:flex;flex-wrap:wrap">${shots.map((s, i) => `<img width=140 height=187 style="order:${env.SIDE ? (i % 2) * 100 + i : i}" src="data:image/jpeg;base64,${s}">`).join('')}`)
      await sheet.screenshot({ path: path.join(env.OUT, `${faction}-${id}.jpg`), type: 'jpeg', quality: 88 })
      await sheet.close()
    }
  }
  say(faction, 'no errors', !page.errors.length, [...new Set(page.errors)].join('\n'))
}

/** Everything of the page that shows and can be read or pressed, against everything else of it. */
const overlaps = () => {
  const q = '.ebct-top button,.ebcs-open,.ebcs-near,.ebdt-near,.ebcu-open,.ebcx-strip,.ebcx-whole,.ebcx-disc,.ebnv-goal,.ebgd-hint,.ebwk-prompt,.ebct-hint:not(.gone),.ebtt-card,.ebcs-say,.ebfm-say,.ebs4-note,.ebem-open,.ebem-ring button,.ebct-builder,.ebcu-panel'
  const all = [...document.querySelectorAll(q)].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).opacity > 0.05)
  const box = (e) => e.getBoundingClientRect()
  const label = (e) => `${e.className || e.dataset.do || e.dataset.emote} ${['x', 'y', 'right', 'bottom'].map((k) => Math.round(box(e)[k]))}`
  const mine = (e) => !!e.closest('.ebem-open,.ebem-ring')
  const others = []
  const out = all.filter((e) => mine(e)).filter((e) => box(e).x < 0 || box(e).y < 0 || box(e).right > innerWidth + 0.5 || box(e).bottom > innerHeight + 0.5).map((e) => `off the page: ${label(e)}`)
  all.forEach((a, i) => all.slice(i + 1).forEach((b) => {
    const [p, r] = [box(a), box(b)]
    if (p.x < r.right - 0.5 && r.x < p.right - 0.5 && p.y < r.bottom - 0.5 && r.y < p.bottom - 0.5) (mine(a) || mine(b) ? out : others).push(`${label(a)} x ${label(b)}`)
  }))
  for (const e of all.filter(mine)) {
    const p = box(e)
    if (p.width < 44 || p.height < 44) out.push(`small: ${label(e)}`)
    if (!e.contains(document.elementFromPoint(p.x + p.width / 2, p.y + p.height / 2))) out.push(`covered: ${label(e)}`)
  }
  return { out, others, own: all.filter(mine).length, all: all.length }
}

async function hud(browser, width, height) {
  const phone = Math.min(width, height) < 500
  const name = `${width}x${height}`
  const page = await city(browser, width, height, phone)
  await page.waitForTimeout(900)
  const known = new Set()
  const clean = async (state, own) => {
    await page.waitForTimeout(250)
    const o = await page.evaluate(overlaps)
    say(name, `${state}: no overlap`, !o.out.length && o.own === own, o.out.join('; ') || `${o.own} of ours, ${o.all} in all`)
    for (const x of o.others) if (!known.has(x)) known.add(x), console.log('NOTE', name, 'not ours:', x)
    if (env.OUT) {
      fs.mkdirSync(env.OUT, { recursive: true })
      await page.screenshot({ path: path.join(env.OUT, `${name}-${state.replace(/\W+/g, '-')}.jpg`), type: 'jpeg', quality: 85 })
    }
  }
  const press = (sel) => (phone ? page.tap(sel) : page.click(sel))
  const playing = () => page.evaluate(() => window.em.stage?.performer.playing?.id ?? null)
  const still = () => page.waitForFunction(() => !window.em.stage.performer.playing, null, { polling: 50 })
  await clean('walk', 1)
  await press('.ebem-open')
  await clean('wheel', 6)
  await press('[data-emote="salute"]')
  say(name, 'a tap plays it', (await playing()) === 'salute')
  await clean('playing', 1)
  await still()
  // press, slide, let go
  const b = await page.locator('.ebem-open').boundingBox()
  await page.mouse.move(b.x + 26, b.y + 26)
  await page.mouse.down()
  await page.mouse.move(b.x + 26, b.y - 40, { steps: 3 })
  await page.mouse.up()
  say(name, 'a slide up plays the first', (await playing()) === 'bow' && !(await page.evaluate(() => window.em.stage.wheel.open)))
  await still()
  // keys: the city must not leave, nor the menu underneath hear of it
  await page.keyboard.press('r')
  await page.keyboard.press('Escape')
  say(name, 'Escape shuts the wheel, not the city', await page.evaluate(() => !!window.__bastions.cityInfo() && !window.em.stage.wheel.open))
  await page.keyboard.press('r')
  await page.keyboard.press('3')
  say(name, 'R and 3: seated', (await playing()) === 'meditate')
  await page.waitForTimeout(1500)
  await page.keyboard.down('w')
  await page.waitForFunction(() => !window.em.stage.performer.clock.active, null, { polling: 50, timeout: 20000 }).catch(() => {})
  say(name, 'walking off ends it', (await playing()) === null)
  await page.keyboard.up('w')
  // every door's prompt, with whatever else shows there
  await page.evaluate(() => window.__bastions.cityHold(true))
  for (const [label, x, z] of (await page.evaluate(() => window.__bastions.cityPoints())).slice(0, 12)) {
    await page.evaluate(([x, z]) => { window.__bastions.cityWarp(x, z, 0); window.__bastions.cityRun(0.2) }, [x, z])
    await clean(`at ${label}`, 1)
  }
  await page.evaluate(() => window.__bastions.cityHold(false))
  // the raid and the end of the walk
  await page.evaluate(() => window.__bastions.cityDefend(true))
  await page.waitForTimeout(300)
  say(name, 'not in the raid', await page.evaluate(() => !document.querySelector('.ebem-open').getClientRects().length))
  await page.evaluate(() => window.__bastions.closeCity())
  await page.waitForTimeout(300)
  say(name, 'gone with the city', await page.evaluate(() => !window.em.stage && !document.querySelector('[class*="ebem-"],#ebem-css')))
  say(name, 'no errors', !page.errors.length, [...new Set(page.errors)].join('\n'))
}

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const jobs = []
  if (env.PART !== 'hud') jobs.push([() => body(browser), faction])
  if (env.PART !== 'body') for (const [w, h] of [[844, 390], [390, 844], [1280, 800]]) if (!/x/.test(env.ONLY || '') || env.ONLY === `${w}x${h}`) jobs.push([() => hud(browser, w, h), `${w}x${h}`])
  for (const [job, name] of jobs) await job().catch((e) => say(name, 'the run', false, e.message.slice(0, 500)))
  await browser.close()
  process.exit(bad ? 1 : 0)
})()

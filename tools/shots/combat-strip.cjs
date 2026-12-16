// Combat depth (Steps 10, 17, 22, 29, 33, 38): a frame strip of a combat moment for the phase checks. Starts a match
// (built game in dist/), clears the field, plays a named scene with the combat lab hooks and grabs 6 frames, then
// joins them into one JPEG (python3 + PIL) in docs/combat/<name>.jpg (kept under 400 KB).
// usage: node tools/shots/combat-strip.cjs <scene>   scenes: b-parry, c-juggle, d-reactions
// env: PORT (default 47432), PHONE=1, QUALITY (medium)
const { startMatch } = require('./combat-common.cjs')
const { execFileSync } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')

// each scene: element, foe and a list of [label, function in the page that steps the game to that moment]
const SCENES = {
  // Phase B: three perfect parries on a dummy that swings every 2 s break its balance; the broken pose and mark
  'b-parry': {
    element: 'earth',
    foe: 'fire',
    setup: (foe) => {
      const h = window.__bastions
      h.combatLog(true)
      h.spawnDummy(foe, 'attack2s', 2.2, 2000)
      const land = (n) => 1 + n * 2 + 0.18
      for (let n = 0; n < 3; n++) h.press('block', land(n) - 0.03, 0.25)
    },
    frames: [
      ['the blow coming', () => window.__bastions.advanceSim(1.1)],
      ['perfect parry', () => window.__bastions.advanceSim(0.1)],
      ['second perfect parry', () => window.__bastions.advanceSim(2.0)],
      ['third: balance breaks', () => window.__bastions.advanceSim(2.02)],
      ['broken (mark)', () => window.__bastions.advanceSim(0.5)],
      ['punish', () => { window.__bastions.press('light', 0.0); window.__bastions.advanceSim(0.45) }],
    ],
  },
  // Phase C: a light, the Rising ender launches the foe, the player jumps after it (the juggle), the Element Drop's
  // grab and spin, the slam, the knockdown
  'c-juggle': {
    element: 'earth',
    foe: 'fire',
    setup: (foe) => {
      const h = window.__bastions
      h.combatLog(true)
      h.spawnDummy(foe, 'stand', 1.6, 3000, 'samurai')
      h.press('light', 0.05)
      h.press('heavy', 0.42, 0.05)
      h.press('jump', 1.02, 0.05)
      h.press('heavy', 1.25, 0.05)
    },
    frames: [
      ['light', () => window.__bastions.advanceSim(0.4)],
      ['Rising ender: launch', () => window.__bastions.advanceSim(0.62)],
      ['jump after it', () => window.__bastions.advanceSim(0.2)],
      ['Element Drop: grab, spin', () => window.__bastions.advanceSim(0.3)],
      ['the slam', () => window.__bastions.advanceSim(0.36)],
      ['knockdown', () => window.__bastions.advanceSim(0.45)],
    ],
  },
  // Phase D: six reactions on one dummy. labStrike stands in for an ally of each element: the first strike puts the
  // aura on, 1.1 s later (past the reaction cooldown) the second sets the reaction off; each frame is 0.25 s after it
  // Phase E: an Ultimate per element (run with ELEMENT=fire / water / earth / air; `e-ultimates` joins the four rows):
  // the flash, then five moments of the cinematic on a captain dummy and two soldiers
  'e-ult': {
    element: process.env.ELEMENT || 'fire',
    foe: (process.env.ELEMENT || 'fire') === 'water' ? 'fire' : 'water',
    setup: (foe) => {
      const h = window.__bastions
      h.combatLog(true)
      h.spawnDummy(foe, 'stand', 3.2, 3000, 'samurai')
      h.labSurge(300)
      h.press('surge', 0.05, 0.1)
    },
    frames: [
      ['flash', () => window.__bastions.advanceSim(0.2)],
      ['cinematic 1', () => window.__bastions.advanceSim(0.35)],
      ['cinematic 2', () => window.__bastions.advanceSim(0.35)],
      ['cinematic 3', () => window.__bastions.advanceSim(0.35)],
      ['the blow', () => window.__bastions.advanceSim(0.35)],
      ['after', () => window.__bastions.advanceSim(0.5)],
    ],
  },
  // Step 28: an element's Ending Strike (ELEMENT env; `e-endings` joins the four rows): on a Broken captain dummy
  // (35%, kneels) and then on a Broken soldier (it leaves as ash / mist / stone / wind)
  'e-end': {
    element: process.env.ELEMENT || 'fire',
    foe: (process.env.ELEMENT || 'fire') === 'water' ? 'fire' : 'water',
    setup: (foe) => {
      const h = window.__bastions
      h.combatLog(true)
      window.__foeEl = foe
      window.__dummy = h.spawnDummy(foe, 'stand', 2.2, 3000, 'samurai').id
      h.labBreak(window.__dummy)
      h.advanceSim(0.1)
      h.press('light', 0.02, 0.1)
    },
    frames: [
      ['captain: wind-up', () => window.__bastions.advanceSim(0.3)],
      ['captain: the blow', () => window.__bastions.advanceSim(0.28)],
      ['captain: after', () => window.__bastions.advanceSim(0.5)],
      ['soldier: wind-up', () => { const h = window.__bastions; h.advanceSim(1.2); const pl = h.snapshot().player; h.warpFoe(pl.x + 3.5, pl.z + 1); const s = h.labSoldier(window.__foeEl, 2.2); h.labBreak(s.id); h.advanceSim(0.1); h.press('light', 0.02, 0.1); h.advanceSim(0.3) }],
      ['soldier: the blow', () => window.__bastions.advanceSim(0.3)],
      ['soldier: leaving', () => window.__bastions.advanceSim(0.35)],
    ],
  },
  // Tim 13 Dec: an Element Shot into a dummy holding block glances off the guard and shrinks away (deflect.ts)
  'e-glance': {
    element: 'fire',
    foe: 'water',
    setup: (foe) => {
      const h = window.__bastions
      h.combatLog(true)
      window.__dummy = h.spawnDummy(foe, 'block', 7, 5000, 'samurai').id
      h.advanceSim(0.6)
      const d = h.unit(window.__dummy)
      // a side view of the lane between the player and the dummy
      h.pinCamera([d.x + 6.5, 2.4, d.z - 3.5], [d.x - 0.5, 1.2, d.z - 2.5])
      // the attack button's Blast, charged a little: hold, then let go
      h.hold({ yaw: 0, ability: true }); h.act('art'); h.advanceSim(0.35)
      h.hold({ yaw: 0 }); h.advanceSim(1 / 30)
    },
    frames: [
      ['shot away', () => window.__bastions.advanceSim(0.06)],
      ['meets the guard', () => window.__bastions.advanceSim(0.1)],
      ['glancing off', () => window.__bastions.advanceSim(0.1)],
      ['sliding away', () => window.__bastions.advanceSim(0.12)],
      ['shrinking', () => window.__bastions.advanceSim(0.15)],
      ['gone', () => window.__bastions.advanceSim(0.3)],
    ],
  },
  'd-reactions': {
    element: 'earth',
    foe: 'water',
    setup: (foe) => {
      const h = window.__bastions
      h.combatLog(true)
      window.__dummy = h.spawnDummy(foe, 'stand', 2.6, 5000, 'samurai').id
    },
    frames: [
      ['STEAM (water, then fire)', () => { const h = window.__bastions, d = window.__dummy; h.labStrike(d, 'water', false, 1); h.advanceSim(1.1); h.labStrike(d, 'fire', false, 10); h.advanceSim(0.25) }],
      ['QUENCH (fire, then water)', () => { const h = window.__bastions, d = window.__dummy; h.advanceSim(1.1); h.labStrike(d, 'fire', false, 1); h.advanceSim(1.1); h.labStrike(d, 'water', false, 10); h.advanceSim(0.25) }],
      ['MAGMA (fire, then earth)', () => { const h = window.__bastions, d = window.__dummy; h.advanceSim(1.1); h.labStrike(d, 'fire', false, 1); h.advanceSim(1.1); h.labStrike(d, 'earth', false, 10); h.advanceSim(0.35) }],
      ['SWIRL (fire, then air)', () => { const h = window.__bastions, d = window.__dummy; h.advanceSim(3.2); h.labStrike(d, 'fire', false, 1); h.advanceSim(1.1); h.labStrike(d, 'air', false, 10); h.advanceSim(0.25) }],
      ['FREEZE (water, then ice)', () => { const h = window.__bastions, d = window.__dummy; h.advanceSim(1.1); h.labStrike(d, 'water', false, 1); h.advanceSim(1.1); h.labStrike(d, 'water', true, 10); h.advanceSim(0.2) }],
      ['SHATTER (earth on frozen)', () => { const h = window.__bastions, d = window.__dummy; h.labStrike(d, 'earth', false, 20); h.advanceSim(0.25) }],
    ],
  },
}

;(async () => {
  const name = process.argv[2] || 'b-parry'
  const sc = SCENES[name]
  if (!sc) throw new Error('no scene ' + name)
  const run = await startMatch({ element: sc.element, quality: process.env.QUALITY || 'medium', port: Number(process.env.PORT) || 47432 })
  const { B, page } = run
  await B(() => { const h = window.__bastions; h.labQuiet(); h.warp(0, -34); h.hold({ yaw: 0 }); h.advanceSim(0.5) })
  await B(sc.setup, sc.foe)
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'strip-'))
  const files = []
  const notes = []
  for (let i = 0; i < sc.frames.length; i++) {
    const [label, fn] = sc.frames[i]
    await B(fn)
    const info = await B(() => { const h = window.__bastions; h.frameCost(1, false); const ci = h.combatInfo(); return { t: ci.t, g: ci.glances, last: h.fightInfo().last.slice(-2).map((e) => e.kind + (e.note ? ' ' + e.note : '')) } })
    const f = path.join(dir, `${i}.jpg`)
    await page.screenshot({ path: f, type: 'jpeg', quality: 80 })
    files.push(f)
    notes.push(`${i + 1}. ${label} (t ${info.t}s; ${info.last.join(', ')}; glances ${JSON.stringify(info.g)})`)
  }
  const out = process.env.OUT || path.join(__dirname, '../../docs/combat', `${name}.jpg`)
  const py = `
import sys
from PIL import Image, ImageDraw
files = sys.argv[2:]
labels = sys.argv[1].split('|')
ims = [Image.open(f).convert('RGB') for f in files]
w = 560
ims = [im.resize((w, int(im.height * w / im.width))) for im in ims]
h = ims[0].height
sheet = Image.new('RGB', (w * 3, h * 2), (0, 0, 0))
d = ImageDraw.Draw(sheet)
for i, im in enumerate(ims):
    x, y = (i % 3) * w, (i // 3) * h
    sheet.paste(im, (x, y))
    d.rectangle([x, y, x + w, y + 18], fill=(0, 0, 0))
    d.text((x + 6, y + 3), labels[i], fill=(255, 230, 160))
q = 82
while True:
    sheet.save('${out}', quality=q)
    import os
    if os.path.getsize('${out}') < 400 * 1024 or q < 40: break
    q -= 8
`
  execFileSync('python3', ['-c', py, notes.join('|'), ...files])
  console.log(JSON.stringify({ out, bytes: fs.statSync(out).size, notes, errors: run.errors }))
  await run.close()
  process.exit(run.errors.length ? 1 : 0)
})()

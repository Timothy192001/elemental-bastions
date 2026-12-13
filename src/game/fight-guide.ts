/**
 * Combat depth Step 37, pure: the "Fighting" chapter of How to play.
 * One line per thing to learn, worded for the device in hand (simple phone
 * buttons, full phone buttons, keyboard, controller), each with a Dojo
 * try-it prompt (Play → Duel → Dojo). Plain words, original names only.
 */

export type GuideDevice = 'simple' | 'touch' | 'keys' | 'pad'

export type GuideLine = { label: string; text: string; tryIt: string }

/** the buttons each device uses for each fighting action */
export const GUIDE_KEYS: Record<GuideDevice, Record<'light' | 'heavy' | 'block' | 'dodge' | 'surge' | 'jump', string>> = {
  simple: { light: 'tap Punch', heavy: 'swipe up on Punch', block: 'hold the round Block button (or swipe down on Jump and hold)', dodge: 'swipe Jump left or right', surge: 'the round Surge button', jump: 'Jump' },
  touch: { light: 'tap Punch', heavy: 'the Heavy button', block: 'hold Block', dodge: 'Dodge', surge: 'the round Surge button', jump: 'Jump' },
  keys: { light: 'J or click', heavy: 'L or U', block: 'hold K', dodge: 'C', surge: 'V', jump: 'Space' },
  pad: { light: 'X', heavy: 'RT', block: 'hold LT', dodge: 'B', surge: 'LB and RB together', jump: 'A' },
}

/** the Fighting chapter, in teaching order */
export function fightGuide(device: GuideDevice): GuideLine[] {
  const k = GUIDE_KEYS[device]
  return [
    { label: 'Light:', text: `${k.light} for quick hits; up to four chain into a combo.`, tryIt: 'Dojo: dummy on Stand, land four in a row.' },
    { label: 'Heavy:', text: `${k.heavy} for a slow, hard blow that shrugs off light hits. Hold it to charge (two stages). After 1-3 lights it becomes an ender: Rising (launches), Breaker (smashes guard) or your element's own.`, tryIt: 'Dojo: two lights, then Heavy.' },
    { label: 'Block:', text: `${cap(k.block)} to block from the front. A block still costs Balance. Auto block (Settings, Controls; on for phones) blocks for you while you are not attacking.`, tryIt: 'Dojo: dummy on Attacks, block every swing.' },
    { label: 'Parry:', text: `Start the block just before a hit lands to parry: no damage and the attacker loses Balance. Very late on the timing is a Perfect parry: a short slow-down and a free counter.`, tryIt: 'Dojo: dummy on Attacks; the read-out says early, late or perfect.' },
    { label: 'Dodge:', text: `${k.dodge} to sidestep; hold to roll. Dodge right as a blow arrives for a Perfect dodge: time slows and your next hit counters.`, tryIt: 'Dojo: dummy on Attacks, dodge through the swing.' },
    { label: 'Shed Step:', text: `Caught in a string of hits? ${cap(k.dodge)} while hurt spends a pip (three, they refill) to leave a husk behind and blink clear.`, tryIt: 'Dojo: dummy on Fights, Shed Step out of its combo.' },
    { label: 'Balance:', text: `The thin bar under health. Blocks, parries and heavies wear it down. Empty means Broken: a red diamond shows, and ${k.light} on it starts an Ending Strike.`, tryIt: 'Dojo: break the dummy with heavies, then finish it.' },
    { label: 'Surge:', text: `Fighting fills three segments. ${cap(k.surge)}: one segment for a Surge Strike, three for your Ultimate. Hold it with three for Awakening; hold it at low health for Last Breath.`, tryIt: 'Dojo: land hits until a segment fills, then Surge.' },
    { label: 'Elements:', text: 'Element hits leave a coloured ring (Scorched, Soaked, Chilled, Dusted). Hit it with another element for a reaction such as STEAM or FREEZE. Water beats Fire, Fire beats Air, Air beats Earth, Earth beats Water.', tryIt: 'Dojo: soak the dummy, then hit it with fire.' },
    { label: 'Perils:', text: `A red ring under a foe: a peril, no blocking. Thrust: dodge sideways (or into it to counter). Sweep: ${k.jump}, then jump on his head. Grab: jump or sidestep. Storm: jump in to throw it back.`, tryIt: 'Dojo: dummy on Perils.' },
    { label: 'Tells:', text: "A star glints on a foe just before he strikes: his element's colour for a light, white for a heavy, gold for a blow that cannot be blocked. A flicker that dies is a fake.", tryIt: 'Dojo: dummy on Attacks, watch the glint.' },
    { label: 'Challenge:', text: `Near a captain with nobody else close, ${device === 'pad' ? 'hold LT' : device === 'keys' ? 'hold K' : 'tap Challenge'} without moving to call a standoff: hold ${k.light} and let go the moment he moves. First clean strike wins a big cut of his health.`, tryIt: 'Duel: turn Standoff on.' },
  ]
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

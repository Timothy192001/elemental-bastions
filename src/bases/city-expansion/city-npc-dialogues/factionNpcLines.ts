// What the people at the four walk-up stations say (pure data): a greeting, a tip or a word before a siege, each one
// short line. All of it was written for Elemental Bastions. The tips state rules of the game: a rule that changes
// changes its line too (where each stands: README.md).
import type { FactionId } from '../../core/index.ts'

export type StationId = 'blacksmith' | 'marketplace' | 'training' | 'war-gate'
export const STATION_IDS: readonly StationId[] = ['blacksmith', 'marketplace', 'training', 'war-gate']

/** greet: a hello. tip: something worth knowing. siege: only while a siege is on its way. */
export type LineKind = 'greet' | 'tip' | 'siege'
export const LINE_KINDS: readonly LineKind[] = ['greet', 'tip', 'siege']

/** The longest line (characters): one glance, and at most two rows on the narrowest phone. */
export const LINE_MOST = 60

export interface StationVoice {
  /** who speaks, as written on the callout */
  name: string
  lines: Readonly<Record<LineKind, readonly string[]>>
}

const voice = (name: string, greet: readonly string[], tip: readonly string[], siege: readonly string[]): StationVoice => ({ name, lines: { greet, tip, siege } })

export const NPC_VOICES: Readonly<Record<FactionId, Readonly<Record<StationId, StationVoice>>>> = {
  // Stone: few words, heavy ones.
  stone: {
    blacksmith: voice(
      'Smith Hob Slatehand',
      ['Slow hammer, sure edge. Come in.', 'Mind the anvil. It was here first.', 'Good steel is like bedrock. It waits.'],
      ['Ward designs lean a piece toward Defense.', 'What I forge, you wear. No fitting needed.', 'Raise my forge, and finer tiers open up.'],
      ['Siege coming. Check your plate before the gate.', 'Last heat before the horns. What do you need?'],
    ),
    marketplace: voice(
      'Trader Marl Fennick',
      ['Fair weight, fair price, firm handshake.', 'Welcome to Slatehold. Dust is free.', 'Look all you like. Stone does not hurry.'],
      ['Your Citadel Vault caps the gold you can hold.', 'Guards cost gold alone. Callers want essence too.', 'Arena matches pay gold, even the ones you lose.'],
      ['Shutters down soon. Spend while it is quiet.', 'Keep your gold close. Horns by the ridge.'],
    ),
    training: voice(
      'Drillmaster Dorrit Flint',
      ['Feet first. Fists follow.', 'Stand like a hill, hero.', 'Again. The dummy is still standing.'],
      ['Five blows make a chain. The fifth lands hardest.', 'Raise your guard late, and it is a parry.', 'A Cragguard takes one place. A Faultcaller, two.'],
      ['No new tricks today. Do the old ones well.', 'Warm up now. The wall will not wait.'],
    ),
    'war-gate': voice(
      'Captain Tor Hillguard',
      ['The gate holds. So do we.', 'All quiet past the ditch, hero.', 'Forty winters, and no one through. Not one.'],
      ['Lockdown bars the gate and lets turrets work.', 'Walk out of a siege, and it counts as lost.', 'No squad, no attack. See the yard first.'],
      ['Dust on the road. Choose your stance, hero.', 'They are coming. Is your squad at full strength?'],
    ),
  },
  // Tide: calm, a little dry, everything moves.
  tide: {
    blacksmith: voice(
      'Smith Sela Rimewright',
      ['Hot iron, cold water. Watch the steam.', 'Come in from the spray, hero.', 'Every blade remembers its first quench.'],
      ['Heart designs lean a piece toward Health.', 'Changing a design costs far less than a new tier.', 'What I forge, you wear from that moment.'],
      ['The tide is turning. Is your coat laced?', 'One more quench before the horns. Be quick.'],
    ),
    marketplace: voice(
      'Trader Ondrel Shoal',
      ['Fresh in on the morning water.', 'Drift in, look round, drift out.', 'Rillmarch prices: clear as the canal.'],
      ['A full vault spills. Spend before you win more.', 'A bigger Citadel Vault holds more essence.', 'A won siege pays both gold and essence.'],
      ['Boats are leaving early. That is never good.', 'Buy now, hero. The canal gates are closing.'],
    ),
    training: voice(
      'Drillmaster Maren Eddy',
      ['Loose shoulders. Water never clenches.', 'There you are. Find your rhythm.', 'Flow first, force after.'],
      ['Finish the chain. The fifth blow is the wave.', 'Jump, jump again, then flip clear of trouble.', 'Orders keep training while you are away.'],
      ['Breathe. Then hit them like high water.', 'One clean chain now, and you are ready.'],
    ),
    'war-gate': voice(
      'Captain Isk Breakwater',
      ['Calm water today. I do not trust it.', 'Gate is sound, hero. Ice and all.', 'Nothing out there but fog and gulls.'],
      ['Sally spares the walls, but not the fighters.', 'Lockdown puts your squad up on the wall.', 'A half squad may attack. A full one should.'],
      ['Sails in the fog. Pick your stance.', 'They come with the tide. Squad ready, hero?'],
    ),
  },
  // Flame: loud, warm, in a hurry.
  flame: {
    blacksmith: voice(
      'Smith Varka Cinderhand',
      ['Ha! Closer. The heat will not bite.', 'You bring the arm, I bring the edge.', 'Smell that? That is progress.'],
      ['Edge designs lean a piece toward Power.', 'Feed my forge a level. It pays you in tiers.', 'Arm your front rank too, not just yourself.'],
      ['Siege on the way! What is not sharp yet?', 'Forge is roaring. Grab your edge and go!'],
    ),
    marketplace: voice(
      'Trader Pell Ashby',
      ['Hot deals! Mind your sleeves.', 'Step up, step up, before it cools!', 'Cinderlock wares: singed, never burnt.'],
      ['Gold sitting in a full vault wins nothing.', 'Win sieges. That is where the big purses are.', 'Cancelled orders at the yard are paid back whole.'],
      ['Quick, before the horns! What will it be?', 'Everything must go. Mostly me.'],
    ),
    training: voice(
      'Drillmaster Rhoz Kindle',
      ['There is my spark! Show me five.', 'Sweat now, shine later!', 'Too quiet in here. Hit something!'],
      ['Do not stop at four. The fifth blow finishes!', 'Guard late, parry, then make them sorry.', 'Six orders fit the queue. Keep it full!'],
      ['Feel that? Nerves. Burn them as fuel!', 'One last chain, then to the gate. Go!'],
    ),
    'war-gate': voice(
      'Captain Edda Brandmarch',
      ['Braziers lit, blades out. Good day, hero.', 'Say the word, and we march.', 'Bored guards, hero. Find us a fight.'],
      ['Forward Sally: meet them outside, save the walls.', 'Attack needs a squad. The yard has fire to spare.', 'Quit a siege, and it goes down as a loss.'],
      ['Torches on the ridge! Sally or lockdown?', 'They want our coals. Squad to the gate!'],
    ),
  },
  // Gale: light, quick, half a joke.
  gale: {
    blacksmith: voice(
      'Smith Wren Thistledown',
      ['Light as a feather, sharp as a north wind.', 'Hold the door. No, hold it. Thank you.', 'If it feels heavy, I did it wrong.'],
      ['Stride designs lean a piece toward Agility.', 'New tiers open as the forge gains levels.', 'Even designs keep a piece just as it was drawn.'],
      ['The chimes changed. Take your best piece.', 'Wind smells of iron. And it is not mine.'],
    ),
    marketplace: voice(
      'Trader Tamsin Lark',
      ['Blown in, are you? So was the stock.', 'Catch a bargain before it flies off.', 'Kitemoor goods: hold on to them.'],
      ['Upgrade the Citadel Vault to hold more gold.', 'Gold trains guards. Save essence for callers.', 'Short on gold? The Arena pays, win or lose.'],
      ['Tying down the awnings. Need anything first?', 'Storm of boots coming, hero. Shop fast.'],
    ),
    training: voice(
      'Drillmaster Corin Reed',
      ['Heels up. You are not a tree.', 'Ah, a fresh breeze. Show me your form.', 'Be where the blow is not.'],
      ['Jump three times. The third is a flip.', 'Four blows open them up. The fifth lifts off.', 'Driftguards train fast. Line up a few.'],
      ['Stay light, stay moving, stay standing.', 'Shake out your arms. It is nearly time.'],
    ),
    'war-gate': voice(
      'Captain Halden Highreed',
      ['You can see tomorrow from up here.', 'Banners are lazy today. All is well.', 'Hold your hat past this gate, hero.'],
      ['Sally if your squad is strong. Lockdown if not.', 'Raise the walls first, then turrets can follow.', 'A siege you leave is a siege you lose.'],
      ['The banners turned. They are on the slope.', 'Kites are down, foes are up. Your stance, hero?'],
    ),
  },
}

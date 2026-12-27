# non-spam-elemental-combat

Fights that reward timing instead of a hammered button. In every match the player fights in (duel, depth, trial, trial2, siege,
conquest, stand, assault), with the buttons there are: no new one, and nothing on the page.

| What the player does | What happens |
| --- | --- |
| Punch in time with each blow as it lands | the **flow** climbs 1, 2, 3; the third blow does a quarter more, holds the world for a moment and gives 9 stamina back |
| Punch before the blow is out, or several times for one | the hands get **hot**: up to 36% slower and half as strong, and never a third step; they cool in about two seconds |
| the same button for ever, in time or not | from the seventh strike in a row each does 8% less, down to 68%; a move, a charged strike or a parry makes it whole |
| holds Punch | the first blow comes at once; still held as it lands, they take the **charging stance**. A full charge takes about 1.3 s from the press and drinks 24 stamina; with none left it climbs no further |
| lets go | (strike, strike, charged strike is a flow of three too) the wind-up, the **guard-breaking strike** with the element's own technique, and a recovery they have to stand through |
| lets go at once (under an eighth of a charge) | a feint: nothing is thrown |
| Block just before a blow lands | the **parry** there was, and: stamina back, the foe open for longer, and 1.2 s in which a charge climbs about twice as fast |

Held move buttons (`src/game/hold-charge.ts`) charge as before, for every element. New is their price: up to 12 stamina more.

**Who beats whom.** A strike beats a guard-break (it knocks the charge out of the player's hands, and a heavy blow a foe is
showing out of theirs, once in 2.4 s). A guard-break beats a guard, one that went up in time too. A guard beats a strike.

**By element** (`rules.ts`): Stone is slow and heavy (0.24 s wind-up, 0.5 s recovery) and its parry holds the foe; Flame steps in
furthest and charges soonest after a parry; Tide wets, and its parry draws the foe in and gives the most stamina; Gale is the
quickest, throws furthest, and its parry blows the foe back.

**What is seen and felt.** A ring on the ground just outside the player's marker, in three arcs, one lit for each step of the flow. Its
rim brightens while a press is in time and it turns to ash while the hands are hot. It is there only while there is something to
tell. Rings run out from a parry, a broken guard, a blow knocked out of somebody's hands and a full flow; each has its buzz and
its sound (the game's own). Reduce Motion: nothing turns or runs out, it only fades. The stance, glow, bar and rising tone of a
held Punch are `hold-charge`'s and `charged-techniques`', which read `chargeNow`.

## Files

- `rules.ts`: every number and the rules (pure): `Flow`, `HeldStrike`, `PARRIES`, `beats`
- `fight.ts`: the rules at work beside the player's tick
- `ring.ts`: the ring (one instanced mesh, one program, one draw call; no light)
- `register.ts`: what is stood beside, and undone again
- `lab/check.cjs`: the built game (`MODE`, `SIDE`, `PHONE=1`, `UPRIGHT=1`, `OUT`)
- `tests/non-spam-elemental-combat.vitest.ts`: the rules, a match's tick, the plugin, the ring, bytes a tick

## How it goes in

It stands beside the move runner's `drive`, `punch` and `step`, `Input.sample`, `KitRunner.update` (for its list of fighters),
`GameFeel.hitStop` (a blow met something) and `TellVisuals.add` (a foe shows a heavy blow), and puts each back on leaving. A
mistake of its own is caught, named in the console and switches it off; the game goes on as without it.

While it is on, the game's own count of blows in a row (`TACTICAL.flow.spamFrom`) does not begin: it marks down every third
strike, in time or not.

## Worth knowing

- **Holding Punch no longer goes on with the chain.** One press is one blow; held, it is a charge.
- Auto block does not guard while a charge is held or let go: that is when a strike is meant to get through.
- Not here: Online 1v1 (its server has its own rules), the walkable city's Defend (its throws charge already), the Harmony Storm.
- The computer's fighters do not charge Punch. Their guard-breaks are the heavy blows of `duel`, `depth` and `trial`.

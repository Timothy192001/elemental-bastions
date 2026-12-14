# Sound plan: making battle sound like battle

Tim, 14 Dec: "The sound needs a major upgrade. It sounds very bland." He asked for war cries, battle commands
("help me", "charge"), sounds made for each element, and sounds made for each game mode.

## Where we are

- Most sounds are made by code (synthesised tones and noise).
- Since 14 Dec, about 150 short CC0 recordings cover hits, blocks, whooshes, steps, landings and some element
  hits (`public/sfx`, `sound-bank.ts`). They are played through `audio.recording(key, gain, at)`, and the code
  synth plays instead when a recording is missing.
- Music is procedural (`score.ts`, `music.ts`), and there is a light ambience layer (`ambience.ts`,
  `soundscape.ts`).
- **What's missing:**
  - Voices: nobody shouts, grunts or gives orders.
  - A battle bed: there is no sense of a war going on round you.
  - Element sounds don't have their own character yet.
  - Every mode sounds the same.

## The rules every step follows

1. **Three layers.** Every big sound has an attack (the crack or punch), a body (the roar, rush or grind) and a
   tail (debris, hiss or echo). Bigger moves get longer bodies and tails. A small sound doesn't get a quieter copy
   of the big one.
2. **No sound repeats the same way twice in a row.** Each sound has 4 to 8 recordings, picked in turn with a
   small random pitch shift.
3. **Distance and place matter.** Far sounds are duller and lag a little behind the flash. Walls muffle. Each
   map has its own echo: open field, city streets, castle courtyard, ruined arena.
4. **The player stays clear.** Your own moves and the foe you're fighting come first. Background battle and
   voices dip under them, and a fixed limit on voices stops mush.
5. **Phones come first.** About 4 MB of sound in total. Each mode loads only what it uses. Nothing plays before
   the first tap.

## Step by step

### Step 1: Mixing groundwork (half a day)

- Set target loudness per group (effects, voices, music, ambience) and add a loudness check script.
- Add a separate echo send per map.
- Give each sound a priority: when too many play at once, the least important far sound is dropped first.
- Add a **Voices** slider and a **Battle chatter** setting (Off / Some / Lots) to the Sound tab.
- Add a sound lab page (`tools/sound-lab/`) that plays every sound, near and far, so we can listen and compare.

### Step 2: Each element gets its own voice (1 day)

Each element has its own family of sounds, used across all its moves: punches, shots, walls, skills, the dash,
the new Element Charge, the Storm and the Awakening.

| Element | Attack | Body | Tail | Loop while held |
| --- | --- | --- | --- | --- |
| **Fire** | a deep "whoomp" of ignition | a roaring rush | crackle and spitting embers | a gas-flame roar for the flamethrower, crackling fires on the ground |
| **Water** | a wet slap or gulp as water is drawn in | a rushing torrent | a heavy splash, then drips and a rattle of pebbles | a low gurgle. Ice gets its own sounds: a sharp crackle as it forms, a glassy ping and shatter. Fire on water hisses with steam. |
| **Earth** | a deep thump you feel more than hear | grinding stone | a patter of falling gravel and dust | a low rumble while a wall or pillar rises |
| **Air** | a sharp intake of pressure | a whistling whoosh that pitches past you as it flies by | a soft breathy tail | a howling swirl for twisters and the scooter, with soft chime tones so Air isn't just noise |

- Each move picks size, small to huge, from its power. A combo's last hit and a charged blast use the huge
  version.
- Hitting armour, flesh, stone or wood adds a matching impact layer on top.

### Step 3: Bodies in the fight (1 day)

- **Effort grunts:** a short shout on every heavy attack, charge release and Ultimate.
- **Pain:** a sound when you take a hit, scaled by how hard it was. A short cry on a knockdown, and a bodyfall
  with armour rattle on landing.
- **Armour:** a quiet rattle and leather creak while running in lacquer armour, so captains sound heavy.
- **Breath:** heavy breathing when you're winded (it already shows in the body: `life-motion.ts`). The heartbeat
  at low health gets a real recording.

### Step 4: War cries and battle orders (2 days, the biggest step)

A **bark system** (`barks.ts`, pure and tested) picks who shouts what, when and how often:

- Each line has cooldowns per speaker and per line, so nobody repeats.
- At most 2 or 3 voices at once near you.
- Far shouts are quieter and duller.
- Every speaker has their own voice: pitch and tone per fighter, a gruffer voice for brutes and warlords, and
  the five heroes keep the same voice every match.

**Lines.** These are English, as Tim asked. We can add Japanese shouts later as an option.

| When | Your side | The enemy |
| --- | --- | --- |
| A squad starts a push | "Charge!", "Forward!", "With me!", "Take them!" | "Kill them!", "For the Hollow!" |
| Holding a post or gate | "Hold the line!", "Stand fast!", "Shields up!" | "Hold the walls!" |
| Low health, or surrounded | "Help me!", "I need help over here!", "They're on me!" | "Help!" |
| An ally goes down | "Man down!", "Get them up!" | |
| A revive | "I've got you!", "On your feet!" | |
| A captain or warlord shows up | "Their captain! There!", "Warlord!" | a great roar |
| A gate or wall breaks | "The gate's breaking!", "It's open, go go go!" | "Fall back!" |
| A post is taken or lost | "The shrine is ours!", "We've lost the shrine!" | |
| Arrows | "Archers!", "Get down!" | "Loose!" |
| A kill or a big hit | short cheers and kiai shouts | |
| Retreat | "Fall back!", "Regroup!" | |

**Your orders.** You can give these yourself from the move wheel or the D-pad: **Charge**, **Hold**,
**Follow me**, **Help me**. Your war band answers ("Yes, lord!") and then does it. This ties the voices to
what bots actually do.

**Battle crowds.** At the start of a fight the war cries layer into one crowd: dozens of voices shouting at
once, mixed from several recordings.

**Where the voices come from.** Tim picks one:

- **a) Recorded by you and friends.** This gives the best results: about 40 short lines, recorded on a phone. I
  can make a script that lists the lines and cuts and cleans the takes.
- **b) CC0 voice packs.** These are free (opengameart.org and freesound.org). Shouts, grunts and screams are easy
  to find. Clear English orders are harder.
- **c) Generated voices.** Speech is made offline by an open text-to-speech model, then roughened (shout EQ,
  crowd layering, outdoor echo). This works for any line, but it can sound flat. We'd test it on 5 lines first.
- **What I recommend:** b) for wordless shouts and crowds, plus a) or c) for the spoken orders.

### Step 5: The battle around you (1 day)

There is a **battle bed** that follows how big the fight is:

- **Far:** the clash of hundreds of swords, crowd shouts, war drums, horns and the odd horse.
- **Near:** blades and blows from the fights within 20 m, placed where those fights actually are.
- **Events:**
  - Arrow volleys whistle overhead.
  - War horns signal each wave or line.
  - A roar of cheers goes up when a gate falls or a line is taken.
  - A groan goes up when we lose one.
- It quiets right down between waves, so the next horn hits hard.

### Step 6: Each mode its own sound (1–2 days)

- **Bastion Siege:**
  - Each city sounds of its element: the forge and fire-pits in the Fire city, canals and chimes in the Water
    city, wind through the pagoda in the Air city, stone and bamboo in the Earth city.
  - Battering gates boom.
  - A core makes a deep hum that cracks as it breaks.
- **Conquest:**
  - Capturing a post makes a rising tone as the ring fills.
  - A conch horn sounds when you take a post. A temple bell sounds when you lose one.
  - Spoken ticket warnings.
- **Last Stand:**
  - A war horn and drums before each wave.
  - The Legion's chant grows louder from the gate they come through, so you hear where they're coming from.
  - The Heartstone hums and cracks as it's hurt.
  - Heroes call for help when downed.
  - The warlord has an entrance roar.
- **Fortress Siege:**
  - Marching drums on the road.
  - Garrison shouts from the walls, arrow volleys, the ram's creak and boom, the catapult's thunk.
  - Ladders clatter against the walls.
  - A great cheer when the gate falls. The Throne makes a low ominous drone.
- **Duel:**
  - No battle bed: wind, footsteps, breath, cloth, every hit up close.
  - A drum stroke when you first clash.
  - A heartbeat and the world going muffled at low health.
- **Dojo and practice:** a wooden hall, wooden dummy knocks, a teacher's "Again!".

### Step 7: Super modes (half a day)

- **Harmony Storm:**
  - A four-element rising choir when it starts.
  - A humming orbit loop.
  - A crackle of thunder for each arc.
  - A salvo for the volley and a falling roar for the comet dive.
  - The world goes muffled under it.
- **Awakening:**
  - The element's roar going in.
  - The aura's loop, which breathes with the aura.
  - A heavy echo layer on every hit.
  - A warning flutter as it runs out.

### Step 8: Music works with the fight (half a day)

- Music dips under voices and big hits.
- Short stingers play for a kill streak, a line falling or a near death.
- Drums follow the battle bed's intensity, so the music swells as the fight grows.

### Step 9: Check and tune (half a day)

- **Listening checklist:** per mode, per element, phone speaker and headphones.
- **Loudness script:** nothing clips, and voices are always heard over the battle.
- **Load size:** stays under the phone budget.
- **Performance:** no frame cost from sound on a phone.

## Order and who does it

Steps 1 → 2 → 3 → 4 → 5 → 6 → 7 → 8 → 9. Each step ships on its own, so every merge makes the game sound better.
Chat B currently owns the audio files (`audio.ts`, `mixer.ts`, the sfx tables, `sound-bank.ts`), so we split the
work with chat B before starting.

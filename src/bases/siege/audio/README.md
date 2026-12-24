# Siege audio and battle callouts (EB 3.23)

War drums, turret shots, cracking walls, breaches and commander callouts. Import from `index.ts`. Every sound is one
the game already has: nothing here is a file or touches Web Audio, so mute, sliders and distance are the game's own.

- `moments.ts` (pure): `MOMENTS`, which sounds each siege moment plays; `siegeMood`, the music's mood per phase.
- `heard.ts` (pure): `HEARD`, which moment each siege module's event is (by shape: it imports none of them).
- `limits.ts` (pure): `LIMITS`, how many voices each rank of moment may use (shots and
  blows stop at 15, so a breach always has room), and how far things are heard.
- `callouts.ts` (pure): `CALLOUTS`, `BREACH_CALLS`, `ORDER_CALLS`: the captions, and how often one comes.
- `siege-audio.ts`: `SiegeAudio`, which plays it all through the game's `AudioBus`.

## Wiring

```ts
const sound = new SiegeAudio({
  audio: this.audio, side: 'attacker', attackers: 'flame', defenders: 'tide',
  where: (kind, id) => placeOf(kind, id),        // turret / wall / squad; `gate: true` for the gate's part
  onCallout: (c) => hud.say(c.speaker, c.text, c.seconds),
  speaks: () => getSettings().battleChatter !== 'off',
})
// each tick, for every event of a siege module, then once:
for (const e of siegeEvents) sound.hear('siege', e)   // 'turrets' 'walls' 'commands' 'counter-fire' 'stone' 'flame' 'tide' 'gale'
sound.step(dt, player)
// when the player gives an order, and in `pulseMusic` instead of the other moods:
sound.order('attack-wall')
music.setMood(siegeMood({ phase, fight, losing }))
```

- Several modules may tell of the same thing (a breach, a turret's fall): it is heard once.
- A turret of the `siege` state is asked for as `<lane>:<number>`, its wall as the lane's name. An event with its own
  `x` and `z` needs no `where`; one with no place at all is heard at the player.
- A tide breach's events are plain words: `sound.hear('tide', event, wallPlace)`.
- Pass each module's events here instead of playing its own suggested cues as well (`BREACH_SOUND`, `BREACH_CUES`).
- Make a new `SiegeAudio` for each siege.

## Voices

A caption opens with the words really spoken (the recorded orders, `tools/sfx/make-orders.py`); the rest of it is only
written. To have whole lines spoken, record the captions of `callouts.ts` with that script.

Test: `src/bases/siege/audio/siege-audio.test.ts`. No new dependency.

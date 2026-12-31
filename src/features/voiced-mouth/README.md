# Mouths that move with the voice

Fighters shout, grunt and cry out aloud, and their lips stayed shut or went by the body's pose alone. Now the mouth follows the
recording that is playing: open on a syllable, shut between two, teeth together on an "s", and the set jaw is let go of meanwhile.

![The hero calls "Charge!": before (top) and now](preview.jpg)

- **Who:** everybody whose face is drawn in a match: the hero, and the fighters near them. The words of an order, the effort of a blow,
  pain, and the last cry.
- **Not touched:** the sound itself, the eyes, brows and blinks. With nothing said a face is what it was, to the last bit. No button,
  nothing on the page.
- **Nobody's mouth:** a siege's commander, the archers on a wall, a crowd's yell. With the sound off nothing is said, and no mouth moves.
- **Reduce motion:** less than half as wide.
- **Not here yet:** the hero of the walkable base, whose place no hook tells.

## How

- `rules.ts` (pure): `mouthOf` reads a recording once: loudness 60 times a second against its own loudest moment, less open where it
  hisses, with the time a jaw takes. `wide` is how far each kind of recording opens it; what is not listed is no voice.
- `register.ts` stands beside `AudioBus.voice`, through which all voices go, and `AudioBus.sample`, which knows the very recording and how
  fast it plays. A voice has a place; the body within 0.6 m of it takes it as its own. `Performance.step`
  (`astra-dynamic-facial-expressions`) then gets the mouth on the sound card's own clock, so it stays with the sound through hit-stop and
  slow motion, and waits for slow headphones where the browser tells how slow they are.

It reads what is private in the bus (`ctx`, `buffers`, `lastPick`, `lastLen`); the test fails if that is renamed.

## Checks

```bash
npx vitest run tests/voiced-mouth.vitest.ts   # in `npm test`; SAY=1 prints the bytes a picture
npm run build && OUT=<folder> node src/features/voiced-mouth/lab/check.cjs   # EL=earth
```

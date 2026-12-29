# running-leap

A jump out of a run is a leap. The knee in front drives up, the other leg trails, the arms swing against the legs, and the leg
in front comes down straight into the next stride. Before, every jump played the clip of a jump on the spot: at a full sprint the
legs hung side by side under an upright body and the arms went out sideways.

- **Who:** every full fighter (`MotionDrive`), in every mode. Soldiers of the crowd have clips of their own.
- **When:** a first jump at 3.6 m/s or more, all of it from 5.6 m/s, going the way the figure faces. A jump on the spot, at a
  walk, to the side or backward is as it was; so are the second jump and the flip.
- **Gives way at once** to a guard, a charge, a cast, a blow, a dash, a dodge and flight.
- **Looks only:** how high, how far and how fast is `move.ts`'s, and it is not touched.

| File | What |
| --- | --- |
| `rules.ts` | Pure: the pitches of thighs, shins and arms at push-off, top and landing, and when a jump is a leap |
| `leap.ts` | Lays them over the finished pose of one body |
| `register.ts` | Joins `MotionDrive.update` and `MotionBody.write` |
| `lab/check.cjs` | PASS / FAIL and pictures in the built game |

How it fits the motion graph (`src/game/motion-graph.ts`):

- The leg in front is the one whose turn it was to land next, and the stride's clock waits a moment before that leg's contact, so
  the run goes on from the foot that comes down.
- The leap is also written into the pose the graph's next blend begins at (`now`). Landing, casting and being hit so flow out of
  the leap by the graph's own blend. A second fade laid over that one let the landing foot slide 13 cm.
- The arms start from where the run had them. The jump's own clip holds them out sideways, where no swing looks like one.

Test: `tests/running-leap.vitest.ts`, with a real fighter's skeleton and clips on the game's own movement rules.

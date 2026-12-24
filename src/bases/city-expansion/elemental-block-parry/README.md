# Martial-arts guard, timed elemental parry and counter-stance (EB OV-75)

A fighter's defence in one folder: the guard as a body holds it, a tight parry window for fists and shots, the attacker's
stagger, and each element's answer to a perfect parry. **Nothing in the game calls it yet.** Import from `index.ts`.

![Guard, then a perfect parry](preview.jpg)

| Block pressed before the blow | Outcome |
| --- | --- |
| up to 0.067 s | **perfect**: no damage, attacker staggered 0.9 s, element burst, 0.8 s of counter-stance |
| up to 0.18 s (Tide 0.21) | **parried**: no damage, attacker staggered 0.75 s |
| longer | **blocked**: a fifth of the damage |

Only from the front (65 degrees either side). These are the numbers of `src/game/guard.ts` and `rewards.ts`, read from
there, with the same narrowing for mashing. A guarded shot flies off sideways by `src/game/deflect.ts`; its shooter is not
staggered.

| Element | Guard | Perfect parry |
| --- | --- | --- |
| Flame | fists high, side-on | a hoop of fire flares off the guard, another runs out along the ground |
| Tide | open hands, one over the other | a curved wall of ice, there at once, shatters outward; frost on the ground |
| Stone | both forearms up, low and square | rock slabs burst up as a shield, an earthen pulse runs out |
| Gale | the long guard, palm out | a whirl spins up round the defender and opens |

## Wiring

```ts
const vfx = new ParryCounterVfx(scene, { tier, groundAt: surfaceAt, fx: { fx: this.fx, smoke: this.smokeFx } }) // one for all
await vfx.warm(renderer, scene, camera)              // in the menu warm-up
const guard = new ElementalBlockParry('tide', captain.root, {
  vfx,
  onStagger: (attacker, s) => { /* stop them s.seconds, push them s.push m/s along s.dirX, s.dirZ */ },
  onDefence: (result, attack) => { /* sound, hit-stop */ },
})

// each frame
guard.before()                                       // the bones as the clip left them
guard.step(dt, { held, x, y, z, yaw, able })         // able: false while staggered, rolling or striking
const r = guard.receive({ kind: 'melee', attacker: id, fromX, fromZ, damage, knock }) // whatever lands: use r.damage, r.knock
const s = guard.receive({ kind: 'projectile', fromX, fromZ, vx, vy, vz, damage })     // s.deflect: its new velocity, or null
// ... the clip moves the body ...
guard.after(grounded)                                // the guard over it
vfx.update(dt, camera)                               // once for everybody

const counter = guard.takeCounter()                  // as a strike starts: { damage, balance, element }, or null
```

- `GuardParryController` works alone, with no scene (a server, a computer opponent, a test).
- Set `CaptainState.blocking` while guarding: the game's own guard clip then moves the legs under this.
- `src/game/game.ts` already has a guard, `onParry` and the walls of `guard-wall.ts`. Wire this in place of them, not beside
  them, or a blow is answered twice. The same goes for a second layer on the same bones (`hit-reactions`): skip `after`
  while a reaction plays.
- No sounds here; `audio.blockElement(element, at, true)` is the game's parry.

## Files

- `guardParryController.ts` rules, callbacks and the counter (pure); `deflection.ts` where a shot goes (pure)
- `guardStance.ts` where hands, hips and chest go, on springs that behave the same at any frame rate (pure)
- `guardBody.ts` puts that on the bones: elbows down and never locked, feet planted
- `parryCounterLook.ts` how every piece of a burst moves, and what each quality draws (pure)
- `parryCounterVfx.ts` draws them; `elementalBlockParry.ts` ties one defender together

## Cost

Four instanced meshes for everybody: one or two draw calls while a burst runs, none otherwise, no lights. At most four
bursts at once. A change of quality changes counts only.

## Checks

- Test, to be added to `npm test`:
  `node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/elemental-block-parry/elemental-block-parry.test.ts`
- Lab (not in the build): `npm run dev`, then `/src/bases/city-expansion/elemental-block-parry/lab/`. Fists and shots come in
  turn; hold the mouse, a finger or K to block, 1-4 change the element.
- Pictures and measurements: `CHECK=1 node src/bases/city-expansion/elemental-block-parry/lab/shots.cjs out.jpg`

# One continuous Siege front

This plugin runs on the player's War Gate attack. Defend and city raids keep their existing rules and calls.

## Battle flow

- The existing army and garrison deploy on their usual roads. When several squads fall together, their replacements leave camp in single file, one squad at a time. The last surviving squad can be replaced immediately.
- Inside the walls, the attacker's reserve can send one soldier through the breach every 3.75 seconds as places open. The garrison sends one from the barracks every 12.5 seconds until the barracks fall. The tactic's extra defenders join that same pool. The first reserve and relief can arrive after 1.5 and 9 seconds respectively.
- The wall transition takes two seconds. A breach can still sound the siege horn. The settlement of each objective replaces the numbered calls, and the result card reports **Ground taken**. The camp and breach announcements each fire once.
- The defender's elemental fighter stands 1.92 m tall. It joins as soon as its model is ready, with no drop, wave threshold or landing burst. Wagons and engines keep their travel schedules without accelerating on casualty thresholds.

## Integration

`register.ts` exposes a live, frozen view through `plugin.front` and `currentFront()`. Both return null outside an attack. Each lane in left, center, right order reports the front's world z coordinate, attacker and defender counts and leading positions, and the share taken. Twelve stretches run from camp to wall. Each entry in `held` uses the open, attacker, defender or contested values from `HOLD` in `front.ts`. Counts cover combat squads and the player. Decorative ranks do not add to them. The roads belong to the attackers after the breach.

`continuous.ts` joins through `joinSieges`. Its session owns the changes to the fighter and equipment rules. The inner rules are restored after each step, including errors. Plugin disposal releases the session and the prototype wrappers. `siblings.ts` resolves optional modules by path.

## Checks

Run the following commands through the shared build lock on Node 22.

- `npx vitest run tests/siege-bf-continuous-front.vitest.ts` tests both War Gate roles, announcements, routing, the live view, costs and full battles.
- `node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-bf-continuous-front/lab/balance.ts 2 800` plays two seeds for each opposing faction pairing with and without the plugin. The lab includes the extended field, grand army, outer garrison, elemental fighter, pacing and charge tactic. The simulated hero follows the battle and strikes nearby targets. Elapsed time includes the wall transition. The lab measures the longest quiet interval after the initial 20 seconds.
- After building, run `CHROME_PATH=/usr/bin/google-chrome OUT=/tmp/front PART=attack SIZE=844x390 node src/features/siege-bf-continuous-front/lab/check.cjs`. Repeat at 390x844. Use PART=defend and PART=raid to check the unchanged modes. The phone check accelerates the simulation, moves the camera to the front and forces the gate and result to inspect those screens. It reads the sound tally and records HUD bounds with the screenshots.

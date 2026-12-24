# Lane deployment for the defense (EB 3.17)

The defender sends squads out on the left, center or right lane, or up onto the wall over it, within a troop budget; the
computer lays out its own defense. Pure rules, no DOM, no Three. Import from `index.ts`.

- **Lines.** `road`: two posts a lane, 20 m and 10 m out from the wall's foot, under the turrets. `wall`: one squad on top
  of the wall (or gate) at the lane's end; after `loseWall` that post is behind the gap.
- **The way** always leads through the gate and along the wall's foot (or up from inside), also when a squad is sent
  elsewhere half way or called back.
- **Budget** (`defenseBudget(barracksLevel)`, 16 to 70 points): a soldier costs 1, 2 or 3 by tier. Paid when a squad leaves
  the yard, given back when it is home again, lost for the fallen. Moving a squad that is out is free.
- **The computer** (`autoDeploy`): somebody on every lane first, then where the defense is thinnest for the threat. Ranged
  squads take the wall, others follow the War Gate's stance, a squad's own `order` goes first. It keeps a reserve; call it
  again with `threat` (attackers per lane) to send that in. It never moves a squad that is already out.
- **Left and right** are the attacker's, as in the siege field. For a defender looking out they are swapped: label buttons
  with `DEFENDER_SIDE[lane]` or the lane's name.

Every number is in `POSTS` (`ground.ts`), `DEFENSE` (`lanes.ts`) and `AUTO` (`auto.ts`).

## Wiring

Fits the siege field (EB 3.3), squads (EB 3.7), AI bases (EB 2.11) and roster (EB 2.7) as they are in their open PRs.

```ts
const d = makeLaneDefense(field, aiBase.garrison, defenseBudget(level)) // field = siegeField(seed)
// a player's army: buildSiegeSquads(roster).map((s) => ({ id: `${s.id}`, troops: stacksOf(s.troops) }))
autoDeploy(d, { stance })                        // the computer
deploySquad(d, squadId, 'left', 'road')          // the player's button; returns why not (DEPLOY_PROBLEM_TEXT), or null

// each tick
for (const o of takeOrders(d)) squads.march(squadFor(o.squad), o.route, o)
squads.step(dt)
// for every squad that is out (`lead` = its last known leader spot once nobody is left)
syncSquad(d, id, { x: lead.x, z: lead.z, alive: q.members.length, arrived: q.arrived })
// when the wall or gate at a lane's end falls
loseWall(d, lane)
```

- `squadFor` adds the squad on its first order: `squads.add({ side: 'defend', x: s.x, z: s.z, home: s.muster, ... })`; take
  it off the field when its `phase` is `'reserve'` again.
- After the siege `squad.fallen` holds the losses. The mover does not say which soldier fell, so the lowest tier goes first.
- The gate must open for a defending squad, and the collision must let squads with a wall post up: squads move on the flat,
  the wall's height is the last route point's `y`.
- A squad's line is up to 14 m wide, so on the gate its outer two soldiers meet the towers; the collision has to push them in.
- The yard (muster at 14 m behind the wall, gaps at 6 m) has to be clear ground.
- Not in here: buttons, drawing, fighting.

## Test

Add `src/bases/siege/defense/lanes/lanes.test.ts` to the `test` script in `package.json`.

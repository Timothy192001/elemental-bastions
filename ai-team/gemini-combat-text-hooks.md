Gemini hookup notes:
1. new CombatText(containerEl, projectFn, { maxNumbers: 24, maxFeed: 4 }); call update(dt) every frame.
2. projectFn: vec.set(x,y,z).project(camera); sx=(vec.x*0.5+0.5)*width; sy=(-vec.y*0.5+0.5)*height; visible = vec.z>=-1 && vec.z<=1 (reuse one Vector3, no allocation).
3. damage(x,y,z,amount,element,{crit,heal,toPlayer}) on hits/heals; kill(killer,victim,{byPlayer,playerDied}) on deaths.
4. clear() on match restart/end; setEnabled() for HUD toggle; dispose() on teardown.
Unverified by Gemini: tests and tsc not run; no live browser check.
Known nits to fix on merge: update() builds template strings each frame (acceptable); kill feed top-left may collide with existing HUD - check placement; numberMotion pop uses t<0.08 so mid scale is 1.

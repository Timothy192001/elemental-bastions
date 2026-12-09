#!/usr/bin/env python3
"""Copy ready-made parts of a finished game (default: Elemental Bastions) into a new project.

It copies the files a part needs, follows their `import ... from './x.ts'` lines so nothing is left
missing, brings the matching assets (models, textures, licences), and then lists the files that are
specific to the old game and must be edited (the "glue" list below).

Usage:
  python3 harvest.py --list                         # show the parts you can take
  python3 harvest.py SRC DEST part [part ...]       # e.g. harvest.py ~/elemental-bastions ~/new-game characters movement world
  python3 harvest.py SRC DEST part --dry-run        # show what would be copied

SRC is the old repo (clone it first: git clone https://github.com/<owner>/elemental-bastions).
DEST is the new project root (it should already have package.json with three, vite, typescript).
Existing files in DEST are never overwritten; they are reported instead.
"""
import os, re, shutil, sys

GAME = 'src/game'

# part -> (entry modules in src/game, extra paths (files or folders) relative to the repo root, what it gives you)
PARTS = {
    'characters': (['captain.ts', 'samurai.ts', 'hand-pose.ts', 'face-expr.ts', 'idle.ts', 'lod.ts'],
                   ['public/models/rigged', 'public/models/Fire_Male_01_samurai.glb', 'public/models/Earth_Male_01_samurai.glb',
                    'public/models/Water_Male_01_samurai.glb', 'public/models/Wind_Male_01_samurai.glb', 'tools/hand-lab'],
                   'Rigged samurai captains (4 colourways), 27 motion-capture clips, katana, hanging armour springs, face rig '
                   '(blinks, eyes, expressions), hand poses, foot planting on slopes, levels of detail, the close-up viewer.'),
    'movement': (['move.ts', 'rig.ts', 'guard.ts', 'combo.ts', 'camera.ts', 'feel.ts', 'input.ts'], [],
                 'Jump / double jump / roll / air dash with weight, block and timed parry, 4-hit combos, third-person camera '
                 'feel (lag, sprint zoom, foe framing, hill clearance), screen shake and hit-stop, keyboard + mouse + phone stick / look pad + Xbox / PlayStation controller (menus, rumble).'),
    'world': (['terrain.ts', 'nature.ts', 'sky.ts', 'atmosphere.ts', 'wind.ts', 'surfaces.ts', 'ripples.ts', 'weather.ts',
               'weather-fx.ts', 'post.ts', 'perf.ts', 'ground-marks.ts', 'tracks.ts'],
              ['public/textures', 'public/models/nature'],
              'Rolling terrain with ridges and pools, wind-blown grass and trees, falling leaves and petals, golden-hour / dawn / dusk '
              'skies, height fog and haze, sun shafts, water / lava / ice, rain and ash, footprints, auto quality tiers, post effects.'),
    'effects': (['fx.ts', 'fire-visuals.ts', 'water-visuals.ts', 'earth-visuals.ts', 'air-visuals.ts', 'signature-visuals.ts',
                 'ground-decals.ts', 'fire-fx.ts', 'water-fx.ts', 'earth-fx.ts', 'air-fx.ts', 'signature.ts'], [],
                'Particle buses, flame / smoke / embers / sparks, water material, waves, ice shards, wet ground, real rock chunks, '
                'cracks and craters, dust, air ripples and grass waves, water whip, rock spikes, tornadoes, light pool.'),
    'sound': (['audio.ts', 'mixer.ts', 'mix.ts', 'music.ts', 'score.ts', 'soundscape.ts', 'ambience.ts', 'footsteps.ts',
               'combat-sfx.ts', 'element-sfx.ts'], [],
              'All synthesized (no audio files): mixer with limiter and reverb, footsteps per surface, sword sounds, element cues, '
              'procedural Japanese-scale music that follows the fight, ambience by place and weather.'),
    'ui': (['settings.ts', 'tutorial.ts', 'combat-text.ts', 'minimap.ts', 'progress.ts', 'cinematic.ts', 'mobile.ts', 'flow.ts',
            'palette.ts'], ['public/sw.js', 'public/manifest.webmanifest'],
           'Settings panel with tabs and versioned storage, how-to-play card, damage numbers and kill feed, radar, trophies, '
           'letterbox, fullscreen / landscape / wake lock, countdown and pause, colour-blind team colours, offline worker.'),
    'bots': (['brain.ts', 'bot-skill.ts', 'squad.ts', 'classes.ts'], [],
             'Bot decisions (targets, retreat, push), three skill levels (guard, parry, dodge, combo length), squads in wedges with '
             'flanking, fighter classes.'),
    'tools': ([], ['tools/shots', 'tools/pose-preview', 'tools/rigging'],
              'Picture and timing scripts, pose previewer, the Python rigging / model-building scripts.'),
}

# Files that hold the old game's own identity. They are copied so things compile, then must be edited.
GLUE = {
    'elements.ts': 'The four bastions (fire / earth / air / water): names, colours, base positions, map size, stats. '
                   'Replace with your own teams / factions / map; keep the exported names or rename them everywhere.',
    'sim.ts': 'Core rules of Elemental Bastions (damage, resist, win checks). Keep what fits, rewrite the rest.',
    'react.ts': 'Hit reactions; fine to keep, but check knockdown numbers against your combat.',
    'bases.ts': 'Draws the four bastions; replace with your own landmarks or remove from world.ts.',
    'base-plan.ts': 'Wall ring and landmark layout of the bastions.',
    'world.ts': 'Builds the Elemental Bastions map; use it as a pattern for your own world builder.',
    'kata.ts': 'Pose names used by the old game.',
    'modes.ts': 'Siege / Conquest modes and team setups of the old game; a good pattern for your own modes table.',
    'combo.ts': 'Per-element combo tables; rename elements and retune.',
    'bend.ts': 'Per-element bending moves; replace with your own specials.',
}

IMPORT = re.compile(r"""from\s+['"]\./([A-Za-z0-9_-]+)(?:\.ts)?['"]""")


def closure(src, entries):
    seen, todo = [], list(entries)
    while todo:
        name = todo.pop()
        if name in seen:
            continue
        path = os.path.join(src, GAME, name)
        if not os.path.exists(path):
            print(f'  ! missing in source: {GAME}/{name}')
            continue
        seen.append(name)
        with open(path, encoding='utf8') as fh:
            for dep in IMPORT.findall(fh.read()):
                todo.append(dep + '.ts')
        test = name[:-3] + '.test.ts'
        if os.path.exists(os.path.join(src, GAME, test)) and test not in seen:
            todo.append(test)
    return seen


def copy(src, dest, rel, dry, report):
    a, b = os.path.join(src, rel), os.path.join(dest, rel)
    if not os.path.exists(a):
        report['missing'].append(rel)
        return
    if os.path.isdir(a):
        for root, _, files in os.walk(a):
            for f in files:
                if f.endswith(('.pyc', '.png')) and ('shots' in root or '__pycache__' in root):
                    continue
                copy(src, dest, os.path.relpath(os.path.join(root, f), src), dry, report)
        return
    if rel in report['copied'] or rel in report['kept']:
        return
    if os.path.exists(b):
        report['kept'].append(rel)
        return
    report['copied'].append(rel)
    if not dry:
        os.makedirs(os.path.dirname(b), exist_ok=True)
        shutil.copy2(a, b)


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    if '--list' in sys.argv or len(args) < 3:
        for k, (_, _, what) in PARTS.items():
            print(f'{k:11} {what}')
        if len(args) < 3 and '--list' not in sys.argv:
            print('\n' + __doc__)
        return
    src, dest, parts = os.path.expanduser(args[0]), os.path.expanduser(args[1]), args[2:]
    dry = '--dry-run' in sys.argv
    bad = [p for p in parts if p not in PARTS]
    if bad:
        sys.exit(f'unknown part(s): {bad}; use --list')
    report = {'copied': [], 'kept': [], 'missing': []}
    mods = []
    for p in parts:
        mods += closure(src, PARTS[p][0])
        for extra in PARTS[p][1]:
            copy(src, dest, extra, dry, report)
    for m in dict.fromkeys(mods):
        copy(src, dest, f'{GAME}/{m}', dry, report)
    for lic in ('public/textures/LICENSE.txt', 'public/models/rigged/UAL-License.txt', 'src/game/node-assert.d.ts'):
        copy(src, dest, lic, dry, report)
    print(('Would copy' if dry else 'Copied'), len(report['copied']), 'files')
    for r in report['copied']:
        print('  +', r)
    if report['kept']:
        print('Already in the new project (left alone):')
        for r in report['kept']:
            print('  =', r)
    if report['missing']:
        print('Not found in the source:', ', '.join(report['missing']))
    glue = [m for m in dict.fromkeys(mods) if m in GLUE]
    if glue:
        print('\nEdit these for the new game (they hold the old game\'s identity):')
        for g in glue:
            print(f'  * src/game/{g}: {GLUE[g]}')
    tests = [m for m in dict.fromkeys(mods) if m.endswith('.test.ts')]
    if tests:
        print('\nAdd these to the "test" script in package.json:')
        print('  ' + ' '.join(tests))
    print('\nThen: npx tsc --noEmit (fix what the glue edits break), npm test, npm run build.')


if __name__ == '__main__':
    main()
